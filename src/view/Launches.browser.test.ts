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

const originalFetch = window.fetch.bind(window);
let el: HTMLElement;
beforeEach(() => {
  el = document.createElement('div');
  el.style.cssText = 'width: 1280px; height: 720px;';
  document.body.append(el);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  el.remove();
  vi.restoreAllMocks();
});

const autostart = (...apps: Pick<AppDeclaration, 'load' | 'files' | 'splash'>[]) =>
  mount(el, {
    apps: apps.map((app, i) => ({ app: { id: `yamaoki.test.app${i}`, name: { ja: `アプリ${i}`, en: `App ${i}` }, ...app }, autostart: true })),
  });
const status = () => [...el.querySelectorAll<HTMLElement>('[role=status]')];
const dialog = () => el.querySelector<HTMLElement>('[role=alertdialog]');
const rootOf = (part: Element) => part.parentElement!.parentElement!.parentElement!;
const centerOf = (part: Element) => {
  const { x, y, width, height } = part.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2 };
};
const buttonOf = (part: Element, name: string) => [...part.querySelectorAll('button')].find((button) => button.textContent === name)!;
const press = (target: Element) => commands.mouse([{ type: 'move', ...centerOf(target) }, { type: 'down' }, { type: 'up' }]);
const isOpened = () => [...el.querySelectorAll('span')].some((span) => span.textContent === 'Opened');

const drag = (target: Element, x: number, y: number) => {
  const from = centerOf(target);
  return commands.mouse([{ type: 'move', ...from }, { type: 'down' }, { type: 'move', x: from.x + x, y: from.y + y, steps: 4 }, { type: 'up' }]);
};
const titleBarOf = (part: Element) => rootOf(part).firstElementChild!.firstElementChild!;
const isInFront = (part: Element) => {
  const { x, y } = centerOf(part);
  return part.contains(document.elementFromPoint(x, y));
};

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
  expect(status()[0]!.querySelector('[role=progressbar]')?.getAttribute('aria-label')).toBe('アプリ0を起動中');

  loading.resolve({ default: start });
  await expect.poll(() => status().length).toBe(1);
  expect(isOpened()).toBe(true);
  expect(centerOf(rootOf(status()[0]!))).toEqual(second);
});

test('すべてのウインドウの前面に表示され, 消えていく間もユーザがウインドウを押せる', async () => {
  const animations: Animation[] = [];
  const animate = Element.prototype.animate;
  // 確認する時間を確保するため, 開始時点で止める.
  vi.spyOn(Element.prototype, 'animate').mockImplementation(function (this: Element, ...args) {
    const animation = animate.apply(this, args);
    animation.pause();
    animations.push(animation);
    return animation;
  });
  const loading = Promise.withResolvers<{ default: AppStart }>();
  await autostart({ load: async () => ({ default: start }) }, { load: () => loading.promise });
  await expect.poll(isOpened).toBe(true);
  // 最初のアプリケーションのものはすでに消えている可能性がある.
  await expect.poll(() => status().length).toBeGreaterThan(0);
  const shown = status().at(-1)!;
  const window = [...el.querySelectorAll('span')].find((span) => span.textContent === 'Opened')!.parentElement!;
  const { x, y } = centerOf(shown);
  const bar = centerOf(window);
  await drag(window, x - bar.x, y - bar.y);
  await expect.poll(() => Math.abs(centerOf(window).x - x)).toBeLessThan(2);
  expect(isInFront(shown)).toBe(true);

  loading.resolve({ default: start });
  await expect.poll(() => rootOf(shown).inert).toBe(true);
  expect(isInFront(shown)).toBe(false);
  // 拡大率の変更でずれてしまうため, 位置はルートに持たせている.
  const frame = rootOf(shown).firstElementChild;
  const fading = animations.find(({ effect }) => (effect as KeyframeEffect).target === frame);
  expect(fading).toBeDefined();
  expect(shown.isConnected).toBe(true);
  for (const animation of animations) animation.finish();
  await expect.poll(() => shown.isConnected).toBe(false);
});

test('デスクトップが小さくなっても手の届く範囲に残る', async () => {
  await autostart({ load: () => new Promise(() => {}) });
  await expect.poll(() => status().length).toBe(1);
  const root = rootOf(status()[0]!);
  el.style.width = '900px';
  await expect.poll(() => Math.abs(centerOf(root).x - centerOf(el).x)).toBeLessThanOrEqual(1);
  // ユーザがタイトルバーに届かなくなるデスクトップの上端より上には置かない.
  el.style.height = '60px';
  await expect.poll(() => root.getBoundingClientRect().top).toBe(el.getBoundingClientRect().top);
  el.style.height = '720px';
  await expect.poll(() => Math.abs(centerOf(root).y - centerOf(el).y)).toBeLessThanOrEqual(1);

  await drag(titleBarOf(status()[0]!), 300, 0);
  const { left } = root.getBoundingClientRect();
  el.style.width = `${left + 100}px`;
  await expect.poll(() => root.offsetParent!.clientWidth).toBe(left + 100);
  expect(root.getBoundingClientRect().left).toBe(left);
  el.style.width = `${left - 100}px`;
  await expect.poll(() => root.getBoundingClientRect().left).toBe(el.getBoundingClientRect().right - 40);
});

