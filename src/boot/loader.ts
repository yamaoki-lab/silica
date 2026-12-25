/// <reference lib="dom" />
// 起動画面の表示中にページのファイルを読み込み, 届いたバイト数に応じてプログレスバーを進める (#13).
// silica/vite は `loadPage` のソースを index.html に書き込むため, この関数は自身の外側のものを使ってはならない.

import type { BootScreen } from './screen.ts';

export interface BootFile {
  readonly url: string;
  // 非圧縮のバイトサイズ. `fetch` も非圧縮のバイト列を返すため, 圧縮の有無は関係ない.
  readonly size: number;
}

export interface BootFiles {
  readonly styles: readonly BootFile[];
  // エントリが静的にインポートするモジュール.
  readonly modules: readonly BootFile[];
  readonly entry: BootFile;
  // エントリが自身で取得するファイル (セッションの wasm).
  readonly assets: readonly BootFile[];
}

// ファイルは 1 つずつ読み込む: まとめて読み込むと, バーは最初はほとんど動かず, 最後に一気に進む.
// 各ファイルはバイト数を数えるために `fetch` で読み込まれ, その後に実際に読み込まれるが, その際は HTTP キャッシュから取得される.
export async function loadPage(
  page: Document,
  { progress, fail }: BootScreen,
  { styles, modules, entry, assets }: BootFiles,
  run: (url: string) => Promise<unknown>,
): Promise<void> {
  const total = [...styles, ...modules, entry, ...assets].reduce((sum, file) => sum + file.size, 0);
  let loaded = 0;
  const failures: unknown[] = [];

  const read = async ({ url }: BootFile, onBytes: () => void) => {
    const response = await fetch(url);
    if (!response.ok || response.body === null) throw new Error(`${url}: ${response.status}`);
    const reader = response.body.getReader();
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      loaded += chunk.value.length;
      onBytes();
    }
  };
  const link = (rel: string, url: string) =>
    new Promise<HTMLLinkElement>((resolve, reject) => {
      const element = page.createElement('link');
      element.rel = rel;
      element.crossOrigin = '';
      element.href = url;
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(`${url} の読み込みに失敗しました`));
      page.head.append(element);
    });

  try {
    // 一部のページでは, 読み込んだ直後にキャッシュからファイルを取得できない: Safari のプライベートウインドウや, キャッシュヘッダを送らないサーバが該当する.
    // その場合にすべてのファイルを先に読み込むとすべてを 2 回ダウンロードすることになるため, まず小さいスタイルシート 1 つで試す.
    const [first, ...otherStyles] = styles;
    let cached = false;
    if (first !== undefined) {
      await read(first, () => {}).catch(() => {});
      const { href } = await link('stylesheet', first.url);
      // ブラウザは load イベントの後にタイミング情報を追加することがある.
      await new Promise((resolve) => setTimeout(resolve));
      cached = performance.getEntriesByName(href, 'resource').some(
        (timing) =>
          timing instanceof PerformanceResourceTiming &&
          timing.initiatorType === 'link' &&
          // キャッシュから取得した場合, WebKit は本文のサイズとして 0 を報告する.
          (timing.encodedBodySize === 0 || timing.transferSize < timing.encodedBodySize),
      );
    }

    if (cached) {
      // アプリケーションのファイル用 (src/view/appFiles.ts).
      performance.mark('silica-keeps-files');
      try {
        for (const file of [...otherStyles, ...modules, entry, ...assets]) {
          await read(file, () => progress(Math.min(loaded / total, 1)));
        }
        // Vite が index.html を書き込んだ後にもファイルを編集するため, サイズにはわずかなずれがある.
        progress(1);
      } catch (error) {
        // ページの開始にバイト数の計測は不要である. ファイルを読み込めない場合は, 下の実際の読み込みでも失敗する.
        // そのエラーも表示する: Safari における `import` のエラーとは異なり, ファイル名が含まれるためである.
        failures.push(error);
        progress(undefined);
      }
    }
    await Promise.all([
      // それらを待つコストはなく, Safari における `import` のエラーとは異なり, そのエラーにはファイル名が含まれる.
      ...(cached ? [] : [...modules, entry].map(({ url }) => link('modulepreload', url))),
      ...otherStyles.map(({ url }) => link('stylesheet', url)),
    ]);
    await run(entry.url);
  } catch (error) {
    fail([error, ...failures]);
    throw error;
  }
}
