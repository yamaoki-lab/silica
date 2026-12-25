import { build, type Plugin, type Rolldown } from 'vite';
import { describe, expect, test } from 'vitest';
import { silicaAppFiles } from './app-files.ts';

const modules: Record<string, string> = {
  'shared.js': 'export const shared = "shared by the page and the applications";',
  'common.js': 'export const common = "shared by the applications";',
  'one.js': 'import "./one.css"; import { shared } from "./shared.js"; import { common } from "./common.js"; export default () => [shared, common, 1];',
  'one.css': '.one { color: red }',
  'two.js': 'import { common } from "./common.js"; export default () => [common, 2];',
};

// このエントリでページをビルドし, エントリのコードを返す.
async function run(entry: string, sourcemap = false) {
  const files: Record<string, string> = { ...modules, 'entry.js': entry };
  const virtual: Plugin = {
    name: 'virtual',
    enforce: 'pre',
    resolveId: (id) => (id.replace('./', '') in files ? `/virtual/${id.replace('./', '')}` : undefined),
    load: (id) => files[id.replace('/virtual/', '')],
  };
  const result = (await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      sourcemap,
      modulePreload: { polyfill: false },
      rolldownOptions: {
        input: 'entry.js',
        preserveEntrySignatures: 'strict',
        output: { codeSplitting: { groups: [{ name: 'shared', test: /shared\.js$/ }, { name: 'common', test: /common\.js$/ }] } },
      },
    },
    plugins: [virtual, silicaAppFiles()],
  })) as Rolldown.RolldownOutput;
  const chunk = result.output.find((file): file is Rolldown.OutputChunk => file.type === 'chunk' && file.isEntry)!;
  const sizes = new Map(result.output.map((file) => [file.fileName, Buffer.byteLength(file.type === 'chunk' ? file.code : file.source)]));
  return { code: chunk.code, sizes };
}

const filesIn = (code: string) =>
  [...code.matchAll(/function __SILICA_APP_FILES_\d+__\(\)\{return (\[.*?\])\.map/g)].map(([, list = '']) => JSON.parse(list) as [string, number][]);
const short = (name: string) => name.replace(/-.{8}\./, '.');

describe('silicaAppFiles', () => {
  test('各アプリケーションを開く時にダウンロードするファイルを, ページにすでにあるものを除いて一覧にする', async () => {
    const { code, sizes } = await run(`
      import { shared } from './shared.js';
      export default [shared,
        { id: 'one', name: 'One', load: () => import('./one.js') },
        { 'id': 'two', name: 'Two', singleInstance: true, load: async () => import('./two.js') }];`);
    const lists = filesIn(code);
    expect(lists.map((list) => list.map(([name]) => short(name)).sort())).toEqual([['common.js', 'one.css', 'one.js'], ['common.js', 'two.js']]);
    // サイズが書き込まれた後に Vite がファイルを少し編集する.
    for (const [name, size] of lists.flat()) expect(Math.abs(size - sizes.get(`assets/${name}`)!), name).toBeLessThan(256);
  });

  test('それ以外はすべてそのまま残す', async () => {
    const { code } = await run(`
      const load = () => import('./one.js');
      export default [
        { id: 'one', name: 'One', load },
        { id: 'two', name: 'Two', load: () => import('./two.js').then((module) => module) },
        { path: 'two', load: () => import('./two.js') },
        { id: 'given', name: 'Given', files: [], load: () => import('./two.js') }];`);
    expect(code).not.toContain('__SILICA_APP_FILES_');
  });

  test('ソースマップの名前を示すコメントを末尾に残す', async () => {
    const { code } = await run(`export default { id: 'two', name: 'Two', load: () => import('./two.js') };`, true);
    expect(filesIn(code)).toHaveLength(1);
    expect(code.trimEnd().split('\n').at(-1)).toMatch(/^\/\/# sourceMappingURL=/);
  });
});
