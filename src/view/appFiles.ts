// どれくらい読み込まれたかを表示するために, アプリケーションのインポート前にファイルを読み込む (#13).
import type { AppFile } from './app.ts';

// index.html のスクリプトで, ブラウザが読み込んだファイルを保持すると判定している (src/boot/loader.ts).
export function keepsFiles({ performance }: { performance: Performance }): boolean {
  return performance.getEntriesByName('silica-keeps-files', 'mark').length > 0;
}

export class AppFiles {
  readonly #page: Document;
  readonly #keepsFiles: boolean;
  readonly #loaded = new Set<string>();

  // `keepsFiles` がないと, バイト数を数えるためにファイルを読むと 2 回ダウンロードしてしまうため, どれくらい読み込まれたかは不明のままにする.
  constructor(page: Document, keepsFiles: boolean) {
    this.#page = page;
    this.#keepsFiles = keepsFiles;
  }

  // ファイルを読み込めなければ reject する.
  // すべてそろうまで何もインポートしない: HTTP エラーでインポートに失敗すると WebKit はモジュールを再要求しないため, アプリケーションを開き直せなくなる.
  async load(files: readonly AppFile[], onProgress: (fraction: number | undefined) => void): Promise<void> {
    const missing = files.filter(({ url }) => !this.#loaded.has(url));
    if (missing.length === 0) return;
    if (this.#keepsFiles) {
      try {
        await readAll(missing, onProgress);
      } catch {
        // 起動にバイト数は不要である. ファイルを読み込めなければ, 下の実際の読み込みも失敗する.
        onProgress(undefined);
      }
    }
    await Promise.all(missing.map(({ url }) => this.#link(url)));
    for (const { url } of missing) this.#loaded.add(url);
  }

  #link(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const link = this.#page.createElement('link');
      // Vite はすでにページ上にあるスタイルシートを使う. "preload" ではだめである: Chrome は失敗したものを再利用してしまう.
      link.rel = /\.css(?:$|\?)/.test(url) ? 'stylesheet' : 'modulepreload';
      link.crossOrigin = '';
      link.href = url;
      link.onload = () => resolve();
      link.onerror = () => {
        link.remove();
        // Safari の `import` のエラーにはファイル名が含まれない.
        reject(new Error(`${url} を読み込めませんでした`));
      };
      this.#page.head.append(link);
    });
  }
}

// ページ自身のファイルと同じく 1 つずつ読み込む: 同時だと, 最初はバーがほとんど動かず, その後一気に末尾まで進んでしまう.
async function readAll(files: readonly AppFile[], onProgress: (fraction: number) => void): Promise<void> {
  const total = files.reduce((sum, { size }) => sum + size, 0);
  let loaded = 0;
  for (const { url } of files) {
    const response = await fetch(url);
    if (!response.ok || response.body === null) throw new Error(`${url}: ${response.status}`);
    const reader = response.body.getReader();
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      loaded += chunk.value.length;
      onProgress(Math.min(loaded / total, 1));
    }
  }
  // サイズが書き込まれた後に Vite がファイルを編集するため, 少しずれる.
  onProgress(1);
}
