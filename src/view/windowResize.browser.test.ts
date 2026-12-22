import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { commands, server } from 'vitest/browser';
import type { MouseStep, PointerInput } from '../../vitest.config.ts';
import { defineAppStart } from './app.ts';
import { mount } from './mount.tsx';

declare module 'vitest/browser' {
  interface BrowserCommands {
    mouse: (steps: MouseStep[]) => Promise<void>;
    pointer: (input: PointerInput, steps: MouseStep[]) => Promise<void>;
  }
}

// mount で開いた 2 つのウインドウ. 2 つ目は 1 つ目の少し右下に開き, どちらも各テストで共有される.
let back: HTMLElement;
let front: HTMLElement;
const onBackPress = vi.fn();
const scroller = document.createElement('div');

const rootOf = (title: string) =>
  vi.waitFor(() => {
    const root = [...document.querySelectorAll('span')].find((span) => span.textContent === title)?.parentElement?.parentElement?.parentElement;
    if (!root?.style.transform) throw new Error(`ウインドウ "${title}" はまだ配置されていません`);
    return root;
  });

beforeAll(async () => {
  const el = document.createElement('div');
  el.style.cssText = 'width: 1280px; height: 720px;';
  document.body.append(el);
  // 指でスクロールできる中身.
  scroller.style.cssText = 'width: 100%; height: 100%; overflow: auto;';
  scroller.innerHTML = '<div style="width: 3000px; height: 3000px"></div>';
  scroller.addEventListener('pointerdown', onBackPress);
  const start = defineAppStart(({ openWindow }) => {
    openWindow({ title: 'back', content: (target) => target.append(scroller) });
    openWindow({
      title: 'front',
      content: (target) => {
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'display: block; width: 100%; height: 100%; border: 0;';
        target.append(iframe);
      },
    });
    return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null };
  });
  await mount(el, {
    apps: [{ app: { id: 'yamaoki.test.resize', name: 'Test', load: async () => ({ default: start }) }, autostart: true }],
  });
  back = await rootOf('back');
  front = await rootOf('front');
});

const isFront = (root: HTMLElement) => root.style.zIndex === '2';
const boundsOf = (root: HTMLElement) => {
  const { left, top, right, bottom } = root.getBoundingClientRect();
  return { left, top, right, bottom };
};
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

type Point = { x: number; y: number };
const drag = async (from: Point, delta: Point, input?: PointerInput) => {
  const steps: MouseStep[] = [
    { type: 'move', ...from },
    { type: 'down' },
    { type: 'move', x: from.x + delta.x, y: from.y + delta.y, steps: 5 },
    { type: 'up' },
  ];
  await (input === undefined ? commands.mouse(steps) : commands.pointer(input, steps));
  await nextFrame();
};

// もう一方のウインドウに覆われることのない右下角を使って, 前面のウインドウを最前面に持ってくる.
beforeEach(async () => {
  const { right, bottom } = boundsOf(front);
  await commands.mouse([{ type: 'move', x: right - 12, y: bottom - 12 }, { type: 'down' }, { type: 'up' }]);
  await expect.poll(() => isFront(front)).toBe(true);
  onBackPress.mockClear();
});

// ポインタが (20, 10) 動いたときの各辺の移動量. 他の辺は動いてはならない.
const EDGES = {
  n: { top: 10 },
  s: { bottom: 10 },
  w: { left: 20 },
  e: { right: 20 },
  nw: { left: 20, top: 10 },
  ne: { right: 20, top: 10 },
  sw: { left: 20, bottom: 10 },
  se: { right: 20, bottom: 10 },
};

