// サブパス silica/vite から出す, 使う側の Vite の設定に足すプラグイン. `plugins: [silica(), react()]` と書く.
// 使う側のビルドの時に Node が直に読むので, ここだけは JS にビルドして配る (pnpm build:vite).
// Node は node_modules の中の .ts の型を取り除かず, Vite の既定の設定の読み方ではそこで止まるため.
// @module silica/vite
import { statSync } from 'node:fs';
import type { Plugin, UserConfig } from 'vite';
import { silicaAppFiles } from './app-files.ts';
import { type BootOptions, silicaBoot, silicaVersion } from './boot.ts';
import { silicaBootLoader } from './boot-loader.ts';
import { silicaJapaneseFonts } from './japanese-fonts.ts';
import { silicaMacros } from './macros.ts';
import { scanEntries, silicaUnlistedPackages } from './packages.ts';
import { sessionWasmPath } from './sessionWasm.ts';

export type { BootColor, BootIcon, BootOptions } from './boot.ts';

export interface SilicaOptions {
  // 起動画面 (#13).
  readonly boot?: BootOptions;
  // 起動画面を置き換えるスプラッシュ画面のモジュール (製品のルートからのパス).
  // デフォルトエクスポートは `silica` の `Splash` を実装する Web コンポーネントである.
  readonly splash?: string;
  // S2 スタイルマクロを使用し, TS ソースとして配布されるパッケージの名前.
  // 開発サーバはそれらがインポートするモジュールを事前バンドルする.
  // ある依存関係で問題が起きた場合は, `'<package> > <dependency>'` の形式で `optimizeDeps.include` に追加するか, `optimizeDeps.exclude` で除外する.
  readonly packages?: readonly string[];
}

// S2 の CSS はコンポーネントの間で重なりが多いので, 分けずに1つにまとめた方が小さくなる.
const s2Styles = {
  name: 's2-styles',
  test: /macro-(.*)\.css$|@react-spectrum[\\/]s2[\\/].*\.css$/,
};

export default function silica(options: SilicaOptions = {}): Plugin[] {
  const packages = options.packages ?? [];
  return [
    ...silicaMacros(packages),
    silicaUnlistedPackages(packages),
    silicaJapaneseFonts(),
    silicaConfig(packages),
    ...silicaBoot(options.boot),
    silicaBootLoader(options.splash),
    silicaAppFiles(),
  ];
}

// 使う側の設定に混ぜる値. 使う側が指定しているものは, そちらを優先する.
function silicaConfig(packages: readonly string[]): Plugin {
  return {
    name: 'silica:config',
    config(config) {
      const build: NonNullable<UserConfig['build']> = {};
      if (config.build?.target === undefined) build.target = 'esnext';
      if (canAddGroup(config)) {
        // Vite は配列を使う側の後ろに繋ぐ. 同じ優先度なら前の group が勝つので, 使う側の分け方が優先される.
        build.rolldownOptions = { output: { codeSplitting: { groups: [s2Styles] } } };
      }
      const define: Record<string, string> = { __SILICA_VERSION__: JSON.stringify(silicaVersion()) };
      const size = sessionWasmSize();
      if (size !== undefined) define['__SILICA_SESSION_WASM_SIZE__'] = JSON.stringify(size);
      return {
        optimizeDeps: {
          entries: scanEntries(packages, config),
          exclude: [
            // silica はソースのまま配る. 事前の束ねに入れず, 使う側のソースと同じく変換する (マクロと define を効かせる).
            'silica',
            ...packages,
            // マクロのサブパス. 事前の束ねの前の走査はプラグインの変換を通さないので, 普通の import として解決しようとして失敗する.
            '@react-spectrum/s2/style',
          ],
          // Vite は node_modules 内の除外されたパッケージの依存関係を探索せず, そのまま配信する.
          // React と S2 の一部の依存関係は CommonJS であり, ブラウザはインポートできないため, silica がインポートするものをここに記載する.
          // `react` 自体は React プラグインによって追加される.
          include: [
            '@react-spectrum/s2',
            '@react-spectrum/s2/icons/AlertTriangle',
            '@react-spectrum/s2/icons/Close',
            '@react-spectrum/s2/illustrations/linear/Apps',
            '@internationalized/string',
            'react-dom/client',
          ],
        },
        define,
        build,
      };
    },
  };
}

// 出力が複数, 分けない指定, 同じ名前の group が既にある時は足さない.
function canAddGroup(config: UserConfig): boolean {
  const output = config.build?.rolldownOptions?.output;
  if (Array.isArray(output)) return false;
  const codeSplitting = output?.codeSplitting;
  if (codeSplitting === false) return false;
  if (typeof codeSplitting !== 'object') return true;
  return !(codeSplitting.groups ?? []).some((group) => group.name === s2Styles.name);
}

// 展開した後のセッションの wasm の大きさ. src/session/wasm.ts が読み, 読み込みの進捗の割合に使う (#13 の項目 2).
// wasm がまだ無い (ビルドしていない) 時は埋めない.
function sessionWasmSize(): number | undefined {
  return statSync(sessionWasmPath, { throwIfNoEntry: false })?.size;
}
