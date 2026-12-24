// 起動中のアプリケーションをウインドウの上に描画する.
import { type RefObject, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { Splash } from '../boot/splash.ts';
import { CASCADE_STEP, computeMovedPosition } from '../agate/geometry.ts';
import { fadeOut } from '../passion/fadeOut.ts';
import { LaunchLayer, LaunchWindow, SplashHost } from '../passion/launch.tsx';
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
  const { key, app, step, splash, isLeaving } = launch;
  // ユーザが移動した位置, または画面の中央を表す undefined.
  const center = useRef<Point>(undefined);
  const splashRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isLeaving) return;
    // フェード中は, 押下がその下のウインドウに届く.
    if (splashRef.current !== null) splashRef.current.inert = true;
    const leave = async () => {
      await Promise.allSettled([splash === undefined ? fadeOutWindow(splashRef.current) : finishSplash(splash)]);
      store.remove(key);
    };
    void leave();
    // 一度消え始めると, 他の項目は変化しなくなる.
  }, [isLeaving, splash, store, key]);

  return splash === undefined ? (
    <GenericSplash app={app} step={step} center={center} rootRef={splashRef} />
  ) : (
    <AppSplash splash={splash} step={step} center={center} rootRef={splashRef} />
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

function GenericSplash({ app, ...placed }: PlacedProps & { app: Launch['app'] }) {
  const titleBarRef = useRef<HTMLDivElement>(null);
  usePlacement(placed);
  useMoving(placed, titleBarRef);
  return <LaunchWindow name={app.name} rootRef={placed.rootRef} titleBarRef={titleBarRef} />;
}

function AppSplash({ splash, ...placed }: PlacedProps & { splash: Splash }) {
  const { rootRef } = placed;
  useLayoutEffect(() => rootRef.current?.append(splash), [splash, rootRef]);
  usePlacement(placed);
  return <SplashHost rootRef={rootRef} />;
}

// 要素を中央付近に配置し, サイズが変わるたびに配置し直す.
function usePlacement({ step, center, rootRef }: PlacedProps) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const layer = root?.parentElement;
    const view = root?.ownerDocument.defaultView;
    if (!root || !layer || !view) return;
    const place = () => {
      // デスクトップが非表示になっているか, スプラッシュが自身を削除した.
      if (root.offsetWidth === 0 || root.offsetHeight === 0) return;
      const { x, y } = center.current ?? { x: layer.clientWidth / 2 + step * CASCADE_STEP, y: layer.clientHeight / 2 + step * CASCADE_STEP };
      moveTo(root, { x: x - root.offsetWidth / 2, y: Math.max(0, y - root.offsetHeight / 2) });
    };
    place();
    const observer = new view.ResizeObserver(place);
    observer.observe(root);
    return () => observer.disconnect();
  }, [step, center, rootRef]);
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
