import { describe, expect, test, vi } from 'vitest';
import { MIN_VISIBLE_MARGIN, MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH } from './geometry.ts';
import { computeLimitedResize } from './resize.ts';
import { WindowStore } from './store.ts';

const container = { width: 1000, height: 600 };
const minSize = { width: 200, height: 120 };
const start = { x: 100, y: 100, width: 300, height: 200 };

describe('computeLimitedResize', () => {
  test('上端はデスクトップの上端で止まり, 下端は動かない', () => {
    expect(computeLimitedResize(start, 'n', { x: 0, y: -500 }, minSize, container)).toEqual({ x: 100, y: 0, width: 300, height: 300 });
  });

  test('左端, 右端, および下端はデスクトップの外に出られる', () => {
    expect(computeLimitedResize(start, 'sw', { x: -300, y: 900 }, minSize, container)).toEqual({ x: -200, y: 100, width: 600, height: 1100 });
    expect(computeLimitedResize(start, 'e', { x: 900, y: 0 }, minSize, container)).toEqual({ ...start, width: 1200 });
  });

  test('外側に向かって縮小してもウインドウの一部はデスクトップ上に残る', () => {
    const left = computeLimitedResize({ ...start, x: -500, width: 800 }, 'e', { x: -900, y: 0 }, minSize, container);
    expect(left.x + left.width).toBe(MIN_VISIBLE_MARGIN);
    const right = computeLimitedResize({ ...start, x: 700, width: 800 }, 'w', { x: 900, y: 0 }, minSize, container);
    expect(right).toMatchObject({ x: container.width - MIN_VISIBLE_MARGIN, width: 540 });
    const bottom = computeLimitedResize({ ...start, y: 400, height: 500 }, 'n', { x: 0, y: 900 }, minSize, container);
    expect(bottom).toMatchObject({ y: container.height - MIN_VISIBLE_MARGIN, height: 340 });
  });

  test('すでに制限を超えているウインドウはジャンプしない', () => {
    const small = { x: 0, y: 0, width: 150, height: 80 };
    expect(computeLimitedResize(small, 'se', { x: 0, y: 0 }, minSize, container)).toEqual(small);
    expect(computeLimitedResize(small, 'se', { x: -50, y: -50 }, minSize, container)).toEqual(small);
    const outside = { x: 1200, y: 700, width: 300, height: 200 };
    expect(computeLimitedResize(outside, 'nw', { x: 0, y: 0 }, minSize, container)).toEqual(outside);
  });

  test('移動量を丸めるため, 反対側の辺は動かない', () => {
    expect(computeLimitedResize(start, 'nw', { x: 10.4, y: 10.6 }, minSize, container)).toEqual({ x: 110, y: 111, width: 290, height: 189 });
  });
});

describe('WindowStore.resize', () => {
  const openWindow = (size?: { width: number; height: number }) => {
    const store = new WindowStore<number>(container);
    store.open(1, 'yamaoki.editor', size);
    const bounds = store.place(1, { width: 2, height: 30 });
    if (bounds === undefined) throw new Error('配置されていません');
    return { store, bounds };
  };

  test('一覧に大きさを通知し, 位置は変わったときだけ通知する', () => {
    const { store, bounds } = openWindow();
    const onList = vi.fn();
    const onPosition = vi.fn();
    store.subscribe(onList);
    store.subscribePosition(1, onPosition);
    store.resize(1, bounds, 'e', { x: 10, y: 0 });
    expect(store.entries()[0]).toMatchObject({ width: bounds.width + 10, height: bounds.height });
    expect([onList.mock.calls.length, onPosition.mock.calls.length]).toEqual([1, 0]);
    store.resize(1, bounds, 'w', { x: 10, y: 0 });
    expect(store.get(1)).toEqual({ ...bounds, x: bounds.x + 10, width: bounds.width - 10 });
    expect([onList.mock.calls.length, onPosition.mock.calls.length]).toEqual([2, 1]);
    store.resize(1, bounds, 'w', { x: 10, y: 0 });
    expect([onList.mock.calls.length, onPosition.mock.calls.length]).toEqual([2, 1]);
  });

  test('既定の最小サイズ, またはウインドウ固有の最小サイズで止まる', () => {
    const far = { x: -5000, y: -5000 };
    const byDefault = openWindow();
    byDefault.store.resize(1, byDefault.bounds, 'se', far);
    expect(byDefault.store.get(1)).toMatchObject({ width: MIN_WINDOW_WIDTH, height: MIN_WINDOW_HEIGHT });
    const smaller = openWindow({ width: 90, height: 60 });
    smaller.store.resize(1, smaller.bounds, 'se', far);
    expect(smaller.store.get(1)).toMatchObject({ width: 90, height: 60 });
  });

  test('ウインドウが配置される前は何もしない', () => {
    const store = new WindowStore<number>(container);
    store.open(1, 'yamaoki.editor');
    store.resize(1, start, 'se', { x: 10, y: 10 });
    expect(store.get(1)).toBeUndefined();
  });
});
