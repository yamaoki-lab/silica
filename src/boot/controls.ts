/// <reference lib="dom" />
// 起動画面のアイコンを表示し, ボタンを動作させる (#13).
// silica/vite が `bootControls` のソースを index.html に書き込むため, 自身の外のものを使用してはならない.
// Content Security Policy の nonce が属性内のイベントハンドラを許可しないため, スクリプトにしている.

// `area` は平方 CSS ピクセル単位のアイコンのサイズ, または CSS で高さを設定する場合は undefined.
export function bootControls(element: HTMLElement, area?: number): void {
  const icon = element.querySelector('img');
  // 読み込めないアイコンは非表示のままになる.
  icon?.decode().then(
    () => {
      // 縦横比はここで初めて分かる.
      if (area !== undefined) icon.style.height = `${((area * icon.naturalHeight) / icon.naturalWidth) ** 0.5}px`;
      icon.style.opacity = '1';
    },
    () => {},
  );
  element.onclick = ({ target }) => {
    const { dataset } = target as HTMLElement;
    if (dataset.reload !== undefined) element.ownerDocument.location.reload();
    if (dataset.details !== undefined) element.querySelector('dialog')?.showModal();
  };
}
