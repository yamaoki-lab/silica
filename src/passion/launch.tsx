// アプリケーションの起動中にユーザに表示するもの.
import { IllustrationContext, ProgressBar } from '@react-spectrum/s2';
import Apps from '@react-spectrum/s2/illustrations/linear/Apps';
import { style } from '@react-spectrum/s2/style' with { type: 'macro' };
import type { ReactNode, Ref } from 'react';
import type { LocalizedName } from './localizedName.ts';
import { useLocalizedName, usePassionStrings } from './strings.ts';
import { WindowFrame } from './window.tsx';

// すべてのウインドウの上: ウインドウの z-index は 1 から順に増える.
const layer = style({
  position: 'absolute',
  inset: 0,
  zIndex: 2147483647,
  pointerEvents: 'none',
});

export function LaunchLayer({ children }: { children?: ReactNode }) {
  return <div className={layer}>{children}</div>;
}

// アプリケーションのスプラッシュを配置する場所.
const splashHost = style({ position: 'absolute', top: 0, left: 0, pointerEvents: 'auto' });

export function SplashHost({ rootRef }: { rootRef: Ref<HTMLDivElement> }) {
  return <div ref={rootRef} className={splashHost} />;
}

export interface LaunchWindowProps {
  name: LocalizedName;
  rootRef: Ref<HTMLDivElement>;
  titleBarRef: Ref<HTMLDivElement>;
}

// 間隔は起動画面のもの, パディングは狭い画面での S2 ダイアログのものに合わせている.
const launching = style({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: 24 });

// 汎用表示. アプリケーションは代わりに独自のスプラッシュを表示できる.
export function LaunchWindow({ name, rootRef, titleBarRef }: LaunchWindowProps) {
  const strings = usePassionStrings();
  const title = useLocalizedName(name);
  return (
    <WindowFrame title={title} isFrontmost zIndex={0} isCloseDisabled rootRef={rootRef} titleBarRef={titleBarRef}>
      <div className={launching} role="status">
        <IllustrationContext value={{ size: 'S' }}>
          <Apps />
        </IllustrationContext>
        <ProgressBar aria-label={strings.format('launching', { name: title })} isIndeterminate />
      </div>
    </WindowFrame>
  );
}
