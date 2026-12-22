// 前面のウインドウ. どのウインドウが前面かはセッションが決めており, ストアはそれに合わせてウインドウを重ねるだけである.
import type { WindowStore } from '../agate/store.ts';
import type { Session } from '../session/index.ts';
import type { WindowId } from './app.ts';

export interface FrontWindow<Id> {
  // 前面にウインドウがない時は undefined.
  readonly get: () => Id | undefined;
  readonly subscribe: (listener: () => void) => () => void;
  // ウインドウを前面に出すよう求める. モーダルウインドウが妨げている時など, セッションが拒否することがある.
  readonly request: (id: Id) => void;
}

// ウインドウが前面に出される前にストアに入っているよう, `followSession` の後に呼ぶ.
export function followFrontWindow(session: Session, store: WindowStore<WindowId>): FrontWindow<WindowId> {
  const listeners = new Set<() => void>();
  let front: WindowId | undefined;
  session.subscribe(({ body }) => {
    if (body?.$case !== 'frontWindowChanged') return;
    // 前面にウインドウがない時, セッションは 0 を送る.
    front = body.value.windowId === 0 ? undefined : (body.value.windowId as WindowId);
    if (front !== undefined) store.raise(front);
    for (const listener of listeners) listener();
  });
  return {
    get: () => front,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    request: (id) => {
      if (id === front) return;
      // 拒否された場合は何も処理しなくてよい: 前面のウインドウがそのまま変わらないだけである.
      session.send({ body: { $case: 'bringWindowToFront', value: { windowId: id } } });
    },
  };
}
