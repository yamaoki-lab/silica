// S2 のダイアログを閉じるのと同じ時間をかけ, S2 のデフォルトのイージングを使う.
// 要素を削除できるようになったときに完了する.
export async function fadeOut(element: Element): Promise<void> {
  await element.animate({ opacity: 0, scale: 1.04 }, { duration: 130, easing: 'cubic-bezier(0.45, 0, 0.4, 1)', fill: 'forwards' }).finished;
}
