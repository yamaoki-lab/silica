import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { loadSession } from '../session/index.ts';
import { defineAppStart, type AppContext, type AppDeclaration, type AppStart, type OpenRequest, type WindowContent, type WindowId } from './app.ts';
import { defaultAppHandlers } from './appHandlers.ts';
import { createLauncher } from './instanceLifecycle.ts';
import { toApplications, toLaunchEntries } from './launch.ts';
import { LaunchStore } from './launchStore.ts';

const wasm = readFileSync(new URL('../session/session.wasm', import.meta.url));
const windowOptions = (title: string) => ({ title, content: () => {} });
const application = (id: string, start: AppStart): AppDeclaration => ({
  id: `yamaoki.test.${id}`,
  name: id,
  load: vi.fn(async () => ({ default: start })),
});
const viewer = application('viewer', defineAppStart(({ openWindow }) => {
  openWindow(windowOptions('Viewer'));
  return defaultAppHandlers;
}));

async function scenario(...apps: AppDeclaration[]) {
  const session = await loadSession(new Response(wasm), { applications: toApplications(toLaunchEntries(apps)) });
  const report = vi.fn();
  const launches = new LaunchStore({ load: vi.fn(), create: vi.fn() });
  const launch = createLauncher(session, new Map<WindowId, WindowContent>(), vi.fn(), launches, { load: vi.fn() }, report);
  const fronts: number[] = [];
  const ended: number[] = [];
  session.subscribe(({ body }) => {
    if (body?.$case === 'frontWindowChanged') fronts.push(body.value.windowId);
    if (body?.$case === 'instanceTerminated') ended.push(body.value.instanceId);
  });
  return { launch, launches, session, report, fronts, ended };
}

afterEach(() => vi.restoreAllMocks());

test('再度開いた時は起動関数の代わりに open が呼ばれ, open が false を返した場合はアプリケーションが背面に留まる', async () => {
  const open = vi.fn((_request: OpenRequest) => false);
  const start = vi.fn(({ openWindow }: AppContext) => {
    openWindow(windowOptions('Editor'));
    return { ...defaultAppHandlers, open };
  });
  const app = application('editor', defineAppStart(start));
  const { launch, fronts } = await scenario(app, viewer);
  const initial = {};
  const next = {};
  await launch(app, initial);
  const [context] = start.mock.calls[0]!;
  expect(context.request).toBe(initial);
  await launch(viewer);
  const front = fronts.at(-1);
  await launch(app, next);
  expect(start).toHaveBeenCalledOnce();
  expect(app.load).toHaveBeenCalledOnce();
  expect(open.mock.calls[0]?.[0]).toBe(next);
  expect(fronts.at(-1)).toBe(front);
});

test('open の実行後にアプリケーションが最前面に移動するため, open が開いたウインドウが最前面になる', async () => {
  let opened: WindowId | undefined;
  const app = application('editor', defineAppStart(({ openWindow }) => {
    openWindow(windowOptions('Editor'));
    return { ...defaultAppHandlers, open: () => { opened = openWindow(windowOptions('New')); } };
  }));
  const { launch, session, fronts } = await scenario(app, viewer);
  const send = vi.spyOn(session, 'send');
  await launch(app);
  await launch(viewer);
  send.mockClear();
  fronts.length = 0;
  await launch(app);
  expect(send.mock.calls.map(([request]) => request.body?.$case)).toEqual([
    'openApplication', 'openWindow', 'bringInstanceToFront',
  ]);
  expect(opened).toBeDefined();
  expect(fronts).toEqual([opened]);
});

test('open が例外を投げた場合, エラーが報告されたうえでアプリケーションは最前面に移動する', async () => {
  let editor: WindowId | undefined;
  const error = new Error('Reopen failed');
  const app = application('editor', defineAppStart(({ openWindow }) => {
    editor = openWindow(windowOptions('Editor'));
    return { ...defaultAppHandlers, open: () => { throw error; } };
  }));
  const { launch, report, fronts } = await scenario(app, viewer);
  await launch(app);
  await launch(viewer);
  await launch(app);
  expect(report).toHaveBeenCalledWith(expect.stringContaining(app.id), error);
  expect(fronts.at(-1)).toBe(editor);
});

