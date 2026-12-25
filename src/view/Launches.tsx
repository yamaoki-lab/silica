// 起動中のアプリケーションと起動できなかったアプリケーションをウインドウの上に描画する.
import { type RefObject, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { Splash } from '../boot/splash.ts';
import { CASCADE_STEP, computeMovedPosition } from '../agate/geometry.ts';
import { fadeOut } from '../passion/fadeOut.ts';
import { LaunchFailureDialog, LaunchLayer, LaunchWindow, SplashHost } from '../passion/launch.tsx';
import { describeError } from './describeError.ts';
import type { Launch, LaunchStore } from './launchStore.ts';
import { attachPointerDrag } from './pointerDrag.ts';
import { isOnControl } from './windowDrag.ts';

type Point = { x: number; y: number };

export function Launches({ store }: { store: LaunchStore }) {
  const launches = useSyncExternalStore(store.subscribe, store.get);
  return (
    <LaunchLayer>
      {launches.map((launch) => (
        <LaunchDisplay key={launch.key} launch={launch} store={store} />
      ))}
    </LaunchLayer>
  );
}

function LaunchDisplay({ launch, store }: { launch: Launch; store: LaunchStore }) {
  const { key, app, step, splash, fraction, failure, isLeaving } = launch;
  // ユーザが移動した位置, または画面の中央を表す undefined.
  const center = useRef<Point>(undefined);
  const splashRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const reopens = useRef(false);

  useEffect(() => {
    if (!isLeaving) return;
    // フェード中は, 押下がその下のウインドウに届く.
    for (const root of [splashRef.current, dialogRef.current]) if (root !== null) root.inert = true;
    const leave = async () => {
      const parts = [splash === undefined ? fadeOutWindow(splashRef.current) : finishSplash(splash), fadeOutWindow(dialogRef.current)];
      await Promise.allSettled(parts);
      store.remove(key);
      if (reopens.current) failure?.reopen();
    };
    void leave();
    // 一度消え始めると, 他の項目は変化しなくなる.
  }, [isLeaving, splash, failure, store, key]);

  return (
    <>
      {splash === undefined ? (
        <GenericSplash app={app} step={step} center={center} fraction={fraction} hasFailed={failure !== undefined} rootRef={splashRef} />
      ) : (
        <AppSplash splash={splash} step={step} center={center} rootRef={splashRef} />
      )}
      {failure !== undefined && (
        <FailureDialog
          app={app}
          step={step}
          center={center}
          error={failure.error}
          rootRef={dialogRef}
          onClose={() => store.leave(key)}
          onReopen={() => {
            reopens.current = true;
            store.leave(key);
          }}
        />
      )}
    </>
  );
}

// ルートには位置決めのための transform があり, スケールを変えると位置も動いてしまう.
function fadeOutWindow(root: HTMLElement | null): Promise<void> | undefined {
  const frame = root?.firstElementChild;
  return frame ? fadeOut(frame) : undefined;
}

// スプラッシュが自身を削除するまで待つ.
function finishSplash(splash: Splash): Promise<void> {
  return new Promise((resolve, reject) => {
    const host = splash.parentElement;
    if (host === null) return resolve();
    const view = host.ownerDocument.defaultView ?? globalThis;
    const observer = new view.MutationObserver(() => {
      if (splash.parentElement === host) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(host, { childList: true });
    try {
      splash.finish();
    } catch (error) {
      observer.disconnect();
      view.reportError(error);
      reject(error);
    }
  });
}

interface PlacedProps {
  step: number;
  center: RefObject<Point | undefined>;
  rootRef: RefObject<HTMLDivElement | null>;
}

function GenericSplash({ app, fraction, hasFailed, ...placed }: PlacedProps & Pick<Launch, 'app' | 'fraction'> & { hasFailed: boolean }) {
  const titleBarRef = useRef<HTMLDivElement>(null);
  usePlacement(placed);
  useMoving(placed, titleBarRef);
  return <LaunchWindow name={app.name} fraction={fraction} hasFailed={hasFailed} rootRef={placed.rootRef} titleBarRef={titleBarRef} />;
}

function AppSplash({ splash, ...placed }: PlacedProps & { splash: Splash }) {
  const { rootRef } = placed;
  useLayoutEffect(() => rootRef.current?.append(splash), [splash, rootRef]);
  usePlacement(placed);
  return <SplashHost rootRef={rootRef} />;
}

interface FailureDialogProps extends PlacedProps {
  app: Launch['app'];
  error: unknown;
  onClose: () => void;
  onReopen: () => void;
}

function FailureDialog({ app, error, onClose, onReopen, center, ...rest }: FailureDialogProps) {
  // ダイアログを移動しても, その下のスプラッシュは元の位置にとどまる.
  const placed = { ...rest, center: useRef(center.current) };
  const titleBarRef = useRef<HTMLDivElement>(null);
  usePlacement(placed, true);
  useMoving(placed, titleBarRef);
  return (
    <LaunchFailureDialog
      name={app.name}
      details={describeError(app.id, error)}
      onClose={onClose}
      onReopen={onReopen}
      rootRef={rest.rootRef}
      titleBarRef={titleBarRef}
    />
  );
}

// 要素を中央付近に配置し, サイズが変わるたびに配置し直す.
// `once`: 詳細を開いたときにダイアログの上端が動いてはならない.
function usePlacement({ step, center, rootRef }: PlacedProps, once = false) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const layer = root?.parentElement;
    const view = root?.ownerDocument.defaultView;
    if (!root || !layer || !view) return;
    const place = () => {
      // デスクトップが非表示になっているか, スプラッシュが自身を削除した.
      if (root.offsetWidth === 0 || root.offsetHeight === 0) return false;
      const { x, y } = center.current ?? { x: layer.clientWidth / 2 + step * CASCADE_STEP, y: layer.clientHeight / 2 + step * CASCADE_STEP };
      moveTo(root, { x: x - root.offsetWidth / 2, y: Math.max(0, y - root.offsetHeight / 2) });
      return true;
    };
    if (place() && once) return;
    const observer = new view.ResizeObserver(() => {
      if (place() && once) observer.disconnect();
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [step, center, rootRef, once]);
}

function useMoving({ center, rootRef }: PlacedProps, titleBarRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    const layer = root?.parentElement;
    const titleBar = titleBarRef.current;
    if (!root || !layer || titleBar === null) return;
    return attachPointerDrag(titleBar, {
      begin: (event) => {
        if (isOnControl(event.target, titleBar)) return undefined;
        const frame = layer.getBoundingClientRect();
        const box = root.getBoundingClientRect();
        const start = { x: box.x - frame.x, y: box.y - frame.y };
        return (delta) => {
          const container = { width: layer.clientWidth, height: layer.clientHeight };
          const position = computeMovedPosition(start, root.offsetWidth, container, delta.x, delta.y);
          moveTo(root, position);
          center.current = { x: position.x + root.offsetWidth / 2, y: position.y + root.offsetHeight / 2 };
        };
      },
    });
  }, [center, rootRef, titleBarRef]);
}

function moveTo(root: HTMLElement, { x, y }: Point) {
  root.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
