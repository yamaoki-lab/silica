// 起動画面 (#13). index.html に要素とインラインの CSS を差し込み, JS を待たずに出す.
// 128 kbps でもページの読み込み開始から 128 ms 以内に表示するため, index.html 全体は圧縮後で約 2 KB 以内に収める必要がある.
import { color as s2Color } from '@react-spectrum/s2/style';
import type { HtmlTagDescriptor, Plugin } from 'vite';
import { bootElementId } from '../boot/ids.ts';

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
  readonly accent?: BootColor;
}

const defaultHeight = 72;

export function silicaBoot(options: BootOptions = {}): Plugin[] {
  const styles = bootStyles(options);
  const element = bootElement(options);
  return [
    {
      name: 'silica:boot',
      // Vite がアイコンをビルドするよう, index.html から参照されるファイルを探す前に実行する.
      transformIndexHtml: { order: 'pre', handler: () => [element] },
    },
    {
      // Vite が `build.target` のブラウザ向けに色を書き換えないよう, その後に実行する.
      name: 'silica:boot-style',
      transformIndexHtml: () => styles,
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
    children: `${head === '' ? '' : `<div class="head">${head}</div>`}<p role="progressbar" aria-label="読み込み中"><i></i></p>`,
    injectTo: 'body-prepend',
  };
}

// サイズと色は S2 の ProgressBar (size M) に合わせている.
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
  return [
    {
      tag: 'style',
      children: `${rule(screen)}@keyframes silica-boot{0%{transform:translateX(-70%) scaleX(.7)}to{transform:translateX(100%) scaleX(.7)}}`,
      injectTo: 'head',
    },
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
  // 縦横比は画像の受信後にのみ判明する.
  const resize = areaOf(icon) === undefined ? '' : `style.height=(${areaOf(icon)}*naturalHeight/naturalWidth)**.5+'px';`;
  return `<img src="${escapeHtml(url)}" alt="" fetchpriority="high" onload="${resize}style.opacity=1">`;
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
