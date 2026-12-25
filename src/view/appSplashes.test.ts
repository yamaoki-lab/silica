import { expect, test, vi } from 'vitest';
import type { Splash } from '../boot/splash.ts';
import type { AppDeclaration } from './app.ts';
import { AppSplashes } from './appSplashes.ts';

class TestSplash {
  progress = vi.fn();
  finish = vi.fn();
}
const SplashElement = TestSplash as unknown as new () => Splash;

const declare = (id: string, splash?: AppDeclaration['splash']): AppDeclaration => ({ id: `yamaoki.test.${id}`, name: id, load: vi.fn(), splash });

function scenario() {
  const names = new Map<unknown, string>();
  const define = vi.fn((name: string, element: unknown) => void names.set(element, name));
  const registry = { define, getName: (element: unknown) => names.get(element) ?? null } as unknown as CustomElementRegistry;
  const report = vi.fn();
  return { splashes: new AppSplashes(registry, report), define, report };
}

test('スプラッシュは 1 回だけ読み込まれ, 以降の起動ごとに利用できる', async () => {
  const { splashes } = scenario();
  const splash = vi.fn(async () => ({ default: SplashElement }));
  const app = declare('app', splash);
  expect(splashes.create(app, undefined)).toBeUndefined();
  await Promise.all([splashes.load(app), splashes.load(app)]);
  expect(splash).toHaveBeenCalledOnce();
  const first = splashes.create(app, 0.5);
  expect(first?.progress).toHaveBeenCalledWith(0.5);
  expect(splashes.create(app, undefined)).not.toBe(first);
});

test('アプリケーションはスプラッシュを共有できる', async () => {
  const { splashes, define, report } = scenario();
  const apps = ['first', 'second'].map((id) => declare(id, async () => ({ default: SplashElement })));
  await Promise.all(apps.map((app) => splashes.load(app)));
  expect(define).toHaveBeenCalledOnce();
  expect(apps.map((app) => splashes.create(app, undefined))).toEqual([expect.any(TestSplash), expect.any(TestSplash)]);
  expect(report).not.toHaveBeenCalled();
});

test('利用できるスプラッシュがないアプリケーションには汎用表示が使われる', async () => {
  const { splashes, report } = scenario();
  const none = declare('none');
  const missing = declare('missing', () => Promise.reject(new Error('Not found')));
  const broken = declare('broken', async () => ({
    default: class { constructor() { throw new Error('Broken'); } } as unknown as new () => Splash,
  }));
  for (const app of [none, missing, broken]) {
    await splashes.load(app);
    expect(splashes.create(app, undefined)).toBeUndefined();
  }
  expect(report.mock.calls.map(([message]) => message)).toEqual([
    expect.stringContaining(missing.id),
    expect.stringContaining(broken.id),
  ]);
});
