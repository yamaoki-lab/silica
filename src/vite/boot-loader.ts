// ページ自身のファイルを読み込むタグを, それらを読み込んで起動画面に進捗を表示するスクリプトに置き換える (#13).
// ビルド専用: 開発サーバはサイズが事前に分からない小さなファイルを多数配信する.
import { posix, resolve } from 'node:path';
import { type IndexHtmlTransformContext, minifySync, type Plugin, type ResolvedConfig } from 'vite';
import { bootElementId } from '../boot/ids.ts';
import { type BootFile, type BootFiles, loadPage } from '../boot/loader.ts';
import { bootScreen } from '../boot/screen.ts';
import { showSplash } from '../boot/splash.ts';
import { sessionWasmPath } from './sessionWasm.ts';

// `splash` は製品のルートからのスプラッシュ画面のパスである.
export function silicaBootLoader(splash?: string): Plugin {
  let config: ResolvedConfig;
  let splashChunk = '';
  let splashName = '';
  return {
    name: 'silica:boot-loader',
    configResolved(resolved) {
      config = resolved;
    },
    buildStart() {
      if (splash === undefined || config.command === 'serve') return;
      const id = resolve(config.root, splash);
      splashChunk = this.emitFile({ type: 'chunk', id, name: 'splash', preserveSignature: 'strict' });
    },
    generateBundle: {
      // Vite が index.html を書き出す前.
      order: 'pre',
      handler() {
        if (splashChunk !== '') splashName = this.getFileName(splashChunk);
      },
    },
    transformIndexHtml: {
      // Vite はこの前にビルド済みファイル用のタグを追加する.
      order: 'post',
      handler(html, context) {
        const script = (source: string) => [{ tag: 'script', children: inlineScript(source), injectTo: 'body' as const }];
        if (context.bundle === undefined) {
          // スプラッシュ画面のみ: ページ自体は独自に読み込まれる.
          return splash === undefined ? html : { html, tags: script(splashSource([posix.join(config.base, splash)])) };
        }
        const taken = takeFiles(html, context, config.root);
        if (taken === undefined) return html;
        const load = `(${loadPage})(document,${screenSource},${JSON.stringify(taken.files)},(url)=>import(url))`;
        if (splash === undefined) return { html: taken.html, tags: script(load) };
        const urls = splashFiles(splashName, context.bundle).map((name) => taken.base + name);
        return { html: taken.html, tags: script(`${splashSource(urls)}.then(()=>${load})`) };
      },
    },
  };
}

// モジュールスクリプトのないページおよび開発サーバ上では undefined を返す. そのようなページはそのまま残される.
function takeFiles(
  html: string,
  { bundle, chunk }: IndexHtmlTransformContext,
  root: string,
): { html: string; base: string; files: BootFiles } | undefined {
  if (bundle === undefined || chunk === undefined) return undefined;
  const styles: BootFile[] = [];
  const modules: BootFile[] = [];
  const chunkNames = [chunk.fileName];
  let entry: BootFile | undefined;

  const sizeOf = (fileName: string) => {
    const file = bundle[fileName];
    if (file === undefined) return 0;
    return Buffer.byteLength(file.type === 'chunk' ? file.code : file.source);
  };
  const rest = html.replace(/[ \t]*<(?:script|link)\b([^>]*)>(?:<\/script>)?\n?/g, (tag, attributes: string) => {
    const url = /\s(?:src|href)="([^"]+)"/.exec(attributes)?.[1];
    if (url === undefined) return tag;
    const fileName = Object.keys(bundle).find((name) => url === name || url.endsWith(`/${name}`));
    if (fileName === undefined) return tag;
    const file = { url, size: sizeOf(fileName) };
    // アイコンなど, 他のタグもビルド済みファイルを指すことがある.
    if (fileName === chunk.fileName && tag.trimStart().startsWith('<script')) entry = file;
    else if (/\srel="stylesheet"/.test(attributes)) styles.push(file);
    else if (/\srel="modulepreload"/.test(attributes)) {
      modules.push(file);
      chunkNames.push(fileName);
    } else return tag;
    return '';
  });
  if (entry === undefined) return undefined;

  // セッションの wasm を指すタグはない. エントリと同じ場所から配信される.
  const base = entry.url.slice(0, -chunk.fileName.length);
  const assetNames = chunkNames.flatMap((name) => {
    const file = bundle[name];
    return file?.type === 'chunk' ? [...(file.viteMetadata?.importedAssets ?? [])] : [];
  });
  const assets = [...new Set(assetNames)]
    .filter((name) => {
      const file = bundle[name];
      return file?.type === 'asset' && file.originalFileNames.some((original) => resolve(root, original) === sessionWasmPath);
    })
    .map((name) => ({ url: base + name, size: sizeOf(name) }));
  return { html: rest, base, files: { styles, modules, entry, assets } };
}

// スプラッシュ画面のチャンクと, それが静的にインポートするすべてのもの.
function splashFiles(name: string, bundle: NonNullable<IndexHtmlTransformContext['bundle']>): string[] {
  const names = new Set([name]);
  for (const each of names) {
    const file = bundle[each];
    if (file?.type !== 'chunk') continue;
    if (file.viteMetadata?.importedCss.size) {
      throw new Error(`silica() のスプラッシュ画面では, スタイルシートを ?inline 付きでインポートし, shadow root に配置する必要があります: ${each}`);
    }
    for (const imported of file.imports) names.add(imported);
  }
  return [...names];
}

const element = `document.getElementById(${JSON.stringify(bootElementId)})`;
const screenSource = `(${bootScreen})(${element})`;
const splashSource = (urls: readonly string[]) => `(${showSplash})(${element},${screenSource},${JSON.stringify(urls)},(url)=>import(url))`;

function inlineScript(source: string): string {
  const { code, errors } = minifySync('boot.js', source);
  if (errors.length > 0) throw new Error(`起動スクリプトの minify に失敗しました: ${errors[0]?.message}`);
  // このスクリプトは HTML にそのまま書き込まれる.
  return code.replaceAll('</', '<\\/');
}
