import { useEffect, useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import type { DesktopProps } from './Desktop.tsx';
import { mount } from './mount.tsx';

// 各テストはデスクトップがレンダリングする内容を差し替える.
const desktop = vi.hoisted(() => ({ render: (_props: DesktopProps<unknown>): null => null }));
vi.mock('./Desktop.tsx', () => ({ Desktop: (props: DesktopProps<unknown>) => desktop.render(props) }));
// ここにあるすべてのテストが `mount` を呼び出すため, 1 ページにつき `mount` は 1 回までという制限を解除する.
vi.mock(import('./launch.ts'), async (importOriginal) => ({ ...(await importOriginal()), claimPage: () => {} }));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const error = new Error('render error');

test('初回のレンダリングでエラーが投げられると mount が拒否する', async () => {
  desktop.render = () => {
    throw error;
  };
  await expect(mount(document.body.appendChild(document.createElement('div')), { apps: [] })).rejects.toBe(error);
});

test('デスクトップの準備完了後のエラーはページに報告される', async () => {
  const reportError = vi.spyOn(window, 'reportError').mockImplementation(() => {});
  let fail = () => {};
  desktop.render = function FailingDesktop({ onReady }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => onReady?.(), [onReady]);
    fail = () => setFailed(true);
    if (failed) throw error;
    return null;
  };
  await mount(document.body.appendChild(document.createElement('div')), { apps: [] });
  expect(reportError).not.toHaveBeenCalled();
  fail();
  await expect.poll(() => reportError.mock.calls).toEqual([[error]]);
});
