/// <reference lib="dom" />
// 起動画面で進捗を報告する (#13).
// silica/vite は `bootScreen` のソースを index.html に書き込むため, この関数は自身の外部にあるものを一切使用してはならない.

export interface BootScreen {
  // 0 から 1 までの割合, または割合が不明な間は undefined.
  progress(fraction: number | undefined): void;
  // 画面を削除する.
  finish(): void;
}

// `element` は `silica()` を使わずにビルドしたページ, またはデスクトップの描画後は null である.
export function bootScreen(element: HTMLElement | null): BootScreen {
  const bar = element?.querySelector<HTMLElement>('[role=progressbar]');
  return {
    progress(fraction) {
      if (fraction === undefined) bar?.removeAttribute('aria-valuenow');
      else {
        bar?.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
        bar?.style.setProperty('--value', String(fraction));
      }
    },
    finish() {
      element?.remove();
    },
  };
}