test('起動中に届いたリクエストは起動完了後に順番に open へ渡される', async () => {
  const loading = Promise.withResolvers<{ default: AppStart }>();
  const ready = Promise.withResolvers<void>();
  const entered = Promise.withResolvers<void>();
  const requests: unknown[] = [];
  const start = defineAppStart(async ({ request }) => {
    requests.push(request);
    entered.resolve();
    await ready.promise;
    return { ...defaultAppHandlers, open: (next: OpenRequest) => { requests.push(next); } };
  });
  const app = { ...application('editor', start), load: vi.fn(() => loading.promise) };
  const { launch } = await scenario(app);
  const first = { sequence: 1 };
  const second = { sequence: 2 };
  const third = { sequence: 3 };
  const starting = launch(app, first);
  const loadingReopen = launch(app, second);
  loading.resolve({ default: start });
  await entered.promise;
  const startingReopen = launch(app, third);
  expect(requests).toEqual([first]);
  ready.resolve();
  await Promise.all([starting, loadingReopen, startingReopen]);
  expect(requests).toEqual([first, second, third]);
  for (const [index, request] of [first, second, third].entries()) expect(requests[index]).toBe(request);
  expect(app.load).toHaveBeenCalledOnce();
});

test('欠落した項目は警告なしで既定値を使用し, 未知の項目は警告のみを発生させる', async () => {
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  let close!: () => void;
  let legacyWindow: WindowId | undefined;
  // 古い silica 向けにビルドされた起動関数, または JavaScript で書かれた起動関数.
  const legacy = application('legacy', (({ openWindow, closeWindow }: AppContext) => {
    const id = openWindow(windowOptions('Legacy'));
    legacyWindow = id;
    close = () => closeWindow(id);
    return {};
  }) as AppStart);
  const open = vi.fn((_request: OpenRequest) => false);
  const extra = application('extra', (() => ({ open, extraHandler: null })) as unknown as AppStart);
  const { launch, fronts, ended } = await scenario(legacy, extra, viewer);
  await launch(legacy);
  await launch(viewer);
  await launch(legacy);
  expect(fronts.at(-1)).toBe(legacyWindow);
  expect(warning).not.toHaveBeenCalled();
  close();
  await Promise.resolve();
  expect(ended).toHaveLength(1);
  await launch(extra);
  await launch(extra);
  expect(warning).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('extraHandler'));
  expect(open).toHaveBeenCalledOnce();
});

test('アプリケーションは自身のウインドウの 1 つを前面に出し, 閉じられたウインドウに対してはエラーを受け取る', async () => {
  let context!: AppContext;
  const app = application('editor', defineAppStart((given) => {
    context = given;
    return defaultAppHandlers;
  }));
  const { launch, fronts } = await scenario(app);
  await launch(app);
  const first = context.openWindow(windowOptions('First'));
  const second = context.openWindow(windowOptions('Second'));
  expect(fronts.at(-1)).toBe(second);
  context.bringWindowToFront(first);
  expect(fronts.at(-1)).toBe(first);
  context.closeWindow(second);
  expect(() => context.bringWindowToFront(second)).toThrow('bringWindowToFront');
});

test('待機せずに最後のウインドウを置き換えた場合は終了するかどうかを確認しない', async () => {
  let replace!: () => void;
  const decide = vi.fn(() => true);
  const cleanup = vi.fn();
  const app = application('editor', defineAppStart(({ openWindow, closeWindow }) => {
    const old = openWindow(windowOptions('Old'));
    replace = () => {
      closeWindow(old);
      openWindow(windowOptions('New'));
    };
    return { ...defaultAppHandlers, shouldTerminateAfterLastWindowClosed: decide, cleanup };
  }));
  const { launch, ended } = await scenario(app);
  await launch(app);
  replace();
  await Promise.resolve();
  expect(decide).not.toHaveBeenCalled();
  expect(cleanup).not.toHaveBeenCalled();
  expect(ended).toEqual([]);
});

test('次のウインドウを開く前にアプリケーションが待機した場合は終了する', async () => {
  let replace!: () => Promise<WindowId>;
  const app = application('editor', defineAppStart(({ openWindow, closeWindow }) => {
    const old = openWindow(windowOptions('Old'));
    replace = async () => {
      closeWindow(old);
      await Promise.resolve();
      return openWindow(windowOptions('Too late'));
    };
    return defaultAppHandlers;
  }));
  const { launch, ended } = await scenario(app);
  await launch(app);
  await expect(replace()).rejects.toThrow('セッションがウインドウを開かなかった');
  expect(ended).toEqual([1]);
});

