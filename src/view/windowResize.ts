// 辺と角のハンドルをドラッグしてウインドウをリサイズする.
import type { WindowStore } from '../agate/store.ts';
import type { ResizeEdge } from '../agate/types.ts';
import { inputKind } from './input.ts';
import { attachPointerDrag } from './pointerDrag.ts';

// 要素内のすべてのハンドルにドラッグを割り当てる. 解除する関数を返す.
// slop はない: タイトルバーとは異なりハンドルは押されても他の動作をせず, ユーザは 1 px 単位で大きさを調整できる.
export function attachWindowResize<Id>(handles: HTMLElement, store: WindowStore<Id>, id: Id): () => void {
  const detach = [...handles.querySelectorAll<HTMLElement>('[data-resize-edge]')].map((handle) =>
    attachPointerDrag(handle, {
      slop: 0,
      begin: () => {
        const start = store.get(id);
        if (start === undefined) return undefined;
        return (delta) => store.resize(id, start, handle.dataset['resizeEdge'] as ResizeEdge, delta);
      },
    }),
  );
  return () => {
    for (const each of detach) each();
  };
}

// ウインドウの親要素を受け取る. ウインドウからより遠くまで延びるハンドルを指で使えるようにする. 停止する関数を返す.
// マウスとペンはこれらのハンドルを通り抜けて背面の要素に届く必要があるが, ページが入力の種類を知る前に
// ブラウザが押された要素を選んでしまう. ホバーできないペンや, 静止しているマウスポインタの隣の指は, 事前に手掛かりを与えない.
// そのためすべての入力を通り抜けさせ, 指で押されたときだけ, その押下を下のハンドルに引き渡す.
export function attachTouchResize(windows: HTMLElement): () => void {
  const doc = windows.ownerDocument;
  let handedOver = false;

  const handleAt = (x: number, y: number): Element | undefined => {
    const groups = windows.querySelectorAll<HTMLElement>('[data-touch-only]');
    for (const group of groups) group.style.pointerEvents = 'auto';
    // ブラウザがハンドルを見つけるため, ウインドウの重なり順が守られる.
    const found = doc.elementFromPoint(x, y);
    for (const group of groups) group.style.pointerEvents = '';
    return found?.closest('[data-touch-only]') ? found : undefined;
  };

  // React がハンドルの背面のウインドウを最前面に持ってくる前に押下を止めるため, document で監視する.
  const onPointerDown = (event: PointerEvent) => {
    // 下で引き渡された押下もここに来る.
    if (!event.isTrusted) return;
    handedOver = false;
    if (!event.isPrimary || inputKind(event) !== 'touch') return;
    const handle = handleAt(event.clientX, event.clientY);
    if (handle === undefined) return;
    handedOver = true;
    event.stopImmediatePropagation();
    handle.dispatchEvent(new PointerEvent(event.type, event));
  };

  // pointerdown の後に touchstart が続く. これがないと, ハンドルの背面がスクロールしてドラッグから指が奪われてしまう.
  const onTouchStart = (event: TouchEvent) => {
    if (!handedOver) return;
    handedOver = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  doc.addEventListener('pointerdown', onPointerDown, true);
  doc.addEventListener('touchstart', onTouchStart, { capture: true, passive: false });
  return () => {
    doc.removeEventListener('pointerdown', onPointerDown, true);
    doc.removeEventListener('touchstart', onTouchStart, true);
  };
}
