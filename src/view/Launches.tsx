// 起動中のアプリケーションをウインドウの上に描画する.
import { type RefObject, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { CASCADE_STEP, computeMovedPosition } from '../agate/geometry.ts';
import { fadeOut } from '../passion/fadeOut.ts';
import { LaunchLayer, LaunchWindow } from '../passion/launch.tsx';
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
  const { key, app, step, isLeaving } = launch;
  // ユーザが移動した位置, または画面の中央を表す undefined.
  const center = useRef<Point>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  const titleBarRef = useRef<HTMLDivElement>(null);
  usePlacement({ step, center, rootRef });
  useMoving({ center, rootRef }, titleBarRef);

  useEffect(() => {
    if (!isLeaving) return;
    // フェード中は, 押下がその下のウインドウに届く.
    if (rootRef.current !== null) rootRef.current.inert = true;
    const leave = async () => {
      await Promise.allSettled([fadeOutWindow(rootRef.current)]);
      store.remove(key);
    };
    void leave();
    // 一度消え始めると, 他の項目は変化しなくなる.
  }, [isLeaving, store, key]);

  return <LaunchWindow name={app.name} rootRef={rootRef} titleBarRef={titleBarRef} />;
}

// ルートには位置決めのための transform があり, スケールを変えると位置も動いてしまう.
function fadeOutWindow(root: HTMLElement | null): Promise<void> | undefined {
  const frame = root?.firstElementChild;
  return frame ? fadeOut(frame) : undefined;
}

interface PlacedProps {
  step: number;
  center: RefObject<Point | undefined>;
  rootRef: RefObject<HTMLDivElement | null>;
}

// 要素を中央付近に配置し, サイズが変わるたびに配置し直す.
function usePlacement({ step, center, rootRef }: PlacedProps) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const layer = root?.parentElement;
    const view = root?.ownerDocument.defaultView;
    if (!root || !layer || !view) return;
    const place = () => {
      // デスクトップが非表示になっている.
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

function useMoving({ center, rootRef }: Omit<PlacedProps, 'step'>, titleBarRef: RefObject<HTMLDivElement | null>) {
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
