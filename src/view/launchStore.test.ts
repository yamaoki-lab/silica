import { afterEach, expect, test, vi } from 'vitest';
import type { Splash } from '../boot/splash.ts';
import type { AppDeclaration } from './app.ts';
import { LaunchStore } from './launchStore.ts';

const app: AppDeclaration = { id: 'yamaoki.test.app', name: 'App', load: vi.fn(), splash: vi.fn() };
const splashOf = (methods: object = {}) => ({ progress: vi.fn(), finish: vi.fn(), ...methods }) as unknown as Splash;
const failure = { error: new Error('Start failed'), reopen: () => {} };

afterEach(() => vi.restoreAllMocks());

function scenario(create: () => Splash | undefined = () => undefined, load = async () => {}) {
  return new LaunchStore({ create, load });
}

test('アプリケーションがすでに起動していない限り, スプラッシュは到着時に汎用表示を置き換える', async () => {
  const splash = splashOf();
  let loaded = false;
  const loading = Promise.withResolvers<void>();
  const store = scenario(() => (loaded ? splash : undefined), () => loading.promise);
  store.begin(app);
  store.begin(app).finish();
  expect(store.get().map((launch) => launch.splash)).toEqual([undefined, undefined]);
  loaded = true;
  loading.resolve();
  await vi.waitFor(() => expect(store.get().map((launch) => launch.splash)).toEqual([splash, undefined]));
});

test('起動するアプリケーションは最初の空き位置を取り, 他のアプリケーションは位置を保つ', () => {
  const store = scenario();
  const first = store.begin(app);
  store.begin(app);
  first.finish();
  expect(store.get().map(({ step, isLeaving }) => [step, isLeaving])).toEqual([[0, true], [1, false]]);
  store.remove(store.get()[0]!.key);
  store.begin(app);
  expect(store.get().map(({ step }) => step)).toEqual([1, 0]);
});

test('失敗はユーザが閉じるまで残り, スプラッシュに通知される', () => {
  const fail = vi.fn();
  const store = scenario(() => splashOf({ fail }));
  const progress = store.begin(app);
  progress.fail(failure);
  progress.finish();
  expect(fail.mock.calls).toEqual([[[failure.error]]]);
  expect(store.get()).toMatchObject([{ failure, isLeaving: false }]);
});

test('例外を投げるスプラッシュは失敗を隠さない', () => {
  const report = vi.spyOn(console, 'error').mockImplementation(() => {});
  const store = scenario(() => splashOf({ fail: () => { throw new Error('Splash failed'); } }));
  store.begin(app).fail(failure);
  expect(report).toHaveBeenCalledOnce();
  expect(store.get()).toMatchObject([{ failure }]);
});

test('最初のウインドウが開いた後でも失敗が表示される', () => {
  const store = scenario();
  const progress = store.begin(app);
  progress.finish();
  store.remove(store.get()[0]!.key);
  progress.fail(failure);
  expect(store.get()).toMatchObject([{ failure, isLeaving: false }]);
});

test('遅れて届いたスプラッシュは, その時点で読み込まれている量から始まる', async () => {
  const create = vi.fn<(app: AppDeclaration, fraction: number | undefined) => Splash | undefined>();
  const loading = Promise.withResolvers<void>();
  const store = new LaunchStore({ create, load: () => loading.promise });
  const progress = store.begin(app);
  progress.progress(0.25);
  expect(store.get()).toMatchObject([{ fraction: 0.25 }]);
  const splash = splashOf();
  create.mockReturnValueOnce(splash);
  loading.resolve();
  await vi.waitFor(() => expect(store.get()).toMatchObject([{ splash }]));
  expect(create).toHaveBeenLastCalledWith(app, 0.25);
  progress.progress(0.5);
  expect(splash.progress).toHaveBeenCalledWith(0.5);
});

test('どれくらい読み込まれたかを表示できないスプラッシュは, 汎用の表示に置き換わる', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const store = scenario(() => splashOf({ progress: () => { throw new Error('Splash failed'); } }));
  store.begin(app).progress(0.5);
  expect(store.get()).toMatchObject([{ splash: undefined, fraction: 0.5 }]);
});
