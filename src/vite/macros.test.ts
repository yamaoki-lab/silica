import { fileURLToPath } from 'node:url';
import macros from 'unplugin-parcel-macros';
import { describe, expect, test } from 'vitest';
import { handledHooks, isMacroTarget, silicaMacros } from './macros.ts';

describe('isMacroTarget', () => {
  test.each([
    ['/app/src/main.tsx', true],
    ['/app/node_modules/silica/src/view/Desktop.tsx', true],
    ['/app/node_modules/.pnpm/silica@file+silica.tgz/node_modules/silica/src/index.ts', true],
    ['/app/node_modules/react/index.js', false],
    ['/app/node_modules/silica-extra/src/index.ts', false],
    ['/app/node_modules/silica/node_modules/react/index.js', false],
    ['/app/node_modules/@demo/pane/src/index.ts', true],
    ['/app/node_modules/@demo/pane-extra/src/index.ts', false],
    ['/app/src/style.css', false],
    ['/app/src/main.tsx?import', false],
  ])('%s → %s', (id, expected) => {
    expect(isMacroTarget(id, ['@demo/pane'])).toBe(expected);
  });
});

test('元のプラグインのフックは, 全て載せ替えている', () => {
  const raws = [macros.raw(undefined, { framework: 'vite' })].flat();
  for (const raw of raws) {
    expect(handledHooks).toEqual(expect.arrayContaining(Object.keys(raw)));
  }
});

test('開発サーバが ?v= を付与したファイル内のマクロを展開する', async () => {
  const transform = silicaMacros([])[0]?.transform;
  if (typeof transform !== 'function') throw new Error('マクロプラグインに transform フックがありません');
  const id = `${fileURLToPath(new URL('../../node_modules/silica/src/a.ts', import.meta.url))}?v=0123abcd`;
  const code = "import { style } from '@react-spectrum/s2/style' with { type: 'macro' };\nexport const a = style({ margin: 8 });";
  const result: unknown = await Reflect.apply(transform, { addWatchFile: () => {} }, [code, id]);
  expect(result).toHaveProperty('code', expect.not.stringContaining('@react-spectrum/s2/style'));
});
