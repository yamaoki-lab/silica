import { createElement, useEffect, useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { defineAppStart } from './app.ts';
import type { DesktopProps } from './Desktop.tsx';
import { mount } from './mount.tsx';

// デスクトップ自体のエラーを試すときだけ, レンダリングを差し替える.
const desktop = vi.hoisted((): { render?: (props: Pick<DesktopProps<unknown>, 'onReady'>) => null } => ({}));
vi.mock(import('./Desktop.tsx'), async (importOriginal) => {
  const { Desktop } = await importOriginal();
  return {
    Desktop: <Id>(props: DesktopProps<Id>) => {
      if (desktop.render === undefined) return createElement(Desktop<Id>, props);
      return createElement(desktop.render, { onReady: props.onReady });
    },
  };
});
// ここにあるすべてのテストが `mount` を呼び出すため, 1 ページにつき `mount` は 1 回までという制限を解除する.
vi.mock(import('./launch.ts'), async (importOriginal) => ({ ...(await importOriginal()), claimPage: () => {} }));

afterEach(() => {
  delete desktop.render;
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

test('起動画面が mount の失敗理由を表示し, デスクトップが描画されると消える', async () => {
  document.body.innerHTML = '<div id="silica-boot"><div role="alert" hidden><pre></pre></div></div><div></div>';
  const [screen, el] = document.body.children as unknown as [HTMLElement, HTMLElement];
  desktop.render = () => {
    throw new Error('outer', { cause: error });
  };
  await expect(mount(el, { apps: [] })).rejects.toThrow('outer');
  expect(screen.querySelector('[role=alert]')?.hasAttribute('hidden')).toBe(false);
  expect(screen.querySelector('pre')?.textContent).toBe('Error: outer\nError: render error\n');

  delete desktop.render;
  await mount(document.body.appendChild(document.createElement('div')), { apps: [] });
  expect(screen.isConnected).toBe(false);
});

test('mount が失敗した理由とデスクトップが描画されたタイミングがスプラッシュ画面に伝えられ, 起動画面が消える', async () => {
  document.body.innerHTML = '<div id="silica-boot"></div><silica-splash></silica-splash><div></div>';
  const [screen, splash, el] = document.body.children as unknown as [HTMLElement, HTMLElement, HTMLElement];
  const methods = { progress: vi.fn(), fail: vi.fn(), finish: vi.fn() };
  Object.assign(splash, methods);
  desktop.render = () => {
    throw error;
  };
  await expect(mount(el, { apps: [] })).rejects.toBe(error);
  expect(methods.fail.mock.calls).toEqual([[[error]]]);
  expect(methods.finish).not.toHaveBeenCalled();

  delete desktop.render;
  await mount(document.body.appendChild(document.createElement('div')), { apps: [] });
  expect(methods.finish).toHaveBeenCalledOnce();
  expect(screen.isConnected).toBe(false);
  // スプラッシュ画面は任意のタイミングで自身を削除する.
  expect(splash.isConnected).toBe(true);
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

test('ウインドウの React の中身で捕捉されたエラーはページに報告される', async () => {
  const reportError = vi.spyOn(window, 'reportError').mockImplementation(() => {});
  function BrokenContent(): never {
    throw error;
  }
  const el = document.body.appendChild(document.createElement('div'));
  await mount(el, {
    apps: [
      {
        autostart: true,
        app: {
          id: 'yamaoki.test.broken',
          name: 'broken',
          load: async () => ({
            default: defineAppStart(({ openWindow }) => {
              openWindow({ title: 'broken', content: createElement(BrokenContent) });
              openWindow({ title: 'healthy', content: createElement('p', null, 'healthy content') });
              return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null };
            }),
          }),
        },
      },
    ],
  });
  await expect.poll(() => reportError.mock.calls).toEqual([[error]]);
  await expect.poll(() => el.querySelector('p')?.textContent).toBe('healthy content');
});
