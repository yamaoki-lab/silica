// ランチャがアプリケーションの起動中であることを表示するタイミングと, 停止するタイミング.
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { loadSession } from '../session/index.ts';
import { type AppContext, type AppDeclaration, type AppStart, defineAppStart } from './app.ts';
import { defaultAppHandlers } from './appHandlers.ts';
import { createLauncher } from './instanceLifecycle.ts';
import { toApplications, toLaunchEntries } from './launch.ts';

const wasm = readFileSync(new URL('../session/session.wasm', import.meta.url));

afterEach(() => vi.restoreAllMocks());

async function scenario(start: (context: AppContext) => unknown) {
  const app: AppDeclaration = { id: 'yamaoki.test.app', name: 'App', load: vi.fn(async () => ({ default: start as AppStart })) };
  const session = await loadSession(new Response(wasm), { applications: toApplications(toLaunchEntries([app])) });
  const progress = { finish: vi.fn() };
  const begin = vi.fn((_app: AppDeclaration) => progress);
  const launch = createLauncher(session, new Map(), vi.fn(), { begin }, vi.fn());
  return { app, launch: () => launch(app), begin, progress };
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
});

test('アプリケーションは表示を非表示にできる', async () => {
  const { launch, progress } = await scenario(({ dismissSplash }) => {
    expect(progress.finish).not.toHaveBeenCalled();
    dismissSplash();
    expect(progress.finish).toHaveBeenCalledOnce();
    return defaultAppHandlers;
  });
  await launch();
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
