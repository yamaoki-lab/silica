// タイトルバーをドラッグしてウインドウを移動する.
import type { WindowStore } from '../agate/store.ts';
import { attachPointerDrag } from './pointerDrag.ts';

// 操作できる要素. HTML の仕様の "interactive content" に揃える (tabindex の付いた要素もこれに入る).
// role="button" 等で作ったボタンも, キーボードで操作できるよう tabindex を持つので, ここに当たる.
const CONTROLS = [
  'a[href]',
  'audio[controls]',
  'button',
  'details',
  'embed',
  'iframe',
  'img[usemap]',
  'input:not([type="hidden"])',
  'label',
  'select',
  'textarea',
  'video[controls]',
  '[tabindex]',
].join(', ');

// ネイティブのタイトルバーと同じく, タイトルバーの中の操作できる要素の上で押した時は, ドラッグを始めずその要素に任せる.
// タイトルバー自身とその外側は見ない. ウインドウの枠がフォーカスのために tabindex を持っても, ドラッグは止まらない.
export function isOnControl(target: EventTarget | null, handle: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  const control = target.closest(CONTROLS);
  return control !== null && control !== handle && handle.contains(control);
}

// 返した関数で外す.
export function attachWindowDrag<Id>(handle: HTMLElement, store: WindowStore<Id>, id: Id): () => void {
  return attachPointerDrag(handle, {
    begin: (event) => {
      const start = store.get(id);
      if (start === undefined || isOnControl(event.target, handle)) return undefined;
      return (delta) => store.move(id, { x: start.x + delta.x, y: start.y + delta.y });
    },
  });
}
