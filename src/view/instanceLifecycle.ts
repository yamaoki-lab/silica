// アプリケーションインスタンスの起動, 再オープン, および終了.
// アプリケーション内の失敗は報告されるが, mount 自体は失敗させない.
import type { Session } from '../session/index.ts';
import type { AppDeclaration, AppHandlers, InstanceId, OpenRequest, WindowContent, WindowId } from './app.ts';
import { defaultAppHandlers, normalizeAppHandlers } from './appHandlers.ts';
import type { AppFiles } from './appFiles.ts';
import type { AppStorage } from './appStorage.ts';
import type { LaunchProgress, LaunchStore } from './launchStore.ts';

interface PendingOpen {
  request: OpenRequest;
  resolve: () => void;
}

interface Instance {
  id: InstanceId;
  applicationId: string;
  handlers: AppHandlers;
  // 最初のウインドウが開くまでユーザに表示するもの.
  progress: LaunchProgress;
  pendingOpens: PendingOpen[] | undefined;
  windowCount: number;
  openedWindow: boolean;
  closeCheckQueued: boolean;
  terminating: boolean;
}

type ReportError = (message: string, error: unknown) => void;

export function createLauncher(
  session: Session,
  contents: Map<WindowId, WindowContent>,
  storageFor: (applicationId: string) => AppStorage,
  launches: Pick<LaunchStore, 'begin'>,
  files: Pick<AppFiles, 'load'>,
  report: ReportError = (message, error) => console.error(message, error),
): (app: AppDeclaration, request?: OpenRequest) => Promise<void> {
  const instances = new Map<number, Instance>();
  const windowOwners = new Map<number, Instance>();

  session.subscribe(({ body }) => {
    switch (body?.$case) {
      case 'windowOpened': {
        const window = body.value.window;
        if (window === undefined) break;
        const instance = instances.get(window.instanceId);
        if (instance === undefined) break;
        windowOwners.set(window.id, instance);
        instance.windowCount++;
        instance.openedWindow = true;
        instance.progress.finish();
        break;
      }
      case 'windowClosed': {
        const { windowId } = body.value;
        const instance = windowOwners.get(windowId);
        if (instance === undefined) break;
        windowOwners.delete(windowId);
        instance.windowCount--;
        if (instance.windowCount !== 0 || instance.closeCheckQueued || instance.terminating) break;
        instance.closeCheckQueued = true;
        // アプリケーションが最後のウインドウを閉じた直後に何も待たずに別のウインドウを開いた場合, それは終了ではなくウインドウの置き換えとみなす.
        queueMicrotask(() => {
          instance.closeCheckQueued = false;
          checkLastWindow(instance);
        });
        break;
      }
      case 'instanceTerminated': {
        const { instanceId } = body.value;
        const instance = instances.get(instanceId);
        if (instance !== undefined) instance.terminating = true;
        instances.delete(instanceId);
        break;
      }
    }
  });

  function sendDone(request: Parameters<Session['send']>[0]): void {
    const response = session.send(request);
    if (response.body?.$case !== 'done') {
      throw new Error(`セッションが ${request.body?.$case} を拒否しました (${response.body?.$case ?? 'レスポンスが空'})`);
    }
  }

  function terminate(instance: Instance): void {
    if (instance.terminating) return;
    instance.terminating = true;
    const reportCleanup = (error: unknown) => report(`アプリケーション ${instance.applicationId} のクリーンアップに失敗しました`, error);
    try {
      void Promise.resolve(instance.handlers.cleanup?.()).catch(reportCleanup);
    } catch (error) {
      reportCleanup(error);
    }
    try {
      sendDone({ body: { $case: 'terminateInstance', value: { instanceId: instance.id } } });
    } catch (error) {
      report(`アプリケーション ${instance.applicationId} を終了できませんでした`, error);
    }
  }

  function checkLastWindow(instance: Instance): void {
    if (instance.terminating || instance.pendingOpens || !instance.openedWindow || instance.windowCount !== 0) return;
    try {
      if (instance.handlers.shouldTerminateAfterLastWindowClosed?.() === false) return;
    } catch (error) {
      report(`アプリケーション ${instance.applicationId} に終了するかどうかを確認できませんでした`, error);
    }
    if (instance.windowCount === 0) terminate(instance);
  }

  function reopen(instance: Instance, request: OpenRequest): void {
    if (instance.terminating) return;
    try {
      if (instance.handlers.open?.(request) === false) return;
    } catch (error) {
      report(`アプリケーション ${instance.applicationId} の open 関数が失敗しました`, error);
    }
    try {
      sendDone({ body: { $case: 'bringInstanceToFront', value: { instanceId: instance.id } } });
    } catch (error) {
      report(`アプリケーション ${instance.applicationId} を最前面に移動できませんでした`, error);
    }
  }

  return async function launch(app, request = {}) {
    let instanceId: InstanceId;
    try {
      const opened = session.send({
        body: { $case: 'openApplication', value: { applicationId: app.id, newInstance: false } },
      });
      if (opened.body?.$case !== 'openApplicationResult') {
        throw new Error(`セッションがアプリケーションを開かなかった (${opened.body?.$case ?? 'レスポンスが空'})`);
      }
      instanceId = opened.body.value.instanceId as InstanceId;
    } catch (error) {
      report(`アプリケーション ${app.id} を起動できなかった`, error);
      return;
    }

    const existing = instances.get(instanceId);
    if (existing !== undefined) {
      if (existing.pendingOpens !== undefined && !existing.terminating) {
        const pending = existing.pendingOpens;
        return new Promise<void>((resolve) => pending.push({ request, resolve }));
      }
      reopen(existing, request);
      return;
    }

    const pendingOpens: PendingOpen[] = [];
    const instance: Instance = {
      id: instanceId,
      applicationId: app.id,
      handlers: defaultAppHandlers,
      progress: launches.begin(app),
      pendingOpens,
      windowCount: 0,
      openedWindow: false,
      closeCheckQueued: false,
      terminating: false,
    };
    instances.set(instanceId, instance);
    const { loadShare = 1 } = app;
    try {
      if (app.files !== undefined) {
        await files.load(app.files, (fraction) => instance.progress.progress(fraction === undefined ? undefined : fraction * loadShare));
      }
      if (instance.terminating) return;
      const { default: start } = await app.load();
      if (instance.terminating) return;
      const handlers = await start({
        request,
        instanceId,
        storage: storageFor(app.id),
        openWindow: ({ title, content }) => {
          const response = session.send({
            body: { $case: 'openWindow', value: { instanceId, title, attributes: undefined } },
          });
          if (response.body?.$case !== 'openWindowResult') {
            throw new Error(`セッションがウインドウを開かなかった (${response.body?.$case ?? 'レスポンスが空'})`);
          }
          const id = response.body.value.windowId as WindowId;
          // ストアは send が戻る前にウインドウを受け取るが, React の描画は後のマイクロタスクで行われるため, その時点までにコンテンツの準備は整っている.
          contents.set(id, content);
          return id;
        },
        closeWindow: (windowId) => {
          const response = session.send({ body: { $case: 'closeWindow', value: { windowId } } });
          if (response.body?.$case !== 'done') {
            throw new Error(`セッションがウインドウ ${windowId} を閉じませんでした (${response.body?.$case ?? 'レスポンスが空'})`);
          }
        },
        bringWindowToFront: (windowId) => sendDone({ body: { $case: 'bringWindowToFront', value: { windowId } } }),
        reportProgress: (fraction) => instance.progress.progress(loadShare + (1 - loadShare) * Math.min(Math.max(fraction, 0), 1)),
        dismissSplash: () => instance.progress.finish(),
      });
      instance.handlers = normalizeAppHandlers(handlers, app.id);
    } catch (error) {
      report(`アプリケーション ${app.id} を起動できなかった`, error);
      if (instance.windowCount === 0) terminate(instance);
      // 開かれたウインドウは, ユーザがアプリケーションを再び開くまで残る.
      const startAgain = () => {
        terminate(instance);
        void launch(app, request);
      };
      instance.progress.fail({ error, reopen: startAgain });
    } finally {
      instance.progress.finish();
      // 配信中に行われたリクエストが自分の順番を待てるよう, すべてのリクエストが配信されるまでキューを保持する.
      for (const { request, resolve } of pendingOpens) {
        reopen(instance, request);
        resolve();
      }
      instance.pendingOpens = undefined;
    }
    if (!instance.closeCheckQueued) checkLastWindow(instance);
  };
}
