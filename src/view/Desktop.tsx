// デスクトップと, その上のウインドウを描く. React はストアの一覧だけを読み, 位置は要素の transform に直接適用する.
import { Component, useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { WindowEntry, WindowStore } from '../agate/store.ts';
import { DesktopSurface, WindowFrame } from '../passion/window.tsx';
import type { WindowContent } from './app.ts';
import type { FrontWindow } from './frontWindow.ts';
import { attachWindowDrag } from './windowDrag.ts';
import { attachTouchResize, attachWindowResize } from './windowResize.ts';

export interface DesktopProps<Id> {
  store: WindowStore<Id>;
  front: FrontWindow<Id>;
  // ウインドウのタイトル. セッションのイベントで view が持つ.
  titleOf: (id: Id) => string;
  // ウインドウの中身. ない場合は空.
  contentOf?: (id: Id) => WindowContent | undefined;
  // 閉じるボタンが押されたときにウインドウを閉じるよう要求する. これがない場合, ウインドウには閉じるボタンがない.
  onClose?: (id: Id) => void;
  // 初めて描いた時に呼ぶ. mount はこれでデスクトップが出たことを知る.
  onReady?: () => void;
  // ウインドウの上に描画される.
  children?: ReactNode;
}

export function Desktop<Id>({ store, front, titleOf, contentOf, onClose, onReady, children }: DesktopProps<Id>) {
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
  const getSnapshot = useCallback(() => store.entries(), [store]);
  const entries = useSyncExternalStore(subscribe, getSnapshot);
  const frontId = useSyncExternalStore(front.subscribe, front.get);
  const windowsRef = useRef<HTMLDivElement>(null);
  useEffect(() => (windowsRef.current === null ? undefined : attachTouchResize(windowsRef.current)), []);
  useEffect(() => onReady?.(), [onReady]);
  // DOM の順は開いた順のまま動かさない. 中の iframe が読み直すため.
  return (
    <DesktopSurface windowsRef={windowsRef}>
      {entries.map((entry) => (
        <DesktopWindow
          key={String(entry.id)}
          store={store}
          entry={entry}
          isFrontmost={entry.id === frontId}
          onPress={front.request}
          onClose={onClose}
          title={titleOf(entry.id)}
          content={contentOf?.(entry.id)}
        />
      ))}
      {children}
    </DesktopSurface>
  );
}

interface DesktopWindowProps<Id> {
  store: WindowStore<Id>;
  entry: WindowEntry<Id>;
  isFrontmost: boolean;
  onPress: (id: Id) => void;
  onClose: ((id: Id) => void) | undefined;
  title: string;
  content: WindowContent | undefined;
}

function DesktopWindow<Id>({ store, entry, isFrontmost, onPress, onClose, title, content }: DesktopWindowProps<Id>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const titleBarRef = useRef<HTMLDivElement>(null);
  const resizeHandlesRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // 描いた後, 画面に出る前に位置を当て, 以後は位置の購読から書く. React には transform を書かせない.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    const apply = () => {
      const bounds = store.get(entry.id);
      if (bounds !== undefined) root.style.transform = `translate(${bounds.x}px, ${bounds.y}px)`;
    };
    apply();
    return store.subscribePosition(entry.id, apply);
  }, [store, entry.id]);

  // 開いた時に1回, 外側と中身の差から枠の分 (枠線とタイトルバー) を測り, ストアに置かせる.
  // タイトルバーの太さは文字の大きさの設定や S2 の倍率で変わるので, 決め打ちにせず実際に描いたものを測る (旧 console の fit と同じ測り方).
  // 位置の購読の後に置くので, 置いた位置はすぐ上の購読から当たる. どちらも画面に出る前に済むので, 置く前の姿は見えない.
  // offset の値は transform の影響を受けない.
  // デスクトップが display: none の間等, まだ描かれていない時は offset の値が全て 0 で, 枠の分を測れない.
  // その時は描かれるのを待って測る.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const content = contentRef.current;
    if (root === null || content === null) return;
    const measure = () => {
      if (root.offsetWidth === 0 && root.offsetHeight === 0) return false;
      store.place(entry.id, {
        width: root.offsetWidth - content.offsetWidth,
        height: root.offsetHeight - content.offsetHeight,
      });
      return true;
    };
    const view = root.ownerDocument.defaultView;
    if (measure() || view === null) return;
    const observer = new view.ResizeObserver(() => {
      if (measure()) observer.disconnect();
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [store, entry.id]);

  // 中身が描画関数の場合, 中身の領域を引数にして呼び出す. 例外を投げた場合は, このウインドウだけの問題としてページに報告し, ウインドウをそのまま残す.
  // ウインドウが閉じるときに後始末が呼び出される. 例外を投げた場合は, 報告して閉じる処理を続行する.
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (el === null || typeof content !== 'function') return;
    const report = (error: unknown) => el.ownerDocument.defaultView?.reportError(error);
    let cleanup: (() => void) | void;
    try {
      cleanup = content(el);
    } catch (error) {
      report(error);
    }
    return () => {
      try {
        cleanup?.();
      } catch (error) {
        report(error);
      }
    };
  }, [content]);

  useEffect(() => {
    const titleBar = titleBarRef.current;
    if (titleBar === null) return;
    return attachWindowDrag(titleBar, store, entry.id);
  }, [store, entry.id]);

  useEffect(() => {
    const handles = resizeHandlesRef.current;
    if (handles === null) return;
    return attachWindowResize(handles, store, entry.id);
  }, [store, entry.id]);

  return (
    <WindowFrame
      title={title}
      isFrontmost={isFrontmost}
      width={entry.width}
      height={entry.height}
      zIndex={entry.zIndex}
      onPress={() => onPress(entry.id)}
      onClose={onClose === undefined ? undefined : () => onClose(entry.id)}
      rootRef={rootRef}
      titleBarRef={titleBarRef}
      resizeHandlesRef={resizeHandlesRef}
      contentRef={contentRef}
    >
      {content !== undefined && typeof content !== 'function' && <ContentBoundary>{content}</ContentBoundary>}
    </WindowFrame>
  );
}

// このウインドウ内で React の中身を描画する際の例外を止める. エラー表示が作られるまでは何も描画せず, エラーは `mount` の `onCaughtError` によって報告される.
class ContentBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
