// mount のうち, ページや描画に依存しない部分: セッションのイベントからストアを更新する処理と, 登録するアプリケーションの一覧を準備する処理.
import type { WindowStore } from '../agate/store.ts';
import type * as pb from '../session/gen/silica/session/v1alpha1/session.ts';
import type { Session } from '../session/index.ts';
import type { AppDeclaration, AppEntry, WindowContent, WindowId } from './app.ts';

let claimed = false;

// 1つのページで mount できるのは1回だけ. 2つ目を使う所が今は無く, 後で緩めても今の使い方は壊れない.
export function claimPage(): void {
  if (claimed) throw new Error('mount は1つのページで1回だけ呼べる');
  claimed = true;
}

export interface LaunchEntry {
  app: AppDeclaration;
  autostart: boolean;
}

export function toLaunchEntries(apps: readonly AppEntry[]): LaunchEntry[] {
  return apps.map((entry) =>
    'app' in entry ? { app: entry.app, autostart: entry.autostart ?? false } : { app: entry, autostart: false },
  );
}

// 登録のリクエストに載せる宣言. id の形の誤りと重複は, セッションが登録の時に断る.
export function toApplications(entries: readonly LaunchEntry[]): pb.Application[] {
  return entries.map(({ app }) => ({ id: app.id, singleInstance: app.singleInstance ?? false }));
}

// セッションのイベントを見て, ストアにウインドウを追加し, 閉じたら消す. タイトルは titles に持つ.
// 中身 (`contents`) は `launch` によって追加され, ウインドウが閉じるときにここで削除される.
// 開く位置をずらす単位はアプリケーションなので, インスタンスからアプリケーションを引く表も持つ.
export function followSession(
  session: Session,
  store: WindowStore<WindowId>,
  titles: Map<WindowId, string>,
  contents: Map<WindowId, WindowContent>,
): () => void {
  const applicationOf = new Map<number, string>();
  return session.subscribe(({ body }) => {
    switch (body?.$case) {
      case 'instanceCreated':
        applicationOf.set(body.value.instanceId, body.value.applicationId);
        break;
      case 'instanceTerminated':
        applicationOf.delete(body.value.instanceId);
        break;
      case 'windowOpened': {
        const opened = body.value.window;
        if (opened === undefined) break;
        const id = opened.id as WindowId;
        titles.set(id, opened.title);
        store.open(id, applicationOf.get(opened.instanceId) ?? '');
        break;
      }
      case 'windowClosed': {
        const id = body.value.windowId as WindowId;
        titles.delete(id);
        contents.delete(id);
        store.close(id);
        break;
      }
    }
  });
}
