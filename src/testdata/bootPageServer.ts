// silica/vite で bootPage をビルドし, 各ファイルが送られた回数を数えながらブラウザテストに配信する.
// 各訪問で HTTP キャッシュを共有しないよう, /boot-page/<cache>_<missing>_<splash>_<visit>/ ごとに独自のファイルのコピーを持つ.
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import type {} from '@vitest/browser-playwright';
import type { BrowserCommand } from 'vitest/node';
import silica from '../vite/index.ts';

export interface BootPageOptions {
  // `vary` は `immutable` と同様にファイルを保持しつつ, `Vary: Origin` も送信する.
  readonly cache: 'immutable' | 'vary' | 'no-store';
  // サーバが持っていないファイル: スタイルシート, エントリ, またはスプラッシュ画面.
  readonly missing?: 'css' | 'js' | 'splash';
  // スプラッシュ画面を持つページを開く.
  readonly splash?: boolean;
}

const missingFile = { css: /\.css$/, js: /\/index-[^/]+\.js$/, splash: /\/splash-[^/]+\.js$/ };

const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', svg: 'image/svg+xml' };

// index.html 内のタグとは異なり, ファイルの最終的な名前をすでに持つタグを追加する.
const preloadLogo: Plugin = {
  name: 'preload-logo',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle = {} }) {
      const logo = Object.keys(bundle).find((name) => name.includes('logo'));
      return [{ tag: 'link', attrs: { rel: 'preload', as: 'image', href: `./${logo}` } }];
    },
  },
};

export async function buildBootPage(splash?: string): Promise<Map<string, string | Uint8Array>> {
  const result = await build({
    root: fileURLToPath(new URL('./bootPage', import.meta.url)),
    configFile: false,
    // /boot-page/ 以下のすべてのパスで動作するよう, 相対 URL にする.
    base: './',
    logLevel: 'warn',
    build: {
      write: false,
      assetsInlineLimit: 0,
      rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'shared', test: /shared\.ts$/ }] } } },
    },
    plugins: [preloadLogo, silica({ boot: { icon: { src: './logo.svg', area: true }, name: 'Boot page' }, splash })],
  });
  if (!('output' in result)) throw new Error('bootPage のビルドが 1 つの出力を返しませんでした');
  return new Map(result.output.map((file) => [file.fileName, file.type === 'chunk' ? file.code : file.source]));
}

export function bootPageServer(): Plugin {
  const sent = new Map<string, Record<string, number>>();
  const pages = new Map<string | undefined, ReturnType<typeof buildBootPage>>();
  return {
    name: 'boot-page-server',
    configureServer(server) {
      server.middlewares.use('/boot-page', async (request, response, next) => {
        const [, visit = '', path = ''] = /^\/([^/]+)\/([^?]*)/.exec(request.url ?? '') ?? [];
        const counts = sent.get(visit) ?? {};
        sent.set(visit, counts);
        if (path === 'sent') return void response.end(JSON.stringify(counts));
        try {
          const [cache, missing = '', splash] = visit.split('_');
          const files = pages.get(splash) ?? buildBootPage(splash === 'true' ? './splash.ts' : undefined);
          pages.set(splash, files);
          const name = path === '' ? 'index.html' : path;
          const body = (await files).get(name);
          const isMissing = missing in missingFile && missingFile[missing as keyof typeof missingFile].test(name);
          if (body === undefined || isMissing) return void response.writeHead(404).end();
          counts[name] = (counts[name] ?? 0) + 1;
          const immutable = cache !== 'no-store' && name !== 'index.html';
          // Vite は `Vary: Origin` を付ける. Chrome はモジュールには `Origin` を送るが `fetch` には送らないため, ファイルを再ダウンロードしてしまう.
          if (cache !== 'vary') response.removeHeader('Vary');
          else response.setHeader('Vary', 'Origin');
          response.writeHead(200, {
            'Content-Type': types[name.split('.').at(-1) ?? ''] ?? 'application/octet-stream',
            'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-store',
          });
          response.end(body);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

export type BootPageVisit = {
  // main.ts が <html> に書き込んだ内容. ページが起動しなかった場合は空.
  page: Record<string, string>;
  // CSS ピクセル単位でのアイコンのサイズ.
  icon: { width: number; height: number };
  // ページが起動しなかった場合に, ユーザに表示されるエラーとバーのアニメーション.
  failure?: string;
  animation?: string;
  // 各ファイルが送られた回数.
  sent: Record<string, number>;
};

// 新しいウインドウでページを開く. `limitNetwork` がリクエストを横取りするため, テスト用のウインドウは HTTP キャッシュを使用しない.
export const visitBootPage: BrowserCommand<[options: BootPageOptions]> = async ({ context, page }, { cache, missing, splash }): Promise<BootPageVisit> => {
  const browser = context.browser();
  if (browser === null) throw new Error('ウインドウを開くブラウザがありません');
  const visitor = await browser.newContext();
  try {
    const url = new URL(`/boot-page/${cache}_${missing}_${splash}_${randomUUID()}/`, page.url()).href;
    const visit = await visitor.newPage();
    await visit.goto(url);
    await visit.waitForSelector('html[data-parts], [data-failed]', { state: 'attached', timeout: 10_000 });
    let failure: string | undefined;
    let animation: string | undefined;
    if (missing !== undefined) {
      await visit.getByRole('button', { name: 'エラーの内容を表示' }).click();
      failure = await visit.getByRole('dialog').locator('pre').innerText();
      animation = await visit.evaluate<string>('getComputedStyle(document.querySelector("#silica-boot i")).animationName');
    }
    return {
      failure,
      animation,
      icon: await visit.evaluate('(async () => { const icon = document.querySelector("#silica-boot img"); await icon.decode(); return { width: icon.width, height: icon.height }; })()'),
      page: await visit.evaluate<Record<string, string>>('({ ...document.documentElement.dataset })'),
      sent: await (await visitor.request.get(`${url}sent`)).json(),
    };
  } finally {
    await visitor.close();
  }
};
