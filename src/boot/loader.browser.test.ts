// ビルド済みのページを開き, 起動画面がページをどのように読み込んだかを確認する.
import { describe, expect, test } from 'vitest';
import { commands, server } from 'vitest/browser';
import type { BootPageOptions, BootPageVisit } from '../testdata/bootPageServer.ts';

declare module 'vitest/browser' {
  interface BrowserCommands {
    visitBootPage: (options: BootPageOptions) => Promise<BootPageVisit>;
  }
}

const timesSent = ({ sent }: BootPageVisit, name: RegExp) =>
  Object.entries(sent).filter(([path]) => name.test(path)).map(([, times]) => times);
// エントリ, 共有モジュール, 後からインポートされるモジュール, およびセッションの wasm.
const onceEach = [1, 1, 1, 1];

describe('loadPage', () => {
  test('スタイルシートが適用された後にページを開始する', async () => {
    const { page } = await commands.visitBootPage({ cache: 'immutable' });
    expect(page.margin).toBe('7px');
    expect(page.parts).toBe('later');
  });

  // Playwright は WebKit をプライベートウインドウのように開くため, ファイルを読み込んだ直後にキャッシュから取得できない.
  test.skipIf(server.browser === 'webkit')('バーを最後まで進め, 各ファイルを 1 回ずつダウンロードする', async () => {
    const visit = await commands.visitBootPage({ cache: 'immutable' });
    expect(visit.page.position).toBe('100');
    expect(visit.page.keepsFiles).toBe('true');
    expect(timesSent(visit, /\.css$/)).toEqual([1]);
    expect(timesSent(visit, /\.(js|wasm)$/)).toEqual(onceEach);
  });

  test('ブラウザがファイルを保持しない場合は最初のスタイルシートだけを 2 回ダウンロードする', async () => {
    const visit = await commands.visitBootPage({ cache: 'no-store' });
    expect(visit.page.position).toBe('null');
    expect(visit.page.keepsFiles).toBe('false');
    expect(timesSent(visit, /\.css$/)).toEqual([2]);
    expect(timesSent(visit, /\.(js|wasm)$/)).toEqual(onceEach);
  });

  // `fetch` と `import` は異なる `Origin` ヘッダを送信するため, スクリプトを読み込む前にスタイルシートによってこれが判明する.
  test('Vary: Origin を返すサーバからスクリプトを 2 回ダウンロードしない', async () => {
    const visit = await commands.visitBootPage({ cache: 'vary' });
    expect(timesSent(visit, /\.(js|wasm)$/)).toEqual(onceEach);
  });

  test.each(['immutable', 'no-store'] as const)('欠落しているファイルを表示する (%s)', async (cache) => {
    const css = await commands.visitBootPage({ cache, missing: 'css' });
    expect(css.failure).toMatch(/\.css/);
    expect(css.animation).toBe('none');
    expect(css.page).toEqual({});
    const js = await commands.visitBootPage({ cache, missing: 'js' });
    expect(js.failure).toMatch(/\/index-[^/]+\.js/);
    expect(js.failure).toMatch(/silica \d+\.\d+\.\d+/);
    // ボタンがページを再読み込みし, その時点ではサーバにそのファイルがある.
    expect(js.reloaded?.parts).toBe('later');
  });
});

describe('showSplash', () => {
  test('他のファイルを読み込む前にスプラッシュ画面を表示し, 進捗を報告する', async () => {
    const visit = await commands.visitBootPage({ cache: 'immutable', splash: true });
    expect(Object.keys(visit.sent).filter((path) => /\.(js|css|wasm)$/.test(path))[0]).toMatch(/\/splash-/);
    expect(timesSent(visit, /\/splash-/)).toEqual([1]);
    expect(visit.page.boot).toBe('false');
    expect(visit.front).toBe('silica-splash');
    // Playwright はプライベートウインドウのように WebKit を開くため, ページはどれだけ読み込まれたかを知ることができない.
    if (server.browser !== 'webkit') expect(visit.page.splash).toBe('1');
  });

  test('スプラッシュ画面が欠落している場合は起動画面で停止する', async () => {
    const visit = await commands.visitBootPage({ cache: 'immutable', splash: true, missing: 'splash' });
    expect(visit.failure).toMatch(/\/splash-[^/]+\.js/);
    expect(visit.page).toEqual({});
    expect(timesSent(visit, /\.(js|css|wasm)$/)).toEqual([]);
  });

  test('スプラッシュ画面が処理しない失敗では起動画面に戻る', async () => {
    const visit = await commands.visitBootPage({ cache: 'immutable', splash: true, missing: 'js' });
    expect(visit.failure).toMatch(/\/index-[^/]+\.js/);
  });
});

test('縦横比にかかわらずアイコンが指定した面積になる', async () => {
  const { icon } = await commands.visitBootPage({ cache: 'immutable' });
  expect(icon.opacity).toBe('1');
  expect(icon.width / icon.height).toBeCloseTo(2, 1);
  expect(Math.abs(icon.width * icon.height - 72 * 72)).toBeLessThan(150);
});
