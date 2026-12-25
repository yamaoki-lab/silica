// アプリケーションがどれくらい読み込まれたかをページが表示できるように, アプリケーション宣言の `files` を埋める (#13).
// ビルド時のみ: 開発サーバは事前にサイズが分からない小さなファイルを多数配信する.
import { posix } from 'node:path';
import type { ESTree, Plugin } from 'vite';
import { type Bundle, filesWith, sizeOf } from './bundle.ts';

const marker = /__SILICA_APP_FILES_(\d+)__/g;

export function silicaAppFiles(): Plugin {
  // 起動関数を含むモジュール. マーカ内の数字がインデックス.
  const modules: string[] = [];
  return {
    name: 'silica:app-files',
    apply: 'build',
    // ファイルが分かるのはビルド全体が終わった後だけである: それまでは, まだ存在しない関数の呼び出しを代わりに置いておく.
    transform: {
      filter: { id: /\.[cm]?[jt]sx?(?:$|\?)/, code: /\bload\b[^]*\bimport\b/ },
      async handler(code, id) {
        const calls: { at: number; text: string }[] = [];
        for (const { source, end } of findDeclarations(this.parse(code))) {
          const resolved = await this.resolve(source, id);
          if (resolved === null || resolved.external) continue;
          if (!modules.includes(resolved.id)) modules.push(resolved.id);
          calls.push({ at: end, text: `, files: /* @__PURE__ */ __SILICA_APP_FILES_${modules.indexOf(resolved.id)}__()` });
        }
        if (calls.length === 0) return null;
        const filled = calls.reduceRight((text, call) => text.slice(0, call.at) + call.text + text.slice(call.at), code);
        // 動くのは `load` が終わる行の残りだけである.
        return { code: filled, map: null };
      },
    },
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        const called = new Map([...chunk.code.matchAll(marker)].map(([name, index]) => [name, modules[Number(index)]]));
        const functions = [...called].map(([name, module]) => `function ${name}(){return ${filesSource(bundle, chunk.fileName, module)}}\n`);
        // 末尾に置き, ソースマップが指すコードを動かさない. ソースマップの名前を示すコメントは末尾に残さなければならない.
        if (functions.length > 0) chunk.code = chunk.code.replace(/\n*(\/\/# sourceMappingURL=.*\s*)?$/, (comment) => `\n${functions.join('')}${comment.trimStart()}`);
      }
    },
  };
}

// `id` と `name` も持つオブジェクト内の `load: () => import('./app')`.
function findDeclarations(program: ESTree.Program): { source: string; end: number }[] {
  const found: { source: string; end: number }[] = [];
  const visit = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return;
    if (isObject(node)) {
      const properties = new Map<string, ESTree.Expression>();
      for (const property of node.properties) {
        if (property.type !== 'Property' || property.computed) continue;
        const { key, value } = property;
        if (key.type === 'Identifier') properties.set(key.name, value);
        else if (key.type === 'Literal') properties.set(String(key.value), value);
      }
      const load = properties.get('load');
      if (properties.has('id') && properties.has('name') && !properties.has('files') && load?.type === 'ArrowFunctionExpression') {
        const { body } = load;
        if (body.type === 'ImportExpression' && body.source.type === 'Literal' && typeof body.source.value === 'string') {
          found.push({ source: body.source.value, end: load.end });
        }
      }
    }
    for (const child of Object.values(node)) visit(child);
  };
  visit(program);
  return found;
}

function isObject(node: object): node is ESTree.ObjectExpression {
  return 'type' in node && node.type === 'ObjectExpression';
}

// アプリケーションを開く時にダウンロードするファイル. 宣言自体が必要なものはすでにページにある.
function filesSource(bundle: Bundle, importer: string, module: string | undefined): string {
  const target = Object.values(bundle).find((file) => file.type === 'chunk' && module !== undefined && file.moduleIds.includes(module));
  if (target === undefined) return '[]';
  const present = filesWith(bundle, importer);
  const files = [...filesWith(bundle, target.fileName)].filter((name) => !present.has(name));
  // import 自体と同じく, チャンクからの相対パス.
  const list = files.map((name) => [posix.relative(posix.dirname(importer), name), sizeOf(bundle, name)]);
  return `${JSON.stringify(list)}.map(([url,size])=>({url:new URL(url,import.meta.url).href,size}))`;
}
