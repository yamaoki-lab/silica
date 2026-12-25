// アプリケーションの起動中, および起動できなかったときにユーザに表示するもの.
import {
  Button,
  ButtonGroup,
  Disclosure,
  DisclosurePanel,
  DisclosureTitle,
  IconContext,
  IllustrationContext,
  Meter,
  ProgressBar,
} from '@react-spectrum/s2';
import AlertTriangle from '@react-spectrum/s2/icons/AlertTriangle';
import Apps from '@react-spectrum/s2/illustrations/linear/Apps';
import { style } from '@react-spectrum/s2/style' with { type: 'macro' };
import { type ReactNode, type Ref, useId } from 'react';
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

export interface LaunchingProps extends LaunchWindowProps {
  // 0 から 1 まで, または不明な間は undefined.
  fraction: number | undefined;
  hasFailed: boolean;
}

// 汎用表示. アプリケーションは代わりに独自のスプラッシュを表示できる.
export function LaunchWindow({ name, fraction, hasFailed, rootRef, titleBarRef }: LaunchingProps) {
  const strings = usePassionStrings();
  const title = useLocalizedName(name);
  return (
    <WindowFrame title={title} isFrontmost={!hasFailed} zIndex={0} isCloseDisabled rootRef={rootRef} titleBarRef={titleBarRef}>
      <div className={launching} role="status">
        <IllustrationContext value={{ size: 'S' }}>
          <Apps />
        </IllustrationContext>
        {hasFailed ? (
          <Meter aria-label={title} variant="negative" value={100} />
        ) : (
          <ProgressBar aria-label={strings.format('launching', { name: title })} isIndeterminate={fraction === undefined} value={(fraction ?? 0) * 100} />
        )}
      </div>
    </WindowFrame>
  );
}

// 幅は小さい S2 ダイアログのものに合わせている.
const dialog = style({
  display: 'grid',
  gridTemplateColumns: ['auto', 'minmax(0, 1fr)'],
  alignItems: 'center',
  gap: 16,
  padding: 16,
  boxSizing: 'border-box',
  width: 400,
  maxWidth: 'calc(100vw - 16px)',
});
// iconStyle のどのサイズよりも大きい.
const alertIcon = style({ size: 32, '--iconPrimary': { type: 'fill', value: 'negative' } });
const message = style({ display: 'flex', flexDirection: 'column', gap: 4 });
const heading = style({ font: 'title', marginY: 0, paddingTop: 4 });
// S2 が付ける最小幅では, スマートフォン上でアイコンの横に収まらない.
const disclosure = style({ minWidth: 0 });
const detailsText = style({ font: 'code-sm', color: 'neutral-subdued', margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text' });
const buttons = style({ gridColumnStart: 1, gridColumnEnd: -1, justifySelf: 'end' });

export interface LaunchFailureDialogProps extends LaunchWindowProps {
  details: string;
  onClose: () => void;
  onReopen: () => void;
}

export function LaunchFailureDialog({ name, details, onClose, onReopen, rootRef, titleBarRef }: LaunchFailureDialogProps) {
  const strings = usePassionStrings();
  const title = useLocalizedName(name);
  const headingId = useId();
  return (
    <WindowFrame title={title} isFrontmost zIndex={0} onClose={onClose} rootRef={rootRef} titleBarRef={titleBarRef}>
      <div className={dialog} role="alertdialog" aria-labelledby={headingId}>
        <IconContext value={{ styles: alertIcon }}>
          <AlertTriangle />
        </IconContext>
        <div className={message}>
          <h2 id={headingId} className={heading}>
            {strings.format('launchFailed', { name: title })}
          </h2>
          <Disclosure isQuiet size="S" styles={disclosure}>
            <DisclosureTitle>{strings.format('details')}</DisclosureTitle>
            <DisclosurePanel>
              <pre className={detailsText}>{details}</pre>
            </DisclosurePanel>
          </Disclosure>
        </div>
        <div className={buttons}>
          <ButtonGroup>
            <Button variant="secondary" fillStyle="outline" onPress={onClose}>
              {strings.format('close')}
            </Button>
            <Button variant="accent" autoFocus onPress={onReopen}>
              {strings.format('reopen')}
            </Button>
          </ButtonGroup>
        </div>
      </div>
    </WindowFrame>
  );
}
