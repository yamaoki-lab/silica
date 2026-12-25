// index.html に書き込まれるスクリプト.
import { type HtmlTagDescriptor, minifySync } from 'vite';
import { bootElementId } from '../boot/ids.ts';

export const bootElementSource = `document.getElementById(${JSON.stringify(bootElementId)})`;

export function inlineScript(source: string): HtmlTagDescriptor {
  const { code, errors } = minifySync('boot.js', source);
  if (errors.length > 0) throw new Error(`起動スクリプトの minify に失敗しました: ${errors[0]?.message}`);
  // このスクリプトは HTML にそのまま書き込まれる.
  return { tag: 'script', children: code.replaceAll('</', '<\\/'), injectTo: 'body' };
}
