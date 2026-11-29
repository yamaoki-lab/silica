import { Button, Provider } from '@react-spectrum/s2';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, test, vi } from 'vitest';
import { commands } from 'vitest/browser';
import type { BlockedRequest } from '../../vitest.config.ts';

declare module 'vitest/browser' {
  interface BrowserCommands {
    takeBlockedRequests: () => Promise<BlockedRequest[]>;
  }
}

const isTypekit = (url: string) => new URL(url).hostname === 'use.typekit.net';

test('日本語ページは Typekit にリクエストを送信せず, 英語ページは Typekit フォントをプリロードする', async () => {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    // ブラウザコンテキストで言語が ja-JP に設定されているため, `locale` プロパティを指定しない Provider は日本語を使用する.
    await act(async () => root.render(<Provider><Button>Silica の設定</Button></Provider>));
    expect(new Intl.Locale(container.firstElementChild?.getAttribute('lang') ?? 'und').language).toBe('ja');

    // このレンダリングで使用されるフォントの読み込みを開始させるため, レイアウトを強制する.
    container.getBoundingClientRect();
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    expect.soft((await commands.takeBlockedRequests()).filter(({ url }) => isTypekit(url))).toEqual([]);

    await act(async () => root.render(<Provider locale="en-US"><Button>Settings</Button></Provider>));
    const preload = [...document.querySelectorAll<HTMLLinkElement>('link[rel="preload"][as="font"]')].find((link) => isTypekit(link.href));
    if (preload === undefined) throw new Error('英語の Provider が Typekit フォントをプリロードしなかった');
    await expect.poll(async () => (await commands.takeBlockedRequests()).map(({ url }) => url)).toContain(preload.href);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