test('閉じるボタンから始めたドラッグではダイアログが動かない', async () => {
  await autostart({ load: () => Promise.reject(new Error('Not found')) });
  await expect.poll(dialog).not.toBeNull();
  const root = rootOf(dialog()!);
  await expect.poll(() => centerOf(root).x).toBe(centerOf(el).x);
  const { left } = root.getBoundingClientRect();
  await drag(titleBarOf(dialog()!).querySelector('button')!, 60, 60);
  expect(root.getBoundingClientRect().left).toBe(left);
  await drag(titleBarOf(dialog()!), 60, 60);
  expect(root.getBoundingClientRect().left).toBe(left + 60);
});

test('バーにアプリケーションがどれくらい読み込まれたかが表示される', async () => {
  let arrive!: (bytes: number) => void;
  const body = new ReadableStream({ start: (stream) => void (arrive = (bytes) => stream.enqueue(new Uint8Array(bytes))) });
  vi.spyOn(window, 'fetch').mockImplementation(async (url) => (String(url) === '/app.js' ? new Response(body) : originalFetch(url)));
  performance.mark('silica-keeps-files');
  await autostart({ load: () => new Promise(() => {}), files: [{ url: '/app.js', size: 200 }] });
  performance.clearMarks('silica-keeps-files');
  const position = () => status()[0]?.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow');
  await expect.poll(() => status().length).toBe(1);
  expect(position()).toBeNull();
  arrive(50);
  await expect.poll(position).toBe('25');
  arrive(100);
  await expect.poll(position).toBe('75');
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

test('起動できなかったアプリケーションは再び開ける', async () => {
  const load = vi.fn<AppDeclaration['load']>().mockRejectedValueOnce(new Error('Not found')).mockResolvedValue({ default: start });
  await autostart({ load });
  await expect.poll(dialog).not.toBeNull();
  const shown = dialog()!;
  expect(shown.querySelector('h2')?.textContent).toBe('アプリ0を起動できませんでした');
  await expect.poll(() => centerOf(rootOf(shown)).x).toBe(centerOf(el).x);

  const top = rootOf(shown).getBoundingClientRect().top;
  const { height } = rootOf(shown).getBoundingClientRect();
  await press(buttonOf(shown, '詳細'));
  await expect.poll(() => rootOf(shown).getBoundingClientRect().height).toBeGreaterThan(height);
  // 詳細が開くまでボタンの位置が動く.
  await expect.poll(() => shown.getAnimations({ subtree: true })).toEqual([]);
  expect(rootOf(shown).getBoundingClientRect().top).toBe(top);
  expect(shown.querySelector('pre')?.textContent).toMatch(/^yamaoki\.test\.app0\nError: Not found\nsilica \d/);

  await press(buttonOf(shown, '再度開く'));
  await expect.poll(isOpened).toBe(true);
  await expect.poll(() => [dialog(), status().length]).toEqual([null, 0]);
});

test('失敗を閉じると何も残らない', async () => {
  await autostart({ load: () => Promise.reject(new Error('Not found')) });
  await expect.poll(dialog).not.toBeNull();
  await press(buttonOf(dialog()!, '閉じる'));
  await expect.poll(() => [dialog(), status().length]).toEqual([null, 0]);
});

test('代わりにアプリケーションのスプラッシュが表示され, 自身を削除する', async () => {
  class TestSplash extends HTMLElement implements Splash {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = '<style>:host { display: block; width: 300px; height: 200px; }</style>';
    }
    progress() {}
    fail() {
      this.dataset['failed'] = '';
    }
    finish() {
      this.dataset['finished'] = '';
    }
  }
  const loading = Promise.withResolvers<{ default: AppStart }>();
  await autostart({ load: () => loading.promise, splash: async () => ({ default: TestSplash }) });
  const splash = await vi.waitFor(() => el.querySelector<TestSplash>('[data-failed], silica-app-splash-1') ?? Promise.reject(new Error('No splash')));
  await expect.poll(() => centerOf(splash)).toEqual(centerOf(el));
  // 最初の配置は 1 フレーム後に終わる.
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
  splash.style.padding = '20px';
  await expect.poll(() => centerOf(splash)).toEqual(centerOf(el));
  expect(status()).toEqual([]);

  loading.reject(new Error('Not found'));
  await expect.poll(dialog).not.toBeNull();
  expect(splash.dataset['failed']).toBe('');
  await press(buttonOf(dialog()!, '閉じる'));
  await expect.poll(() => splash.dataset['finished']).toBe('');
  // ダイアログはスプラッシュと一緒に消える.
  expect(splash.isConnected).toBe(true);
  const { x, y } = centerOf(splash);
  expect(splash.contains(document.elementFromPoint(x, y))).toBe(false);
  splash.remove();
  await expect.poll(dialog).toBeNull();
});
