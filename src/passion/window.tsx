// デスクトップとウインドウの見た目. S2 を読むのは passion だけにし, view は S2 を直接使わない.
// 見た目を S2 から差し替える時に, passion の中だけを替えれば済むようにするため. props にも S2 の型を出さない.
import { ActionButton, Provider } from '@react-spectrum/s2';
import Close from '@react-spectrum/s2/icons/Close';
import { css, style } from '@react-spectrum/s2/style' with { type: 'macro' };
import type { ReactNode, Ref } from 'react';
import { ResizeHandles } from './resizeHandles.tsx';
import { usePassionStrings } from './strings.ts';

// ウインドウの z-index の値は互いにのみ比較され, デスクトップ周囲のページとは比較されない.
const desktop = style({
  position: 'relative',
  isolation: 'isolate',
  width: 'full',
  height: 'full',
  overflow: 'hidden',
});

// Provider が ref を受け取らないため, この要素はウインドウの親要素をビューに渡すためだけに存在する.
const windowGroup = style({ display: 'contents' });

export function DesktopSurface({ windowsRef, children }: { windowsRef?: Ref<HTMLDivElement>; children?: ReactNode }) {
  return (
    <Provider background="base" styles={desktop}>
      <div ref={windowsRef} className={windowGroup}>
        {children}
      </div>
    </Provider>
  );
}

// 値と構成は旧 console の WindowFrame に揃える.
// 位置と大きさを持つ要素と枠を分けるのは, リサイズのつまみを枠の外にはみ出して置くため.
const windowRoot = style({
  position: 'absolute',
  pointerEvents: 'auto',
  top: 0,
  left: 0,
  borderRadius: 'lg',
});

// 背面のウインドウを透けて見えるものをぼかす.
// フレーム自身に描くと背景に覆われてしまうため, フレームの下に描く.
// 透けて見える量が少なくぼかしに色の段差が見えてしまうため, 細かい灰色のノイズで崩す.
// ノイズは粒子を見えにくくするため半分の大きさで描き, 強さは必要な分だけにする.
const blurredBackdrop = css(`&::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  backdrop-filter: blur(64px);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='128' height='128'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 .2'/%3E%3C/filter%3E%3Crect width='128' height='128' filter='url(%23n)'/%3E%3C/svg%3E");
  background-size: 64px;
}`);

// border-box は console との違い. 枠線を外側の要素の大きさの内に収め, 見えるウインドウの大きさをストアの大きさと一致させる.
// 前面のウインドウが際立つように, 背面のウインドウは下にあるものを少し透かす.
const frame = style({
  position: 'relative',
  opacity: {
    default: 0.9,
    isFrontmost: 1,
  },
  display: 'flex',
  flexDirection: 'column',
  boxSizing: 'border-box',
  width: 'full',
  height: 'full',
  backgroundColor: 'layer-1',
  borderRadius: 'lg',
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'gray-300',
  boxShadow: 'elevated',
  overflow: 'hidden',
});

// 左右の列は閉じるボタンと他のボタンの場所. 両端を同じ 1fr にして, タイトルをウインドウの中央に置く.
// タイトルの文字は, OS のウインドウと同じく選べないようにする.
// 中身では指で普通にスクロールできるよう, touch-action はタイトルバーだけに付ける.
// 旧コンソールよりパディングを小さくし, 代わりにボタンを大きくしている (サイズ S).
// ボタンはタイトルのテキストより背が高いため, ボタンがタイトルバーの高さを決め, その周囲の余白は上下左右で同じになる.
const titleBar = style({
  display: 'grid',
  gridTemplateColumns: '1fr minmax(0, auto) 1fr',
  alignItems: 'center',
  gap: 8,
  padding: 2,
  backgroundColor: 'layer-2',
  userSelect: 'none',
  touchAction: 'none',
  cursor: 'default',
});

// 旧コンソールと同様に, 最前面でないウインドウのボタンは薄く表示する.
const closeButtonArea = style({
  gridColumnStart: 1,
  justifySelf: 'start',
  opacity: {
    default: 0.5,
    isFrontmost: 1,
  },
});

// 前面でないウインドウは文字を薄くする.
const titleText = style({
  gridColumnStart: 2,
  font: 'ui',
  textAlign: 'center',
  truncate: true,
  minWidth: 0,
  color: {
    default: 'neutral-subdued',
    isFrontmost: 'neutral',
  },
});

const contentArea = style({
  flexGrow: 1,
  position: 'relative',
  overflow: 'auto',
});

// iframe 内の押下はページにイベントを送らないため, ウインドウが背面のままになってしまう.
// そのため, 背面のウインドウの iframe はポインタを受け取らず, 最初の押下はウインドウを前面に出すだけにする.
// その他のコンテンツはすべての押下を受け取る. この指定は shadow root 内の iframe には効かない.
// ルートに設定する: 変更時に React がクラス全体を書き換えるためであり, アプリケーションがコンテンツに独自のクラスを追加することがある.
const contentBehind = css('& iframe { pointer-events: none; }');

export interface WindowFrameProps {
  title: string;
  isFrontmost: boolean;
  // ウインドウ全体 (枠とタイトルバーを含む) の大きさ.
  // これがないと, ウインドウはコンテンツと同じ大きさになる.
  width?: number;
  height?: number;
  zIndex: number;
  // コンテンツに届く前に, ウインドウ内のどこが押されても呼ばれる.
  onPress?: () => void;
  // 閉じるボタンが押されたときに呼ばれる. これがない場合, ウインドウには閉じるボタンがない.
  onClose?: () => void;
  // 押せない閉じるボタンを表示する.
  isCloseDisabled?: boolean;
  // 位置は view が transform で当てるので, 一番外の要素を渡す.
  rootRef?: Ref<HTMLDivElement>;
  // ドラッグを受ける要素.
  titleBarRef?: Ref<HTMLDivElement>;
  // リサイズハンドルの親要素. これがない場合, ウインドウにハンドルはない.
  resizeHandlesRef?: Ref<HTMLDivElement>;
  // 中身の要素. view が外側との差を測り, 枠の分を出す.
  contentRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
}

export function WindowFrame({
  title,
  isFrontmost,
  width,
  height,
  zIndex,
  onPress,
  onClose,
  isCloseDisabled = false,
  rootRef,
  titleBarRef,
  resizeHandlesRef,
  contentRef,
  children,
}: WindowFrameProps) {
  const strings = usePassionStrings();
  return (
    <div ref={rootRef} className={isFrontmost ? windowRoot : `${windowRoot} ${blurredBackdrop} ${contentBehind}`} style={{ width, height, zIndex }} onPointerDownCapture={onPress}>
      <div className={frame({ isFrontmost })}>
        <div ref={titleBarRef} className={titleBar}>
          {(onClose !== undefined || isCloseDisabled) && (
            <div className={closeButtonArea({ isFrontmost })}>
              <ActionButton size="S" isQuiet aria-label={strings.format('close')} isDisabled={isCloseDisabled} onPress={onClose}>
                <Close />
              </ActionButton>
            </div>
          )}
          <span className={titleText({ isFrontmost })}>{title}</span>
        </div>
        <div ref={contentRef} className={contentArea}>
          {children}
        </div>
      </div>
      {resizeHandlesRef !== undefined && <ResizeHandles ref={resizeHandlesRef} />}
    </div>
  );
}
