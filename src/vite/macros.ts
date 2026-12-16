// S2 の style マクロのプラグイン (unplugin-parcel-macros) を, node_modules の中の silica にも効かせる.
// 元のプラグインは node_modules の中のファイルを決め打ちで飛ばし, 設定では変えられない.
// silica はソースのまま配るので, そのままでは使う側のビルドが silica のソースで止まる (#9 の項目 10).
// そこでフックを取り出し, 変換の前の振り分けだけを変えたプラグインに載せ替える.
import macros from 'unplugin-parcel-macros';
import type { Plugin } from 'vite';
import { isSourcePackage, packageNameOf } from './packages.ts';

// 載せ替えるフック. 元のプラグインがこれ以外を持つようになったら, テストで気づけるようにする.
export const handledHooks = [
  'name',
  'enforce',
  'transformInclude',
  'transform',
  'resolveId',
  'loadInclude',
  'load',
  'watchChange',
] as const;

// 元のプラグインと同様に, JS と TS のファイルのみを対象とする. node_modules 内では, silica と指定されたパッケージのファイルのみを対象とする.
export function isMacroTarget(id: string, packages: readonly string[]): boolean {
  if (!/\.(js|jsx|ts|tsx)$/.test(id)) return false;
  const name = packageNameOf(id);
  return name === undefined || isSourcePackage(name, packages);
}

export function silicaMacros(packages: readonly string[]): Plugin[] {
  // unplugin が Vite 向けにするのは, transformInclude と loadInclude を前の振り分けにすることだけ.
  // 同じことを, transformInclude を isMacroTarget に替えて行う.
  // フックは unplugin の文脈の型で書かれているが, Vite の文脈で呼ばれる前提のものなので, そのまま this を渡す.
  return [macros.raw(undefined, { framework: 'vite' })].flat().map(
    ({ name, enforce, transform, resolveId, loadInclude, load, watchChange }): Plugin => ({
      name: `silica:${name}`,
      enforce,
      transform:
        transform &&
        function (code, id) {
          // 開発サーバは node_modules 内の .ts と .js ファイルに `?v=` を付与する. プラグインは拡張子から言語を判別する.
          const path = id.replace(/\?v=[\w.-]+$/, '');
          if (!isMacroTarget(path, packages)) return null;
          return Reflect.apply(transform, this, [code, path]);
        },
      resolveId:
        resolveId &&
        function (...args) {
          return Reflect.apply(resolveId, this, args);
        },
      load:
        load &&
        function (id) {
          if (loadInclude && !loadInclude(id)) return null;
          return Reflect.apply(load, this, [id]);
        },
      watchChange:
        watchChange &&
        function (...args) {
          return Reflect.apply(watchChange, this, args);
        },
    }),
  );
}
