// ページ自身のファイルを読み込むタグを, それらを読み込んで起動画面に進捗を表示するスクリプトに置き換える (#13).
// ビルド専用: 開発サーバはサイズが事前に分からない小さなファイルを多数配信する.
import { resolve } from 'node:path';
import { type IndexHtmlTransformContext, minifySync, type Plugin } from 'vite';
import { bootElementId } from '../boot/ids.ts';
import { type BootFile, type BootFiles, loadPage } from '../boot/loader.ts';
import { bootScreen } from '../boot/screen.ts';
import { sessionWasmPath } from './sessionWasm.ts';

export function silicaBootLoader(): Plugin {
  let root = '';
  return {
    name: 'silica:boot-loader',
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml: {
      // Vite はこの前にビルド済みファイル用のタグを追加する.
      order: 'post',
      handler(html, context) {
        const taken = takeFiles(html, context, root);
        if (taken === undefined) return html;
        return { html: taken.html, tags: [{ tag: 'script', children: bootScript(taken.files), injectTo: 'body' }] };
      },
    },
  };
}

// モジュールスクリプトのないページおよび開発サーバ上では undefined を返す. そのようなページはそのまま残される.
function takeFiles(
  html: string,
  { bundle, chunk }: IndexHtmlTransformContext,
  root: string,
): { html: string; files: BootFiles } | undefined {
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
  return { html: rest, files: { styles, modules, entry, assets } };
}

function bootScript(files: BootFiles): string {
  const screen = `(${bootScreen})(document.getElementById(${JSON.stringify(bootElementId)}))`;
  const source = `(${loadPage})(document,${screen},${JSON.stringify(files)},(url)=>import(url))`;
  const { code, errors } = minifySync('boot.js', source);
  if (errors.length > 0) throw new Error(`起動スクリプトの minify に失敗しました: ${errors[0]?.message}`);
  // このスクリプトは HTML にそのまま書き込まれる.
  return code.replaceAll('</', '<\\/');
}