for (const [edge, expected] of Object.entries(EDGES)) {
  test(`${edge} の辺のすぐ外側をドラッグするとその辺だけ動く`, async () => {
    const before = boundsOf(front);
    const x = edge.includes('w') ? before.left - 2 : edge.includes('e') ? before.right + 2 : (before.left + before.right) / 2;
    const y = edge.includes('n') ? before.top - 2 : edge.includes('s') ? before.bottom + 2 : (before.top + before.bottom) / 2;
    await drag({ x, y }, { x: 20, y: 10 });
    const after = boundsOf(front);
    for (const side of ['left', 'top', 'right', 'bottom'] as const) {
      // WebKit はマウスを画面の整数ピクセル単位で動かすため, 移動量がわずかにずれることがある.
      expect(Math.abs(after[side] - before[side] - ((expected as Partial<typeof before>)[side] ?? 0)), side).toBeLessThanOrEqual(
        side in expected ? 1 : 0,
      );
    }
  });
}

test('ウインドウ内側の最も外側のピクセルでもリサイズできる', async () => {
  const before = boundsOf(front);
  await drag({ x: before.right - 1, y: (before.top + before.bottom) / 2 }, { x: 20, y: 0 });
  expect(boundsOf(front).right).toBeGreaterThan(before.right + 15);
});

test('ウインドウ内の iframe の上を通って縮小してもポインタに追従する', async () => {
  const before = boundsOf(front);
  await drag({ x: before.right + 2, y: (before.top + before.bottom) / 2 }, { x: -100, y: 0 });
  expect(Math.abs(boundsOf(front).right - before.right + 100)).toBeLessThanOrEqual(1);
});

test('ハンドルを押すとウインドウが最前面に来る', async () => {
  const { left, top } = boundsOf(back);
  await commands.mouse([{ type: 'move', x: left + 100, y: top - 2 }, { type: 'down' }, { type: 'up' }]);
  await expect.poll(() => isFront(back)).toBe(true);
});

// 前面のウインドウの左辺から 8 px 外側: そこには指用のハンドルだけがあり, 背面のウインドウの中身の上にある.
const nearLeftEdge = () => {
  const { left, top } = boundsOf(front);
  return { x: left - 8, y: top + 100 };
};

test('辺から離れた位置では, マウスは背面のウインドウを押す', async () => {
  const before = boundsOf(front);
  await drag(nearLeftEdge(), { x: 20, y: 0 });
  expect(onBackPress).toHaveBeenCalledOnce();
  await expect.poll(() => isFront(back)).toBe(true);
  expect(boundsOf(front)).toEqual(before);
});

const input = { pressure: 0.5, tiltX: 0, tiltY: 0 };

test.runIf(server.browser === 'chromium')('辺から離れた位置では, ペンは背面のウインドウを押す', async () => {
  const before = boundsOf(front);
  await drag(nearLeftEdge(), { x: 20, y: 0 }, { type: 'pen', ...input });
  expect(onBackPress).toHaveBeenCalledOnce();
  expect(boundsOf(front)).toEqual(before);
});

test.runIf(server.browser === 'chromium')('辺から離れた位置では, 指は背面のウインドウに触れずにリサイズする', async () => {
  const before = boundsOf(front);
  const from = nearLeftEdge();
  // マウスポインタは同じ位置で静止している.
  await commands.mouse([{ type: 'move', ...from }]);
  await drag(from, { x: -15, y: -60 }, { type: 'touch', ...input });
  expect(boundsOf(front)).toEqual({ ...before, left: before.left - 15 });
  expect(onBackPress).not.toHaveBeenCalled();
  expect(isFront(front)).toBe(true);
  expect(scroller.scrollTop).toBe(0);
});

test.runIf(server.browser === 'chromium')('辺からさらに離れた位置では, 指は背面のウインドウをスクロールする', async () => {
  const before = boundsOf(front);
  const { x, y } = nearLeftEdge();
  await drag({ x: x - 8, y }, { x: 0, y: -60 }, { type: 'touch', ...input });
  await expect.poll(() => scroller.scrollTop).toBeGreaterThan(0);
  expect(boundsOf(front)).toEqual(before);
});
