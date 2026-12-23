// 起動画面がどのように読み込むかをテストするため, silica/vite でビルドする小さなページ.
// 開始すると, 観測した内容を <html> に書き込む.
import { sessionWasmUrl } from '../../session/wasm.ts';
import { loadedParts } from './shared.ts';

const bar = document.querySelector('#silica-boot [role=progressbar]');
// パーセンテージ, またはバーが値を示していない間は null.
const position = bar?.getAttribute('aria-valuenow');
const margin = getComputedStyle(document.body).marginLeft;
await (await fetch(sessionWasmUrl)).arrayBuffer();
(await import('./later.ts')).addLater();
Object.assign(document.documentElement.dataset, { position, margin, parts: loadedParts.join() });
