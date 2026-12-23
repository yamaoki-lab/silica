// 要素にドラッグを割り当てる. 判定は DragGesture が行い, このファイルはイベントの登録と解除を行う. ドラッグの動作は呼び出し元が決める.
import { DragGesture } from './drag.ts';

type Point = { x: number; y: number };

export interface PointerDragOptions {
  // ハンドルが押されたときに呼ばれる. 押下以降の移動量に対する処理を返すか, ドラッグを開始しない場合は undefined を返す.
  readonly begin: (event: PointerEvent) => ((delta: Point) => void) | undefined;
  // ドラッグが始まるまでにポインタが動く距離. 省略すると入力の種類ごとの既定値を使う.
  readonly slop?: number;
}

// 返した関数で外す.
export function attachPointerDrag(handle: HTMLElement, { begin, slop }: PointerDragOptions): () => void {
  const doc = handle.ownerDocument;
  const view = doc.defaultView;
  if (view === null) return () => {};
  let gesture: DragGesture | undefined;
  let apply: ((delta: Point) => void) | undefined;
  let pending: Point | undefined;
  let frame = 0;

  // ストアへの書き込みは1フレームに1回まで. pointermove は1フレームに何度も来ることがある.
  const flush = () => {
    frame = 0;
    if (pending === undefined) return;
    apply?.(pending);
    pending = undefined;
  };

  // 押下時にポインタをキャプチャする. キャプチャされるまでは, Firefox はポインタが入った iframe にそのイベントを渡すため,
  // 素早いドラッグでは移動と終了が失われてしまう.
  // その後に続くクリックはハンドルに届くため, ハンドル内のボタンの押下に対して `begin` は undefined を返す必要がある.
  const onDown = (event: PointerEvent) => {
    if (gesture !== undefined) return;
    const next = DragGesture.begin(event, slop);
    if (next === undefined) return;
    apply = begin(event);
    if (apply === undefined) return;
    gesture = next;
    handle.setPointerCapture(event.pointerId);
    for (const [type, listener] of tracking) doc.addEventListener(type, listener, true);
    for (const type of prevented) doc.addEventListener(type, prevent, true);
  };

  const onMove = (event: PointerEvent) => {
    if (gesture === undefined || event.pointerId !== gesture.pointerId) return;
    const delta = gesture.update(event);
    if (delta === undefined) return;
    pending = delta;
    if (frame === 0) frame = view.requestAnimationFrame(flush);
  };

  // 離した時も, 途切れた時 (pointercancel, lostpointercapture) も, 残りを先に当ててその位置で終える.
  // 指で押すと, ブラウザは押された要素 (タイトルの文字など) に暗黙にポインタをキャプチャする. それをタイトルバーへ移すと,
  // 元の要素に lostpointercapture が届くため, 途切れたと見るのはタイトルバー自身がキャプチャを失った時だけにする.
  const onEnd = (event: PointerEvent) => {
    if (gesture === undefined || event.pointerId !== gesture.pointerId) return;
    if (event.type === 'lostpointercapture' && event.target !== handle) return;
    gesture = undefined;
    stopTracking();
    if (frame !== 0) view.cancelAnimationFrame(frame);
    flush();
  };

  // ブラウザは同じ押下に反応してはならない. WebKit は user-select が none の箇所でもテキストの選択を開始し,
  // Firefox はすでに選択されているテキストのドラッグを開始し, ポインタを奪ってしまう.
  const prevented = ['selectstart', 'dragstart'] as const;
  const prevent = (event: Event) => event.preventDefault();

  const tracking = [
    ['pointermove', onMove],
    ['pointerup', onEnd],
    ['pointercancel', onEnd],
    ['lostpointercapture', onEnd],
  ] as const;
  const stopTracking = () => {
    for (const [type, listener] of tracking) doc.removeEventListener(type, listener, true);
    for (const type of prevented) doc.removeEventListener(type, prevent, true);
  };

  handle.addEventListener('pointerdown', onDown);
  return () => {
    handle.removeEventListener('pointerdown', onDown);
    stopTracking();
    if (frame !== 0) view.cancelAnimationFrame(frame);
  };
}
