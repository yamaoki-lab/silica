import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { commands } from 'vitest/browser';
import type { MouseStep } from '../../vitest.config.ts';
import { defineAppStart } from './app.ts';
import { mount } from './mount.tsx';

declare module 'vitest/browser' {
  interface BrowserCommands {
    mouse: (steps: MouseStep[]) => Promise<void>;
  }
}

// mount で開いたウインドウに対する実際の押下. テスト間でこれらのウインドウを共有する.
const roots = new Map<string, HTMLElement>();
const onContentPress = vi.fn();
const onIframePress = vi.fn();

function addIframe(target: HTMLElement) {
  const iframe = document.createElement('iframe');
  iframe.srcdoc = '<input style="position: fixed; inset: 0; width: 100%; height: 100%">';
  iframe.style.cssText = 'display: block; width: 100%; height: 100%; border: 0;';
  iframe.addEventListener('load', () => {
    for (const type of ['mousedown', 'click']) iframe.contentDocument!.addEventListener(type, () => onIframePress(type));
  });
  target.append(iframe);
}

beforeAll(async () => {
  const el = document.createElement('div');
  el.style.cssText = 'width: 1280px; height: 720px;';
  document.body.append(el);
  const start = defineAppStart(({ openWindow }) => {
    openWindow({
      title: 'plain',
      content: (target) => {
        const button = document.createElement('button');
        button.style.cssText = 'width: 100%; height: 100%;';
        // イベントを自身にとどめるコンテンツ.
        button.addEventListener('pointerdown', (event) => event.stopPropagation());
        target.classList.add('from-the-application');
        for (const type of ['mousedown', 'click']) button.addEventListener(type, () => onContentPress(type));
        target.append(button);
      },
    });
    openWindow({ title: 'iframe 1', content: addIframe });
    openWindow({ title: 'iframe 2', content: addIframe });
    return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null };
  });
  await mount(el, {
    apps: [{ app: { id: 'yamaoki.test.press', name: 'Test', load: async () => ({ default: start }) }, autostart: true }],
  });
  for (const title of ['plain', 'iframe 1', 'iframe 2']) roots.set(title, await rootOf(title));
});

const rootOf = (title: string) =>
  vi.waitFor(() => {
    const root = [...document.querySelectorAll('span')].find((span) => span.textContent === title)?.parentElement?.parentElement?.parentElement;
    if (!root?.style.transform) throw new Error(`ウインドウ "${title}" はまだ配置されていません`);
    return root;
  });

const topmost = () => [...roots].sort(([, a], [, b]) => Number(b.style.zIndex) - Number(a.style.zIndex))[0]![0];

// コンテンツの左下隅, またはタイトルバーの左端を押す.
// 各ウインドウは前のウインドウより少し右下で開くため, この隅が覆われることはない.
// タイトルバーの左端には閉じるボタンがあるため, タイトルバーはそのすぐ右を押す.
async function press(title: string, part: 'content' | 'title bar') {
  const root = roots.get(title)!;
  const rect = root.getBoundingClientRect();
  const x = part === 'content' ? rect.left + 12 : root.querySelector('button')!.getBoundingClientRect().right + 12;
  const y = part === 'content' ? rect.bottom - 12 : rect.top + 12;
  await commands.mouse([{ type: 'move', x, y }, { type: 'down' }, { type: 'up' }]);
}

beforeEach(() => {
  vi.clearAllMocks();
});

test('背面のウインドウを押すと前面に出て, コンテンツにも届く', async () => {
  expect(topmost()).toBe('iframe 2');
  await press('plain', 'content');
  await expect.poll(topmost).toBe('plain');
  await expect.poll(() => onContentPress.mock.calls).toEqual([['mousedown'], ['click']]);
});

test('背面の iframe への最初の押下は, 別の iframe にフォーカスがある場合も含め, そのウインドウを前面に出すだけにする', async () => {
  for (const title of ['iframe 1', 'iframe 2', 'iframe 1']) {
    vi.clearAllMocks();
    await press(title, 'content');
    await expect.poll(topmost).toBe(title);
    expect(onIframePress).not.toHaveBeenCalled();
    await press(title, 'content');
    await expect.poll(() => onIframePress.mock.calls).toEqual([['mousedown'], ['click']]);
  }
});

test('前面のウインドウだけが前面として描画される', async () => {
  await press('plain', 'title bar');
  await expect.poll(topmost).toBe('plain');
  const look = (title: string) => {
    const root = roots.get(title)!;
    return {
      title: getComputedStyle([...root.querySelectorAll('span')].find((span) => span.textContent === title)!).color,
      opacity: getComputedStyle(root.firstElementChild!).opacity,
      backdrop: getComputedStyle(root, '::before').backdropFilter,
    };
  };
  await expect.poll(() => look('plain')).toMatchObject({ opacity: '1', backdrop: 'none' });
  expect(look('iframe 1')).toMatchObject({ opacity: '0.9', backdrop: 'blur(64px)' });
  expect(look('iframe 1').title).not.toBe(look('plain').title);
});

test('別のウインドウが前面に来ても, アプリケーションがコンテンツに追加したクラスが残る', async () => {
  for (const title of ['plain', 'iframe 1', 'plain']) {
    await press(title, 'content');
    await expect.poll(topmost).toBe(title);
    await expect.poll(() => getComputedStyle(roots.get(title)!.firstElementChild!).opacity).toBe('1');
    expect(roots.get('plain')!.querySelector('.from-the-application')).not.toBeNull();
  }
});
