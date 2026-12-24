// ランチャがアプリケーションの起動中であることを表示するタイミングと, 停止するタイミング.
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { loadSession } from '../session/index.ts';
import { type AppContext, type AppDeclaration, type AppStart, defineAppStart, type WindowId } from './app.ts';
import { defaultAppHandlers } from './appHandlers.ts';
import { createLauncher } from './instanceLifecycle.ts';
import { toApplications, toLaunchEntries } from './launch.ts';
import type { LaunchFailure } from './launchStore.ts';

const wasm = readFileSync(new URL('../session/session.wasm', import.meta.url));

afterEach(() => vi.restoreAllMocks());

async function scenario(start: (context: AppContext) => unknown) {
  const app: AppDeclaration = { id: 'yamaoki.test.app', name: 'App', load: vi.fn(async () => ({ default: start as AppStart })) };
  const session = await loadSession(new Response(wasm), { applications: toApplications(toLaunchEntries([app])) });
  const progress = { finish: vi.fn(), fail: vi.fn<(failure: LaunchFailure) => void>() };
  const begin = vi.fn((_app: AppDeclaration) => progress);
  const closed: number[] = [];
  session.subscribe(({ body }) => {
    if (body?.$case === 'windowClosed') closed.push(body.value.windowId);
  });
  const launch = createLauncher(session, new Map(), vi.fn(), { begin }, vi.fn());
  return { app, launch: () => launch(app), begin, progress, closed };
}

test('起動関数が終了する前でも, 最初のウインドウが開いたときに表示が消える', async () => {
  const ready = Promise.withResolvers<void>();
  const opened = Promise.withResolvers<void>();
  const { app, launch, begin, progress } = await scenario(async ({ openWindow }) => {
    expect(progress.finish).not.toHaveBeenCalled();
    openWindow({ title: 'App', content: () => {} });
    opened.resolve();
    await ready.promise;
    return defaultAppHandlers;
  });
  const starting = launch();
  expect(begin.mock.calls).toEqual([[app]]);
  await opened.promise;
  expect(progress.finish).toHaveBeenCalled();
  ready.resolve();
  await starting;
  expect(progress.fail).not.toHaveBeenCalled();
});

test('アプリケーションは表示を非表示にできる', async () => {
  const { launch, progress } = await scenario(({ dismissSplash }) => {
    expect(progress.finish).not.toHaveBeenCalled();
    dismissSplash();
    expect(progress.finish).toHaveBeenCalledOnce();
    return defaultAppHandlers;
  });
  await launch();
  expect(progress.fail).not.toHaveBeenCalled();
});

test('ウインドウを開かずに起動関数が終了したときに表示が消える', async () => {
  const { launch, progress } = await scenario(defineAppStart(() => defaultAppHandlers));
  await launch();
  expect(progress.finish).toHaveBeenCalled();
});

test('実行中のアプリケーションを再び開いても何も表示されない', async () => {
  const { launch, begin } = await scenario(({ openWindow }) => {
    openWindow({ title: 'App', content: () => {} });
    return defaultAppHandlers;
  });
  await launch();
  await launch();
  expect(begin).toHaveBeenCalledOnce();
});

test('起動できなかったアプリケーションは, 再び開かれたときにウインドウを閉じる', async () => {
  const error = new Error('Start failed');
  let window: WindowId | undefined;
  const { app, launch, begin, progress, closed } = await scenario(({ openWindow }) => {
    window ??= openWindow({ title: 'App', content: () => {} });
    if (begin.mock.calls.length === 1) throw error;
    return defaultAppHandlers;
  });
  await launch();
  const failure = progress.fail.mock.calls[0]?.[0];
  expect(failure?.error).toBe(error);
  expect(closed).toEqual([]);
  failure?.reopen();
  await vi.waitFor(() => expect(app.load).toHaveBeenCalledTimes(2));
  expect(closed).toEqual([window]);
  expect(progress.fail).toHaveBeenCalledOnce();
});
