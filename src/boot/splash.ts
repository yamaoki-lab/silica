/// <reference lib="dom" />
// 起動画面を製品のスプラッシュ画面に置き換える (#13).
// silica/vite は `showSplash` のソースを index.html に書き込むため, この関数は自身の外部にあるものを一切使用してはならない.

import type { BootScreen } from './screen.ts';

// ページまたはアプリケーションの起動がどこまで進んだかを表示する Web コンポーネント.
// silica は製品のものをページ全体に, アプリケーションのものをデスクトップの中央に自身のサイズで生成する.
export interface Splash extends HTMLElement {
  // 0 から 1 までの割合, または割合が不明な間は undefined.
  // チャンクが届くたびに呼び出される.
  // バーの幅に対する CSS トランジションはそのたびにやり直され, Safari ではバーが遅れてしまう.
  progress(fraction: number | undefined): void;
  // 起動できなかった. このメソッドがない場合, ページは起動画面に戻り, 起動画面がエラーを表示する.
  // アプリケーションの場合, いずれの場合も silica はスプラッシュの上のダイアログにエラーを表示する.
  fail?(errors: readonly unknown[]): void;
  // デスクトップが描画されたか, アプリケーションが最初のウインドウを開いた. 要素はただちに, またはアニメーションの後に自身を削除する: silica は以降これを使用しない.
  finish(): void;
}

export interface SplashModule {
  readonly default: new () => Splash;
}

// `urls` はスプラッシュ画面のモジュールと, それがインポートするモジュールである. `load` は最初の 1 つをインポートする.
export async function showSplash(
  element: HTMLElement,
  { fail }: Pick<BootScreen, 'fail'>,
  urls: readonly [string, ...string[]],
  load: (url: string) => Promise<SplashModule>,
): Promise<void> {
  const page = element.ownerDocument;
  try {
    // Safari における `import` のエラーにはファイル名が含まれない.
    await Promise.all(
      urls.map(
        (url) =>
          new Promise((resolve, reject) => {
            const link = page.createElement('link');
            link.rel = 'modulepreload';
            link.crossOrigin = '';
            link.href = url;
            link.onload = resolve;
            link.onerror = () => reject(new Error(`${url} の読み込みに失敗しました`));
            page.head.append(link);
          }),
      ),
    );
    const { default: SplashElement } = await load(urls[0]);
    // 開発サーバはスプラッシュ画面を待たないため, デスクトップが先に描画されることがある.
    if (!element.isConnected) return;
    customElements.define('silica-splash', SplashElement);
    const splash = new SplashElement();
    splash.style.cssText = 'position:fixed;inset:0;z-index:2147483647';
    element.after(splash);
    element.style.display = 'none';
  } catch (error) {
    fail([error]);
    throw error;
  }
}
