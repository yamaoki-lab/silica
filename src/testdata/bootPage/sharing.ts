// ページのモジュールをインポートするスプラッシュ画面.
import { loadedParts } from './shared.ts';

export default class extends HTMLElement {
  readonly parts = loadedParts;
}
