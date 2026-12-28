import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { commands } from 'vitest/browser';
import type { Splash } from '../boot/splash.ts';
import type { MouseStep } from '../../vitest.config.ts';
import { type AppDeclaration, type AppStart, defineAppStart } from './app.ts';
import { mount } from './mount.tsx';

declare module 'vitest/browser' {
  interface BrowserCommands {
    mouse: (steps: MouseStep[]) => Promise<void>;
  }
}

// ここのテストはすべて `mount` を呼び出すため, 1 ページあたり 1 回の上限を解除する.
vi.mock(import('./launch.ts'), async (importOriginal) => ({ ...(await importOriginal()), claimPage: () => {} }));

const start = defineAppStart(({ openWindow }) => {
  openWindow({ title: 'Opened', content: () => {} });
  return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null };
});

let el: HTMLElement;
beforeEach(() => {
  el = document.createElement('div');
  el.style.cssText = 'width: 1280px; height: 720px;';
  document.body.append(el);
});
afterEach(() => {
  el.remove();
});

const autostart = (...apps: Pick<AppDeclaration, 'load' | 'splash'>[]) =>
  mount(el, {
    apps: apps.map((app, i) => ({ app: { id: `yamaoki.test.app${i}`, name: { ja: `アプリ${i}`, en: `App ${i}` }, ...app }, autostart: true })),
  });
const status = () => [...el.querySelectorAll<HTMLElement>('[role=status]')];
const rootOf = (part: Element) => part.parentElement!.parentElement!.parentElement!;
const centerOf = (part: Element) => {
  const { x, y, width, height } = part.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2 };
};
const isOpened = () => [...el.querySelectorAll('span')].some((span) => span.textContent === 'Opened');

test('起動中のアプリケーションはウインドウが開くまで中央に表示される', async () => {
  const loading = Promise.withResolvers<{ default: AppStart }>();
  await autostart({ load: () => loading.promise }, { load: () => new Promise(() => {}) });
  await expect.poll(() => status().length).toBe(2);
  const [first, second] = status().map((part) => centerOf(rootOf(part))) as [DOMPoint, DOMPoint];
  const desktop = centerOf(el);
  expect(Math.abs(first.x - desktop.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(first.y - desktop.y)).toBeLessThanOrEqual(1);
  expect([second.x - first.x, second.y - first.y]).toEqual([29, 29]);
  expect(rootOf(status()[0]!).textContent).toBe('アプリ0');
  expect(rootOf(status()[0]!).querySelector('button')?.disabled).toBe(true);

  loading.resolve({ default: start });
  await expect.poll(() => status().length).toBe(1);
  expect(isOpened()).toBe(true);
  expect(centerOf(rootOf(status()[0]!))).toEqual(second);
});

test('タイトルバーで移動できる', async () => {
  await autostart({ load: () => new Promise(() => {}) });
  await expect.poll(() => status().length).toBe(1);
  const root = rootOf(status()[0]!);
  const before = root.getBoundingClientRect();
  const x = before.x + before.width / 2;
  const y = before.y + 14;
  await commands.mouse([{ type: 'move', x, y }, { type: 'down' }, { type: 'move', x: x + 40, y: y + 30, steps: 4 }, { type: 'up' }]);
  await expect.poll(() => root.getBoundingClientRect().x - before.x).toBe(40);
  expect(root.getBoundingClientRect().y - before.y).toBe(30);
});

test('代わりにアプリケーションのスプラッシュが表示され, 自身を削除する', async () => {
  class TestSplash extends HTMLElement implements Splash {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = '<style>:host { display: block; width: 300px; height: 200px; }</style>';
    }
    progress() {}
    finish() {
      this.dataset['finished'] = '';
    }
  }
  const loading = Promise.withResolvers<{ default: AppStart }>();
  await autostart({ load: () => loading.promise, splash: async () => ({ default: TestSplash }) });
  const splash = await vi.waitFor(() => el.querySelector<TestSplash>('silica-app-splash-1') ?? Promise.reject(new Error('No splash')));
  await expect.poll(() => centerOf(splash)).toEqual(centerOf(el));
  expect(status()).toEqual([]);

  loading.resolve({ default: start });
  await expect.poll(isOpened).toBe(true);
  await expect.poll(() => splash.dataset['finished']).toBe('');
  expect(splash.isConnected).toBe(true);
  const { x, y } = centerOf(splash);
  expect(splash.contains(document.elementFromPoint(x, y))).toBe(false);
  const host = splash.parentElement!;
  splash.remove();
  await expect.poll(() => host.isConnected).toBe(false);
});