test('起動中に最後のウインドウが閉じた場合, 終了するかどうかは起動完了後に判断される', async () => {
  const ready = Promise.withResolvers<void>();
  const closed = Promise.withResolvers<void>();
  const decide = vi.fn(() => false);
  const cleanup = vi.fn();
  const app = application('editor', defineAppStart(async ({ openWindow, closeWindow }) => {
    closeWindow(openWindow(windowOptions('Temporary')));
    closed.resolve();
    await ready.promise;
    return { ...defaultAppHandlers, shouldTerminateAfterLastWindowClosed: decide, cleanup };
  }));
  const { launch, ended } = await scenario(app);
  const starting = launch(app);
  await closed.promise;
  expect(decide).not.toHaveBeenCalled();
  expect(ended).toEqual([]);
  ready.resolve();
  await starting;
  expect(decide).toHaveBeenCalledOnce();
  expect(cleanup).not.toHaveBeenCalled();
  expect(ended).toEqual([]);
});

test('ウインドウを開かずに起動したアプリケーションは実行を継続する', async () => {
  const decide = vi.fn(() => true);
  const open = vi.fn();
  const app = application('headless', defineAppStart(() => ({
    ...defaultAppHandlers, shouldTerminateAfterLastWindowClosed: decide, open,
  })));
  const { launch, ended } = await scenario(app);
  await launch(app);
  await launch(app);
  expect(app.load).toHaveBeenCalledOnce();
  expect(open).toHaveBeenCalledOnce();
  expect(decide).not.toHaveBeenCalled();
  expect(ended).toEqual([]);
});

test('cleanup は 1 度だけ実行され, 終了処理はその完了を待たない', async () => {
  const cleanupDone = Promise.withResolvers<void>();
  const cleanup = vi.fn();
  const ids: number[] = [];
  let close!: () => void;
  const app = application('editor', defineAppStart(({ instanceId, openWindow, closeWindow }) => {
    ids.push(instanceId);
    const id = openWindow(windowOptions('Editor'));
    close = () => closeWindow(id);
    cleanup.mockImplementation(() => {
      closeWindow(openWindow(windowOptions('Temporary')));
      return cleanupDone.promise;
    });
    return { ...defaultAppHandlers, cleanup };
  }));
  const { launch, ended } = await scenario(app);
  await launch(app);
  close();
  expect(ended).toEqual([]);
  await Promise.resolve();
  expect(cleanup).toHaveBeenCalledOnce();
  expect(ended).toEqual([ids[0]]);
  await launch(app);
  expect(ids).toHaveLength(2);
  expect(ids[1]).not.toBe(ids[0]);
  cleanupDone.resolve();
  await Promise.resolve();
  expect(cleanup).toHaveBeenCalledOnce();
});

test.for(['throw', 'reject'] as const)('cleanup が失敗した場合 (%s), 失敗が報告されたうえでアプリケーションは終了する', async (failure) => {
  const decisionError = new Error('Decision failed');
  const cleanupError = new Error('Cleanup failed');
  let close!: () => void;
  const app = application('editor', defineAppStart(({ openWindow, closeWindow }) => {
    const id = openWindow(windowOptions('Editor'));
    close = () => closeWindow(id);
    return {
      ...defaultAppHandlers,
      shouldTerminateAfterLastWindowClosed: () => { throw decisionError; },
      cleanup: () => {
        if (failure === 'throw') throw cleanupError;
        return Promise.reject(cleanupError);
      },
    };
  }));
  const { launch, report, ended } = await scenario(app);
  await launch(app);
  close();
  await Promise.resolve();
  expect(ended).toHaveLength(1);
  await Promise.resolve();
  expect(report.mock.calls.map(([, error]) => error)).toEqual([decisionError, cleanupError]);
});

test('ウインドウを開かずに起動が失敗した場合, アプリケーションを再度起動できる', async () => {
  const error = new Error('Start failed');
  const start = vi.fn(({ instanceId }: AppContext) => {
    if (instanceId === 1) throw error;
    return defaultAppHandlers;
  });
  const app = application('editor', defineAppStart(start));
  const { launch, report, ended } = await scenario(app);
  await launch(app);
  expect(ended).toEqual([1]);
  expect(report).toHaveBeenCalledWith(expect.stringContaining(app.id), error);
  await launch(app);
  expect(start.mock.calls.map(([context]) => context.instanceId)).toEqual([1, 2]);
});

