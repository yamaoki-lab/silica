import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createServer } from 'vite';
import { beforeAll, describe, expect, test } from 'vitest';
import { buildBootPage } from '../testdata/bootPageServer.ts';
import silica from './index.ts';

describe('silicaBootLoader', () => {
  let files: Awaited<ReturnType<typeof buildBootPage>>;
  let html: string;
  beforeAll(async () => {
    files = await buildBootPage();
    html = String(files.get('index.html'));
  });

  test('読み込むファイルのタグをページから取り除く', () => {
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/rel="(stylesheet|modulepreload)"/);
  });

  test('他のビルド済みファイルを指すタグは残す', () => {
    expect(html).toMatch(/<link rel="icon" href="\.\/assets\/icon-[^"]+\.svg"/);
    expect(html).toMatch(/<link rel="preload" as="image" href="\.\/assets\/logo-[^"]+\.svg"/);
  });

  test('セッションの wasm を含め, 各ファイルを非圧縮のサイズとともに列挙する', () => {
    const listed = [...html.matchAll(/url:`\.\/([^`]+)`,size:(\d+)/g)].map(([, name = '', size]) => [name, Number(size)] as const);
    expect(listed.map(([name]) => name.split('.').at(-1))).toEqual(['css', 'js', 'js', 'wasm']);
    // Vite は index.html を書き込んだ後にモジュールを少し編集する.
    for (const [name, size] of listed) expect(Math.abs(size - Buffer.byteLength(files.get(name) ?? '')), name).toBeLessThan(256);
  });

  test('小さくてもアイコンを独立したファイルとしてビルドする', () => {
    expect(html).toMatch(/<img src="\.\/assets\/logo-[^"]+\.svg"/);
  });

  test('スプラッシュ画面がある場合にのみ, ページのファイルより前にそれを読み込む', async () => {
    const page = String((await buildBootPage({ splash: './splash.ts' })).get('index.html'));
    expect(page).toMatch(/\[`\.\/assets\/splash-[^`]+\.js`\]/);
    expect(page).not.toMatch(/url:`[^`]*splash-/);
    expect(html).not.toContain('customElements');
  });

  test('スプラッシュ画面がページと共有するモジュールを一覧にする', async () => {
    const page = String((await buildBootPage({ splash: './sharing.ts' })).get('index.html'));
    expect(page).toMatch(/\[`\.\/assets\/splash-[^`]+\.js`,`\.\/assets\/shared-[^`]+\.js`\]/);
  });

  test.each([true, false])('スタイルがページ全体に適用されてしまうスプラッシュ画面を拒否する (cssCodeSplit: %s)', async (cssCodeSplit) => {
    await expect(buildBootPage({ splash: './styled.ts', cssCodeSplit })).rejects.toThrow('?inline');
  });

  test.each(['./splash.ts', '../../boot/splash.ts'])('開発サーバがページ内の URL にスプラッシュ画面を置いている: %s', async (splash) => {
    const server = await createServer({
      root: fileURLToPath(new URL('../testdata/bootPage', import.meta.url)),
      base: '/app/',
      configFile: false,
      logLevel: 'error',
      optimizeDeps: { noDiscovery: true },
      server: { host: '127.0.0.1', port: 0, watch: null, ws: false },
      plugins: [silica({ splash })],
    });
    try {
      await server.listen();
      const origin = server.resolvedUrls?.local[0];
      const page = await (await fetch(new URL('/app/', origin))).text();
      const [, url = ''] = /\[`([^`]+splash\.ts)`\]/.exec(page) ?? [];
      // 知らないパスに対して, サーバは index.html を送る.
      const { headers } = await fetch(new URL(url, origin));
      expect(headers.get('Content-Type')).toBe('text/javascript');
    } finally {
      await server.close();
    }
  });

  test('ファイルが届く前に起動画面を表示するため, index.html を小さく保つ', () => {
    // これだけの量を受信すればブラウザはバーを描画できる.
    expect(gzipSync(html.slice(0, html.indexOf('<div role="alert"'))).length).toBeLessThan(1024);
    expect(gzipSync(html).length).toBeLessThan(2624);
  });
});
