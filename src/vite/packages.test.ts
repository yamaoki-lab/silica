import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, createServer, type InlineConfig } from 'vite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import silica, { type SilicaOptions } from './index.ts';
import { packageNameOf, scanEntries } from './packages.ts';

const repository = fileURLToPath(new URL('../..', import.meta.url));
let root: string;

function write(files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

// S2 スタイルマクロを使用し, 別のパッケージのサブパスから CommonJS をインポートするパッケージがインストールされた製品.
beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'silica-packages-')));
  write({
    'index.html': '<script type="module" src="/main.ts"></script>',
    'main.ts': "import { pane } from '@demo/pane';\nconsole.log(pane);",
    'node_modules/@demo/pane/package.json': JSON.stringify({
      name: '@demo/pane',
      type: 'module',
      exports: {
        '.': { types: './dist/index.d.ts', default: './src/index.ts' },
        './parts/*': './src/parts/*.ts',
        './testing': './src/testing.ts',
      },
    }),
    'node_modules/@demo/pane/src/index.ts': [
      "import { style } from '@react-spectrum/s2/style' with { type: 'macro' };",
      "import value from 'only-subpath/value';",
      'export const pane: unknown[] = [style({ padding: 16 }), value];',
    ].join('\n'),
    'node_modules/@demo/pane/src/parts/part.ts': 'export const part = 1;',
    // 製品はこのエクスポートを使用しないため, これがインポートするパッケージはインストールされていない.
    'node_modules/@demo/pane/src/testing.ts': "export { default } from 'not-installed/helper';",
    'node_modules/only-subpath/package.json': JSON.stringify({
      name: 'only-subpath',
      exports: { './value': './value.js' },
    }),
    'node_modules/only-subpath/value.js': 'module.exports = 1;',
  });
  for (const name of ['@react-spectrum', 'react', 'react-dom']) {
    symlinkSync(join(repository, 'node_modules', name), join(root, 'node_modules', name), 'junction');
  }
});

afterAll(() => rmSync(root, { recursive: true }));

const configWith = (options: SilicaOptions): InlineConfig => ({
  root,
  configFile: false,
  logLevel: 'silent',
  plugins: [silica(options)],
});

// 開発サーバがブラウザに送信する, パッケージのエントリのコード.
async function served(options: SilicaOptions): Promise<string | undefined> {
  const server = await createServer({
    ...configWith(options),
    optimizeDeps: { force: true },
    server: { middlewareMode: true, ws: false, watch: null },
  });
  try {
    return (await server.transformRequest('/node_modules/@demo/pane/src/index.ts'))?.code;
  } finally {
    await server.close();
  }
}

describe('silica({ packages })', () => {
  test('指定されたパッケージがビルドできる', async () => {
    const result = await build({ ...configWith({ packages: ['@demo/pane'] }), build: { write: false } });
    const files = [result].flat().flatMap((item) => ('output' in item ? item.output : []));
    expect(files.some((file) => file.fileName.endsWith('.css'))).toBe(true);
  });

  test('指定されていないパッケージは, その名前を示してビルドを停止する', async () => {
    await expect(build({ ...configWith({}), build: { write: false } })).rejects.toThrow(
      "silica({ packages: ['@demo/pane'] })",
    );
  });

  test('開発サーバは指定されたパッケージがインポートするモジュールを事前バンドルする', async () => {
    expect(await served({ packages: ['@demo/pane'] })).toMatch(/"[^"]*\/\.vite\/deps\/only-subpath_value\.js/);
  });

  test('インストールされていないパッケージ名は拒否される', async () => {
    await expect(build({ ...configWith({ packages: ['@demo/pain'] }), build: { write: false } })).rejects.toThrow(
      '"@demo/pain"',
    );
  });
});

describe('scanEntries', () => {
  const files = ['index.ts', 'parts/**/*.ts', 'testing.ts'].map((path) => `node_modules/@demo/pane/src/${path}`);

  test('packages が指定されていない場合はエントリを変更しない', () => {
    expect(scanEntries([], { root })).toBeUndefined();
  });

  test('Vite が使用するエントリを保持する', () => {
    const packages = ['@demo/pane'];
    expect(scanEntries(packages, { root })).toEqual(['**/*.html', '!**/{__tests__,coverage}/**', ...files]);
    expect(scanEntries(packages, { root, build: { rolldownOptions: { input: { app: './app.html' } } } })).toEqual([
      'app.html',
      ...files,
    ]);
    // Vite は製品のエントリとこれらを結合する.
    expect(scanEntries(packages, { root, optimizeDeps: { entries: 'main.ts' } })).toEqual(files);
  });
});

test.each([
  ['/app/src/main.ts', undefined],
  ['/app/node_modules/silica/src/index.ts', 'silica'],
  ['C:\\app\\node_modules\\@demo\\pane\\src\\index.ts', '@demo/pane'],
  ['/app/node_modules/.pnpm/a@1.0.0/node_modules/a/index.js', 'a'],
  ['/app/node_modules/a/node_modules/b/index.js', 'b'],
])('packageNameOf(%s) → %s', (id, expected) => {
  expect(packageNameOf(id)).toBe(expected);
});
