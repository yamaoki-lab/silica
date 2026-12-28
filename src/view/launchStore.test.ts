import { afterEach, expect, test, vi } from 'vitest';
import type { Splash } from '../boot/splash.ts';
import type { AppDeclaration } from './app.ts';
import { LaunchStore } from './launchStore.ts';

const app: AppDeclaration = { id: 'yamaoki.test.app', name: 'App', load: vi.fn(), splash: vi.fn() };
const splashOf = () => ({ progress: vi.fn(), finish: vi.fn() }) as unknown as Splash;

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
