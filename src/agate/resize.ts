// ウインドウの辺や角をドラッグしてリサイズするときの制限.
import { MIN_VISIBLE_MARGIN, computeResizedBounds } from './geometry.ts';
import type { Bounds, ContainerSize, ResizeEdge } from './types.ts';

// フレームとタイトルバーを含めたウインドウ全体の大きさ.
export interface WindowSize {
  readonly width: number;
  readonly height: number;
}

/**
 * ドラッグ開始時の位置と大きさ, およびそれ以降の総移動量から, ウインドウの位置と大きさを計算する.
 * ドラッグした辺は, ウインドウをつかめなくなる位置で止まる:
 * タイトルバーがデスクトップより上に出ることはなく, 移動するときと同じだけの部分がデスクトップ上に残る.
 * すでに制限を超えているウインドウや最小サイズより小さいウインドウはジャンプしない: それ以上進めなくなるだけである.
 */
export function computeLimitedResize(
  start: Bounds,
  edge: ResizeEdge,
  delta: { x: number; y: number },
  minSize: WindowSize,
  container: ContainerSize,
): Bounds {
  let dx = Math.round(delta.x);
  let dy = Math.round(delta.y);
  if (edge.includes('e')) dx = Math.max(dx, Math.min(0, MIN_VISIBLE_MARGIN - (start.x + start.width)));
  if (edge.includes('w')) dx = Math.min(dx, Math.max(0, container.width - MIN_VISIBLE_MARGIN - start.x));
  if (edge.includes('n')) {
    dy = Math.max(dy, Math.min(0, -start.y));
    dy = Math.min(dy, Math.max(0, container.height - MIN_VISIBLE_MARGIN - start.y));
  }
  return computeResizedBounds(start, edge, dx, dy, Math.min(minSize.width, start.width), Math.min(minSize.height, start.height));
}
