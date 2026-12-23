/// <reference lib="dom" />
// 起動画面で進捗と失敗を報告する (#13).
// silica/vite は `bootScreen` のソースを index.html に書き込むため, この関数は自身の外部にあるものを一切使用してはならない.

import type { Splash } from './splash.ts';

export interface BootScreen {
  // 0 から 1 までの割合, または割合が不明な間は undefined.
  progress(fraction: number | undefined): void;
  // バーを停止し, ページの再読み込みを促す. 最初の失敗のみを表示する.
  fail(errors: readonly unknown[]): void;
  // 画面を削除する.
  finish(): void;
}

// `element` は `silica()` を使わずにビルドしたページ, またはデスクトップの描画後は null である.
export function bootScreen(element: HTMLElement | null): BootScreen {
  const bar = element?.querySelector<HTMLElement>('[role=progressbar]');
  // スプラッシュ画面がある間はすべてスプラッシュ画面に渡される.
  const splash = () => element?.ownerDocument.querySelector<Splash>('silica-splash');
  return {
    progress(fraction) {
      splash()?.progress(fraction);
      if (fraction === undefined) bar?.removeAttribute('aria-valuenow');
      else {
        bar?.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
        bar?.style.setProperty('--value', String(fraction));
      }
    },
    fail(errors) {
      if (element === null || element.dataset.failed !== undefined) return;
      element.dataset.failed = '';
      const shown = splash();
      if (shown?.fail !== undefined) return shown.fail(errors);
      shown?.remove();
      element.style.display = '';
      const lines: string[] = [];
      for (let error of errors) {
        // cause の連鎖には循環が含まれる場合がある.
        for (let depth = 0; error !== undefined && depth < 8; depth++) {
          lines.push(String(error));
          error = error instanceof Error ? error.cause : undefined;
        }
      }
      const reason = element.querySelector('pre');
      // silica のバージョンはすでに要素内に含まれている.
      reason?.prepend(`${lines.join('\n')}\n`);
      element.querySelector('[role=alert]')?.removeAttribute('hidden');
    },
    finish() {
      const shown = splash();
      element?.remove();
      shown?.finish();
    },
  };
}
