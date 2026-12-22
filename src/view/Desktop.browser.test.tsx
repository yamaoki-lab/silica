import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WindowStore } from '../agate/store.ts';
import type { WindowContent } from './app.ts';
import { Desktop } from './Desktop.tsx';
import type { FrontWindow } from './frontWindow.ts';

// ウインドウの中身の描画. `mount` は 1 ページにつき 1 回しか呼び出せないため, ここでは `Desktop` を直接描画し, 捕捉された例外を `mount` と同様にページに報告する.
const front: FrontWindow<number> = { get: () => undefined, subscribe: () => () => {}, request: () => {} };
let el: HTMLElement;
let root: Root;
let store: WindowStore<number>;
let contents: Map<number, WindowContent>;
let reportError: MockInstance<typeof window.reportError>;

beforeEach(() => {
  el = document.createElement('div');
  el.style.cssText = 'width: 800px; height: 600px;';
  document.body.append(el);
  store = new WindowStore<number>({ width: 800, height: 600 });
  contents = new Map();
  reportError = vi.spyOn(window, 'reportError').mockImplementation(() => {});
  root = createRoot(el, { onCaughtError: (error) => window.reportError(error) });
  root.render(<Desktop store={store} front={front} titleOf={(id) => `ウインドウ ${id}`} contentOf={(id) => contents.get(id)} />);
});

afterEach(() => {
  root.unmount();
  el.remove();
  vi.restoreAllMocks();
});

// `launch` と同じ順序: まず開いたイベントを通じてウインドウがストアに入り, その後に中身が入る.
function open(id: number, content: WindowContent) {
  store.open(id, 'yamaoki.test');
  contents.set(id, content);
}

const titleOf = (id: number) => [...el.querySelectorAll('span')].find((span) => span.textContent === `ウインドウ ${id}`);

// 中身の領域はタイトルバーの次の要素である.
async function contentAreaOf(id: number): Promise<HTMLElement> {
  return vi.waitFor(() => {
    const area = titleOf(id)?.parentElement?.nextElementSibling;
    if (!(area instanceof HTMLElement)) throw new Error(`ウインドウ ${id} はまだ描画されていない`);
    return area;
  });
}

test('中身の領域を描画関数に渡す', async () => {
  let received: HTMLElement | undefined;
  open(1, (target) => {
    received = target;
    target.append('中身');
  });
  const area = await contentAreaOf(1);
  expect(received).toBe(area);
  expect(area.textContent).toBe('中身');
});

test('中身の領域に React 要素を描画する', async () => {
  open(1, <p>中身</p>);
  const area = await contentAreaOf(1);
  await vi.waitFor(() => expect(area.querySelector('p')?.textContent).toBe('中身'));
});

test('ウインドウが閉じるときに後始末を呼び出す', async () => {
  const cleanup = vi.fn();
  open(1, () => cleanup);
  await contentAreaOf(1);
  expect(cleanup).not.toHaveBeenCalled();
  store.close(1);
  await vi.waitFor(() => expect(cleanup).toHaveBeenCalledOnce());
});

test('描画関数が例外を投げたときにウインドウを残してページに報告する', async () => {
  const error = new Error('描画できない');
  open(1, () => {
    throw error;
  });
  open(2, (target) => target.append('2枚目'));
  await vi.waitFor(() => expect(reportError).toHaveBeenCalledWith(error));
  await contentAreaOf(1);
  expect((await contentAreaOf(2)).textContent).toBe('2枚目');
});

test('React の中身が例外を投げたときにそのウインドウで止めてページに報告する', async () => {
  const error = new Error('描画できない');
  function Broken(): never {
    throw error;
  }
  open(1, <Broken />);
  open(2, <p>2枚目</p>);
  await vi.waitFor(() => expect(reportError).toHaveBeenCalledWith(error));
  expect((await contentAreaOf(1)).childElementCount).toBe(0);
  const second = await contentAreaOf(2);
  await vi.waitFor(() => expect(second.querySelector('p')?.textContent).toBe('2枚目'));
});

test('後始末が例外を投げたときにウインドウを閉じてページに報告する', async () => {
  const error = new Error('後始末できない');
  open(1, () => () => {
    throw error;
  });
  await contentAreaOf(1);
  store.close(1);
  await vi.waitFor(() => expect(reportError).toHaveBeenCalledWith(error));
  await vi.waitFor(() => expect(titleOf(1)).toBeUndefined());
});
