// S2 スタイルマクロを使用するため, silica と同様に TS ソースとして配布されるパッケージ (`silica({ packages })`).
// 1 回のビルドですべてのマクロが展開されるよう, 製品自身のソースと同じ変換処理を通す.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { join, relative, resolve } from 'node:path';
import type { Plugin, Rolldown, UserConfig } from 'vite';

const STYLE_MACRO = '@react-spectrum/s2/style';
const NODE_MODULES = '/node_modules/';

interface PackageJson {
  readonly main?: string;
  readonly module?: string;
  readonly exports?: unknown;
}

// node_modules 内のファイルが属するパッケージの名前. node_modules ディレクトリが入れ子になる場合があるため, 最後のものを使う.
export function packageNameOf(id: string): string | undefined {
  const path = id.replaceAll('\\', '/');
  const at = path.lastIndexOf(NODE_MODULES);
  if (at === -1) return undefined;
  return /^(?:@[^/]+\/)?[^/]+(?=\/)/.exec(path.slice(at + NODE_MODULES.length))?.[0];
}

export function isSourcePackage(name: string, packages: readonly string[]): boolean {
  return name === 'silica' || packages.includes(name);
}

// 指定されたパッケージがインポートするモジュールを Vite に見つけさせるための `optimizeDeps.entries` の値.
// Vite は除外されたパッケージの依存関係をそのまま配信するが, ブラウザは CommonJS をインポートできない (#64).
// パッケージがエクスポートするファイルをエントリとすることで, Vite はサブパスを含め実際にインポートされるものを事前バンドルする.
// package.json の依存関係を `include` に追加する方法は機能しない: サブパスのみをエクスポートする依存関係があるとサーバが起動しない.
export function scanEntries(packages: readonly string[], config: UserConfig): string[] | undefined {
  if (packages.length === 0) return undefined;
  const root = resolve(config.root ?? '.');
  return [...defaultEntries(config, root), ...packages.flatMap((name) => exportedFiles(name, root))];
}

// `entries` を設定すると Vite の既定値が無効になるため, 同じ内容をここにも書く. 製品側で `entries` を設定している場合, Vite は両方を結合する.
function defaultEntries(config: UserConfig, root: string): string[] {
  if (config.optimizeDeps?.entries !== undefined) return [];
  const input = config.build?.rolldownOptions?.input;
  if (input === undefined) return ['**/*.html', '!**/{__tests__,coverage}/**'];
  return (typeof input === 'string' ? [input] : Object.values(input)).map((path) => toPattern(root, resolve(root, path)));
}

// ルートまでのパスに含まれる glob パターンの特殊文字が影響しないよう, ルートからの相対パスにする.
function toPattern(root: string, path: string): string {
  return relative(root, path).replaceAll('\\', '/');
}

// Vite はエントリを glob パターンとして読み取り, パターンに含まれていない限り node_modules をスキップするため, ルートから node_modules を経由するパスにする.
function exportedFiles(name: string, root: string): string[] {
  const directory = installedDirectory(name, join(root, 'package.json'));
  if (directory === undefined) {
    throw new Error(`silica({ packages }) に指定されたパッケージ "${name}" は ${root} にインストールされていません`);
  }
  const json: PackageJson = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
  return targetsOf(json.exports ?? json.module ?? json.main ?? './index.js')
    .filter((target) => !/\.d\.[cm]?ts$/.test(target))
    .map((target) => toPattern(root, join(directory, target.replaceAll('*', '**/*'))));
}

// `exports` によって import.meta.resolve から package.json が隠されることがあるため, Node.js が探索するディレクトリから探す.
function installedDirectory(name: string, importer: string): string | undefined {
  const directories = createRequire(importer).resolve.paths(name) ?? [];
  return directories.map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')));
}

// サブパスや条件にかかわらず, `exports` フィールド内のすべてのファイル.
function targetsOf(exports: unknown): string[] {
  if (typeof exports === 'string') return [exports];
  return typeof exports === 'object' && exports !== null ? Object.values(exports).flatMap(targetsOf) : [];
}

// 指定されていないパッケージでは, マクロが通常のインポートのまま残り, 原因が分からないエラーで失敗する.
// そこで処理を止め, 追加すべきパッケージの名前を示す.
export function silicaUnlistedPackages(packages: readonly string[]): Plugin {
  const resolveId = (source: string, importer: string | undefined): void => rejectMacroImport(source, importer, packages);
  // 開発サーバは, 指定されていないパッケージを Vite のプラグインが処理する前にバンドルする.
  const optimizerPlugin: Rolldown.Plugin = {
    name: 'silica:unlisted-packages',
    resolveId(source, importer) {
      resolveId(source, importer);
      if (importer !== undefined && isMissingImport(source, importer, packages)) return { id: source, external: true };
    },
  };
  return {
    name: 'silica:unlisted-packages',
    enforce: 'pre',
    config() {
      return { optimizeDeps: { rolldownOptions: { plugins: [optimizerPlugin] } } };
    },
    resolveId,
  };
}

// スキャンは, テストヘルパーのように製品が使用しないものも含め, 指定されたパッケージがエクスポートするすべてのファイルを読み取る.
// Vite はインポートを 1 つでも解決できないと事前バンドル全体を諦めてしまうため, インストールされていないパッケージのインポートは除外する.
// 製品が実際にそのようなファイルを使用している場合は, Vite がそのファイルを配信する際に不足しているパッケージを報告する.
function isMissingImport(source: string, importer: string, packages: readonly string[]): boolean {
  const owner = packageNameOf(importer);
  if (owner === undefined || !packages.includes(owner) || isBuiltin(source)) return false;
  const name = /^(?:@[^/:]+\/)?[^./:@#][^/:]*(?=\/|$)/.exec(source)?.[0];
  return name !== undefined && installedDirectory(name, importer) === undefined;
}

export function rejectMacroImport(source: string, importer: string | undefined, packages: readonly string[]): void {
  if (source !== STYLE_MACRO || importer === undefined) return;
  const name = packageNameOf(importer);
  // Vite のスキャンも, マクロが展開される前の指定されたパッケージのソースを参照する.
  if (name === undefined || isSourcePackage(name, packages)) return;
  throw new Error(
    `パッケージ "${name}" は S2 スタイルマクロを使用しています. Vite の設定に追加してください: silica({ packages: ['${name}'] })`,
  );
}