test('ウインドウを開いた後に起動が失敗した場合, 最後のウインドウが閉じた時にアプリケーションが終了する', async () => {
  const error = new Error('Start failed');
  let close!: AppContext['closeWindow'];
  const ids: WindowId[] = [];
  const app = application('editor', defineAppStart(async ({ openWindow, closeWindow }) => {
    ids.push(openWindow(windowOptions('First')), openWindow(windowOptions('Second')));
    close = closeWindow;
    await Promise.resolve();
    throw error;
  }));
  const { launch, report, ended } = await scenario(app);
  await launch(app);
  expect(report).toHaveBeenCalledWith(expect.stringContaining(app.id), error);
  expect(ended).toEqual([]);
  close(ids[0]!);
  await Promise.resolve();
  expect(ended).toEqual([]);
  close(ids[1]!);
  await Promise.resolve();
  expect(ended).toEqual([1]);
});

test('何も返さない v0.1.0 向けの起動関数は既定値を使用する', async () => {
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  let close!: () => void;
  const app = application('legacy', (({ openWindow, closeWindow }: AppContext) => {
    const id = openWindow(windowOptions('Legacy'));
    close = () => closeWindow(id);
  }) as AppStart);
  const { launch, report, ended } = await scenario(app);
  await launch(app);
  close();
  await Promise.resolve();
  expect(ended).toHaveLength(1);
  expect(report).not.toHaveBeenCalled();
  expect(warning).not.toHaveBeenCalled();
});

test('終了するかどうかを判断している間にウインドウが開かれた場合, アプリケーションは実行を継続する', async () => {
  let close!: () => void;
  const cleanup = vi.fn();
  const app = application('editor', defineAppStart(({ openWindow, closeWindow }) => {
    const id = openWindow(windowOptions('Editor'));
    close = () => closeWindow(id);
    return {
      ...defaultAppHandlers,
      shouldTerminateAfterLastWindowClosed: () => {
        openWindow(windowOptions('Welcome'));
        return true;
      },
      cleanup,
    };
  }));
  const { launch, ended } = await scenario(app);
  await launch(app);
  close();
  await Promise.resolve();
  expect(cleanup).not.toHaveBeenCalled();
  expect(ended).toEqual([]);
});

test('最後のウインドウを 2 回続けて閉じても終了するかどうかは 1 度だけ確認される', async () => {
  let closeTwice!: () => void;
  const decide = vi.fn(() => false);
  const app = application('editor', defineAppStart(({ openWindow, closeWindow }) => {
    const id = openWindow(windowOptions('Editor'));
    closeTwice = () => {
      closeWindow(id);
      closeWindow(openWindow(windowOptions('Temporary')));
    };
    return { ...defaultAppHandlers, shouldTerminateAfterLastWindowClosed: decide };
  }));
  const { launch } = await scenario(app);
  await launch(app);
  closeTwice();
  await Promise.resolve();
  await Promise.resolve();
  expect(decide).toHaveBeenCalledOnce();
});

test('起動直後に open が最後のウインドウを閉じた場合, 終了するかどうかは 1 度だけ確認される', async () => {
  const ready = Promise.withResolvers<void>();
  const decide = vi.fn(() => false);
  const app = application('editor', defineAppStart(async ({ openWindow, closeWindow }) => {
    const id = openWindow(windowOptions('Editor'));
    await ready.promise;
    return { ...defaultAppHandlers, open: () => closeWindow(id), shouldTerminateAfterLastWindowClosed: decide };
  }));
  const { launch } = await scenario(app);
  const starting = launch(app);
  const reopening = launch(app);
  ready.resolve();
  await Promise.all([starting, reopening]);
  await Promise.resolve();
  expect(decide).toHaveBeenCalledOnce();
});

test('待機中のリクエストを配信している間に行われたリクエストは最後に配信される', async () => {
  const ready = Promise.withResolvers<void>();
  const requests: unknown[] = [];
  const second = { sequence: 2 };
  const third = { sequence: 3 };
  const fromHandler = { sequence: 4 };
  const app: AppDeclaration = application('editor', defineAppStart(async () => {
    await ready.promise;
    return {
      ...defaultAppHandlers,
      open: (request: OpenRequest) => {
        if (request === second) void launch(app, fromHandler);
        requests.push(request);
      },
    };
  }));
  const { launch } = await scenario(app);
  const all = [launch(app), launch(app, second), launch(app, third)];
  ready.resolve();
  await Promise.all(all);
  expect(requests).toEqual([second, third, fromHandler]);
});
