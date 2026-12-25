// 起動画面 (#13). index.html に要素とインラインの CSS を差し込み, JS を待たずに出す.
// バーは 128 kbps で 128 ms 以内に表示されるべきであり, 圧縮後で約 2 KB に相当する.
// Chrome はページを受信しながら描画するため, 失敗時の部品はバーの後に配置する. WebKit は index.html のほぼ全体の受信を待つ.
import { readFileSync } from 'node:fs';
import { color as s2Color } from '@react-spectrum/s2/style';
import type { HtmlTagDescriptor, Plugin } from 'vite';
import { bootControls } from '../boot/controls.ts';
import { bootElementId } from '../boot/ids.ts';
import { bootElementSource, inlineScript } from './inline-script.ts';

// 1色なら, その色に固定する. light と dark を指定すれば, 画面の外観に合わせて切り替える.
export type BootColor = string | { readonly light: string; readonly dark: string };

// 名前の上に表示する画像. `src` は index.html に記述するのと同じパスである.
// 画像は別ファイルにするため, そのサイズによって画面の表示が遅れることはない.
export type BootIcon =
  | string
  // CSS ピクセル単位での高さ. デフォルトは 72. 幅は画像の縦横比に従う.
  | { readonly src: string; readonly height?: number; readonly area?: never }
  // 縦横比にかかわらず同じ大きさに見えるようにするための, 平方 CSS ピクセル単位での面積. `true` は 5184 (72 x 72) を意味する.
  | { readonly src: string; readonly area: number | true; readonly height?: never };

export interface BootOptions {
  // バーの上に表示する. デフォルトではバーのみが表示される.
  readonly icon?: BootIcon;
  readonly name?: string;
  // 画面の外観. auto は OS の設定に合わせる. 既定は auto.
  readonly scheme?: 'auto' | 'light' | 'dark';
  // デフォルト値は S2 の色である.
  readonly background?: BootColor;
  // バー用. この色の上では白い文字が読みにくくなる可能性があるため, ボタンは S2 の色を保つ.
  readonly accent?: BootColor;
}

const defaultHeight = 72;

export function silicaBoot(options: BootOptions = {}): Plugin[] {
  const styles = bootStyles(options);
  const element = bootElement(options);
  const controls = inlineScript(`(${bootControls})(${bootElementSource},${options.icon === undefined ? undefined : areaOf(options.icon)})`);
  return [
    {
      name: 'silica:boot',
      // Vite がアイコンをビルドするよう, index.html から参照されるファイルを探す前に実行する.
      transformIndexHtml: { order: 'pre', handler: () => [element] },
    },
    {
      // Vite が `build.target` のブラウザ向けに色を書き換えないよう, その後に実行する.
      name: 'silica:boot-style',
      transformIndexHtml: () => [...styles, controls],
    },
  ];
}

export function bootElement(options: BootOptions): HtmlTagDescriptor {
  const { icon, name } = options;
  const head = `${icon === undefined ? '' : iconHtml(icon)}${name === undefined ? '' : `<b>${escapeHtml(name)}</b>`}`;
  return {
    tag: 'div',
    attrs: { id: bootElementId },
    // 子を要素の記述で渡すと Vite が字下げを入れるので, 1行の HTML で渡す.
    children: `${head === '' ? '' : `<div class="head">${head}</div>`}<p role="progressbar" aria-label="読み込み中"><i></i></p>${failureHtml}`,
    injectTo: 'body-prepend',
  };
}

// src/boot/screen.ts の `bootScreen` がこれを表示し, 理由を <pre> に書き込む.
const failureHtml = [
  '<div role="alert" hidden>読み込めませんでした',
  '<button data-reload>再読み込み</button>',
  '<button data-details>エラーの内容を表示</button>',
  `<dialog aria-label="エラーの内容">読み込めませんでした<pre tabindex="0">silica ${silicaVersion()}</pre>`,
  '<form method="dialog"><button autofocus>閉じる</button><button data-reload>再読み込み</button></form>',
  '</dialog></div>',
].join('');

