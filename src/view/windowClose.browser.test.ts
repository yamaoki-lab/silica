import { beforeAll, expect, test, vi } from 'vitest';
import { commands } from 'vitest/browser';
import type { MouseStep } from '../../vitest.config.ts';
import { defineAppStart } from './app.ts';
import { mount } from './mount.tsx';

declare module 'vitest/browser' {
  interface BrowserCommands {
    mouse: (steps: MouseStep[]) => Promise<void>;
  }
}

// mount で開いた実際のウインドウ. このファイルのテストはこれらを共有し, 順番に実行される.
const cleanup = vi.fn();

beforeAll(async () => {
  const el = document.createElement('div');
  el.style.cssText = 'width: 1280px; height: 720px;';
  document.body.append(el);
  const start = defineAppStart(({ openWindow }) => {
    openWindow({ title: 'first', content: () => cleanup });
    openWindow({ title: 'second', content: () => {} });
    return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null };
  });
  await mount(el, {
    apps: [{ app: { id: 'yamaoki.test.close', name: 'Test', load: async () => ({ default: start }) }, autostart: true }],
  });
  await vi.waitFor(() => {
    if (!rootOf('second')?.style.transform) throw new Error('ウインドウがまだ配置されていません');
  });
});

const rootOf = (title: string) =>
  [...document.querySelectorAll('span')].find((span) => span.textContent === title)?.parentElement?.parentElement?.parentElement;

const opacityOf = (title: string) => getComputedStyle(rootOf(title)!.querySelector('button')!.parentElement!).opacity;

async function pressCloseButton(title: string) {
  const rect = rootOf(title)!.querySelector('button')!.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  await commands.mouse([{ type: 'move', x, y }, { type: 'down' }, { type: 'up' }]);
}

test('背面のウインドウの閉じるボタンは薄く表示される', () => {
  expect(opacityOf('second')).toBe('1');
  expect(opacityOf('first')).toBe('0.5');
});

test('背面のウインドウの閉じるボタンを押すと 1 回で閉じる', async () => {
  await pressCloseButton('first');
  await expect.poll(() => rootOf('first')).toBeUndefined();
  expect(cleanup).toHaveBeenCalledOnce();
  expect(rootOf('second')).toBeDefined();
});

test('最後のウインドウの閉じるボタンを押すと閉じる', async () => {
  await pressCloseButton('second');
  await expect.poll(() => rootOf('second')).toBeUndefined();
});
