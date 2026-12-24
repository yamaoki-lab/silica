import { expect, test, vi } from 'vitest';
import type { AppDeclaration } from './app.ts';
import { LaunchStore } from './launchStore.ts';

const app: AppDeclaration = { id: 'yamaoki.test.app', name: 'App', load: vi.fn() };
test('起動するアプリケーションは最初の空き位置を取り, 他のアプリケーションは位置を保つ', () => {
  const store = new LaunchStore();
  const first = store.begin(app);
  store.begin(app);
  first.finish();
  expect(store.get().map(({ step, isLeaving }) => [step, isLeaving])).toEqual([[0, true], [1, false]]);
  store.remove(store.get()[0]!.key);
  store.begin(app);
  expect(store.get().map(({ step }) => step)).toEqual([1, 0]);
});
