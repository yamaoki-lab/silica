// ウインドウをリサイズするために辺と角に置く見えないハンドル.
import { style } from '@react-spectrum/s2/style' with { type: 'macro' };
import type { CSSProperties, Ref } from 'react';

// ハンドルがウインドウの外側と内側に延びる長さ, および角から辺に沿って延びる長さ (CSS px 単位).
// 外側の長さは旧コンソールに由来する. 内側の長さにより, デスクトップの端に触れている辺もつかめるようになり,
// 枠線とタイトルバーのパディングだけを覆う薄さにしている.
const OUTSIDE = 4;
const INSIDE = 2;
const CORNER = 16;
// 指はマウスやペンより精度が低いため, より遠くまで延びるハンドルも用意している.
const TOUCH_OUTSIDE = 12;

const EDGES = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'] as const;
type Edge = (typeof EDGES)[number];

const CURSORS: Readonly<Record<Edge, CSSProperties['cursor']>> = {
  n: 'ns-resize',
  s: 'ns-resize',
  w: 'ew-resize',
  e: 'ew-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
};

const handle = style({ position: 'absolute', touchAction: 'none' });

// この要素はハンドルをまとめるだけのもの. ハンドルはウインドウを基準に配置される.
const group = style({ display: 'contents' });

// ビューが指の下にあるハンドルを探すまでは, すべての入力が指用のハンドルを通り抜ける.
const touchGroup = style({ display: 'contents', pointerEvents: 'none' });

function handleStyle(edge: Edge, outside: number): CSSProperties {
  const thickness = outside + INSIDE;
  const result: CSSProperties = { cursor: CURSORS[edge] };
  if (edge.includes('n')) result.top = -outside;
  if (edge.includes('s')) result.bottom = -outside;
  if (edge.includes('w')) result.left = -outside;
  if (edge.includes('e')) result.right = -outside;
  if (edge === 'n' || edge === 's') return { ...result, left: CORNER, right: CORNER, height: thickness };
  if (edge === 'w' || edge === 'e') return { ...result, top: CORNER, bottom: CORNER, width: thickness };
  // 角はウインドウの中身を覆わないように L 字型にしている.
  // ウインドウの角丸も覆えるよう, L 字の内側は斜めに切り欠いている.
  const size = outside + CORNER;
  const cut = thickness + 5;
  const points = [
    [0, 0],
    [size, 0],
    [size, thickness],
    [cut, thickness],
    [thickness, cut],
    [thickness, size],
    [0, size],
  ].map(([x = 0, y = 0]) => `${edge.includes('e') ? size - x : x}px ${edge.includes('s') ? size - y : y}px`);
  return { ...result, width: size, height: size, clipPath: `polygon(${points.join(', ')})` };
}

export interface ResizeHandlesProps {
  // ハンドルの親要素. 各ハンドルはリサイズ対象の辺を data-resize-edge に持つ.
  // 指用のハンドルは data-touch-only を持つ要素の中にある.
  ref?: Ref<HTMLDivElement>;
}

export function ResizeHandles({ ref }: ResizeHandlesProps) {
  const handles = (outside: number) =>
    EDGES.map((edge) => <div key={edge} data-resize-edge={edge} className={handle} style={handleStyle(edge, outside)} />);
  return (
    <div ref={ref} className={group}>
      <div data-touch-only="" className={touchGroup}>
        {handles(TOUCH_OUTSIDE)}
      </div>
      {handles(OUTSIDE)}
    </div>
  );
}
