// ページ自身のファイルを読み込むタグを, それらを読み込んで起動画面に進捗を表示するスクリプトに置き換える (#13).
// ビルド専用: 開発サーバはサイズが事前に分からない小さなファイルを多数配信する.
import { posix, resolve } from 'node:path';
import { type IndexHtmlTransformContext, isCSSRequest, normalizePath, type Plugin, type ResolvedConfig, type Rolldown } from 'vite';
import { type BootFile, type BootFiles, loadPage } from '../boot/loader.ts';
import { bootScreen } from '../boot/screen.ts';
import { showSplash } from '../boot/splash.ts';
import { type Bundle, filesWith, sizeOf } from './bundle.ts';
import { bootElementSource, inlineScript } from './inline-script.ts';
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
      handler(_options, bundle) {
        if (splashChunk === '') return;
        splashName = this.getFileName(splashChunk);
        const chunk = bundle[splashName];
        if (chunk?.type === 'chunk' && chunk.facadeModuleId !== null) refuseStylesheets(this, chunk.facadeModuleId);
      },
    },
    transformIndexHtml: {
      // Vite はこの前にビルド済みファイル用のタグを追加する.
      order: 'post',
      handler(html, context) {
        if (context.bundle === undefined) {
          // スプラッシュ画面のみ: ページ自体は独自に読み込まれる.
          return splash === undefined ? html : { html, tags: [inlineScript(splashSource([devUrl(config, splash)]))] };
        }
        const taken = takeFiles(html, context, config.root);
        if (taken === undefined) return html;
        const load = `(${loadPage})(document,${screenSource},${JSON.stringify(taken.files)},(url)=>import(url))`;
        if (splash === undefined) return { html: taken.html, tags: [inlineScript(load)] };
        const urls = splashFiles(context.bundle, splashName).map((name) => taken.base + name);
        return { html: taken.html, tags: [inlineScript(`${splashSource(urls)}.then(()=>${load})`)] };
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

  const rest = html.replace(/[ \t]*<(?:script|link)\b([^>]*)>(?:<\/script>)?\n?/g, (tag, attributes: string) => {
    const url = /\s(?:src|href)="([^"]+)"/.exec(attributes)?.[1];
    if (url === undefined) return tag;
    const fileName = Object.keys(bundle).find((name) => url === name || url.endsWith(`/${name}`));
    if (fileName === undefined) return tag;
    const file = { url, size: sizeOf(bundle, fileName) };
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
    .map((name) => ({ url: base + name, size: sizeOf(bundle, name) }));
  return { html: rest, base, files: { styles, modules, entry, assets } };
}

// 製品は自身のルート外にあるスプラッシュ画面を共有することがある.
function devUrl({ root, base }: ResolvedConfig, splash: string): string {
  const file = normalizePath(resolve(root, splash));
  return posix.join(base, file.startsWith(`${root}/`) ? file.slice(root.length) : `/@fs/${file}`);
}

// ページはスプラッシュ画面と共有するチャンクのスタイルシートを読み込む.
function splashFiles(bundle: Bundle, name: string): string[] {
  return [...filesWith(bundle, name)].filter((each) => bundle[each]?.type === 'chunk');
}

// スプラッシュ画面がインポートするスタイルシートはページ全体に適用されてしまう.
// チャンクを見ても分からない: `build.cssCodeSplit: false` ではすべての CSS が 1 つのファイルに入る.
function refuseStylesheets(context: Rolldown.PluginContext, splash: string): void {
  const ids = new Set([splash]);
  for (const id of ids) {
    if (isCSSRequest(id) && !/[?&](?:inline|raw|url)\b/.test(id)) {
      throw new Error(`silica() のスプラッシュ画面では, スタイルシートを ?inline 付きでインポートし, shadow root に配置する必要があります: ${id}`);
    }
    for (const imported of context.getModuleInfo(id)?.importedIds ?? []) ids.add(imported);
  }
}

const screenSource = `(${bootScreen})(${bootElementSource})`;
const splashSource = (urls: readonly string[]) => `(${showSplash})(${bootElementSource},${screenSource},${JSON.stringify(urls)},(url)=>import(url))`;