// サイズと色は S2 の ProgressBar (size M), Meter (negative), Button, および Dialog に合わせている.
export function bootStyles({ icon, scheme = 'auto', background, accent }: BootOptions): HtmlTagDescriptor[] {
  const fill = accent === undefined ? undefined : cssColor(accent);
  const screen = [
    // 後から描くデスクトップの上に重ね, 消すまで覆う.
    'position:fixed;inset:0;z-index:2147483647;display:grid;place-content:center',
    `color-scheme:${scheme === 'auto' ? 'light dark' : scheme}`,
    `background:${background === undefined ? s2('gray-25') : cssColor(background)}`,
    `color:${s2('gray-800')}`,
    'font:14px/1.5 system-ui',
    // 上下に何があってもバーは画面の中央にとどまる.
    '.head{position:absolute;inset:auto 0 calc(50% + 28px);display:grid;justify-items:center;gap:16px;text-align:center}',
    'b{font-size:18px;line-height:1.3}',
    `p{margin:0;width:208px;height:6px;border-radius:3px;overflow:hidden;background:${s2('gray-300')};forced-color-adjust:none}`,
    `i{display:block;height:100%;width:calc(var(--value)*100%);border-radius:3px;background:${fill ?? s2('accent-900', 'accent-800')}}`,
    'p:not([aria-valuenow]) i{width:100%;transform-origin:0;animation:silica-boot 1s infinite ease-in-out}',
  ];
  if (icon !== undefined) {
    screen.push(`img{height:${iconHeight(icon)}px;max-width:calc(100vw - 32px);object-fit:contain;opacity:0;transition:opacity .2s}`);
  }
  const failure = [
    // 値のないバーは幅全体が赤くなる.
    `&[data-failed] p i{width:calc(var(--value,1)*100%);animation:none;background:${s2('negative-800', 'negative-900')}}`,
    '[role=alert]:not([hidden]){position:absolute;inset:calc(50% + 24px) 0 auto;display:grid;justify-items:center;gap:12px}',
    `button{min-height:32px;padding:0 14px;border:0;border-radius:16px;font:inherit;font-weight:700;color:inherit;background:${s2('gray-100')}}`,
    `[data-reload]{color:${s2Color('white')};background:${s2('accent-900', 'accent-700')}}`,
    [
      'dialog[open]{display:flex;flex-direction:column;gap:12px;box-sizing:border-box;margin:auto',
      'max-width:min(640px,100vw - 16px);max-height:calc(100dvh - 16px);padding:16px;border:0;border-radius:16px',
      `color:inherit;background:${s2('gray-25', 'gray-75')}}`,
    ].join(';'),
    `::backdrop{background:${s2Color('transparent-black-500')}}`,
    // スクリーンショットでテキスト全体が見えるようにする. 画面より長いテキストのみがスクロールし, ボタンはその位置にとどまる.
    `pre{margin:0;overflow:auto;font:12px/1.5 monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:${s2('gray-700')}}`,
    'form{display:flex;justify-content:end;gap:8px}',
  ];
  return [
    {
      tag: 'style',
      children: `${rule(screen)}@keyframes silica-boot{0%{transform:translateX(-70%) scaleX(.7)}to{transform:translateX(100%) scaleX(.7)}}`,
      injectTo: 'head',
    },
    { tag: 'style', children: rule(failure), injectTo: 'body' },
  ];
}

// 宣言を先に, ネストされたルールを後に記述する.
function rule(content: readonly string[]): string {
  return `#${bootElementId}{${content.map((part) => (part.endsWith('}') ? part : `${part};`)).join('')}}`;
}

function iconHtml(icon: BootIcon): string {
  const src = typeof icon === 'string' ? icon : icon.src;
  // 小さい画像だと Vite が index.html に書き込んでしまい, 画面の表示がそれを待つことになる.
  const url = src.includes('?') ? src : `${src}?no-inline`;
  return `<img src="${escapeHtml(url)}" alt="" fetchpriority="high">`;
}

function areaOf(icon: BootIcon): number | undefined {
  if (typeof icon === 'string' || icon.area === undefined) return undefined;
  return icon.area === true ? defaultHeight ** 2 : checkedSize(icon.area);
}

function iconHeight(icon: BootIcon): number {
  const area = areaOf(icon);
  if (area !== undefined) return Math.round(area ** 0.5);
  return typeof icon === 'string' ? defaultHeight : checkedSize(icon.height ?? defaultHeight);
}

function checkedSize(size: number): number {
  if (!Number.isFinite(size) || size <= 0) throw new Error(`silica() の boot.icon には正のサイズが必要です: ${size}`);
  return size;
}

// ライトスキームとダークスキームにおける S2 の色. 両者はスケールの異なる段階の場合がある.
function s2(light: Parameters<typeof s2Color>[0], dark = light): string {
  return `light-dark(${rgbOf(light)[0]},${rgbOf(dark)[1]})`;
}

function rgbOf(name: Parameters<typeof s2Color>[0]): [light: string, dark: string] {
  const color = s2Color(name);
  const [light, dark, ...others] = [...color.matchAll(/rgb\((\d+), (\d+), (\d+)\)/g)].map(
    ([, ...channels]) => `#${channels.map((channel) => Number(channel).toString(16).padStart(2, '0')).join('')}`,
  );
  if (light === undefined || dark === undefined || others.length > 0) throw new Error(`S2 の色を読み取れません: ${color}`);
  return [light, dark];
}

export function silicaVersion(): string {
  // パスは src/vite と dist/vite のどちらから見ても同じである.
  const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
  return version;
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
}

function cssColor(color: BootColor): string {
  if (typeof color === 'string') return checkedColor(color);
  return `light-dark(${checkedColor(color.light)},${checkedColor(color.dark)})`;
}

// 色は CSS にそのまま書くので, 宣言や規則を閉じる文字を含むものは不正な指定として拒否する.
function checkedColor(color: string): string {
  if (color === '' || /[;{}<>"'\\]/.test(color)) throw new Error(`silica() の boot の色として使えない: ${JSON.stringify(color)}`);
  return color;
}
