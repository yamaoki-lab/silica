// 完了したビルドの読み込み.
import type { Rolldown } from 'vite';

export type Bundle = Rolldown.OutputBundle;

// 非圧縮, バイト単位.
export function sizeOf(bundle: Bundle, fileName: string): number {
  const file = bundle[fileName];
  if (file === undefined) return 0;
  return Buffer.byteLength(file.type === 'chunk' ? file.code : file.source);
}

// チャンク, それが静的にインポートするものすべて, およびそれらのスタイルシート.
export function filesWith(bundle: Bundle, chunkName: string): Set<string> {
  const names = new Set([chunkName]);
  for (const name of names) {
    const file = bundle[name];
    if (file?.type !== 'chunk') continue;
    for (const each of [...file.imports, ...(file.viteMetadata?.importedCss ?? [])]) names.add(each);
  }
  return names;
}
