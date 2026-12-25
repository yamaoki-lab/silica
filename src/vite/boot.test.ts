import { describe, expect, test } from 'vitest';
import { type BootOptions, bootElement, bootStyles } from './boot.ts';

const styleOf = (options: BootOptions) => bootStyles(options).map(({ children }) => children).join('');
const htmlOf = (options: BootOptions) => String(bootElement(options).children);

describe('bootStyles', () => {
  test('デフォルトでは OS のスキームに従い S2 の色を使用する', () => {
    const style = styleOf({});
    expect(style).toContain('color-scheme:light dark');
    expect(style).toContain('background:light-dark(#ffffff,#111111)');
    expect(style).toContain('background:light-dark(#3b63fb,#4069fd)');
  });

  test('light と dark を指定した色は, 外観に合わせて切り替える', () => {
    const style = styleOf({ background: { light: '#fff', dark: '#000' }, accent: { light: '#0097d4', dark: '#33b5e5' } });
    expect(style).toContain('background:light-dark(#fff,#000)');
    // バーのみ. ボタンの文字は白.
    expect(style.match(/background:light-dark\(#0097d4,#33b5e5\)/g)).toHaveLength(1);
    expect(style).toContain('color:white;background:light-dark(#3b63fb,#345bf8)');
  });

  test('外観を固定すると, 1色ずつの指定がそのまま効く', () => {
    const style = styleOf({ scheme: 'dark', background: '#000', accent: '#0097d4' });
    expect(style).toContain('color-scheme:dark');
    expect(style).toContain('background:#000');
    expect(style).toContain('background:#0097d4');
  });

  test('宣言や規則を閉じる文字を含む色は拒否する', () => {
    expect(() => bootStyles({ background: 'red;color:blue' })).toThrow();
    expect(() => bootStyles({ background: { light: '#fff', dark: '}' } })).toThrow();
    expect(() => bootStyles({ accent: '' })).toThrow();
  });
});

describe('bootElement', () => {
  test('デフォルトではバーの上に何も表示されない', () => {
    expect(htmlOf({})).toMatch(/^<p role="progressbar"/);
  });

  test('バーの上にアイコンと名前を表示する', () => {
    const html = htmlOf({ icon: './icon.svg', name: '<A & B>' });
    expect(html).toMatch(/^<div class="head"><img src="\.\/icon\.svg\?no-inline"[^>]*><b>&lt;A &amp; B><\/b><\/div>/);
  });

  test('高さまたは面積が指定されない限りアイコンの高さは 72 px になる', () => {
    expect(styleOf({ icon: './icon.svg' })).toContain('height:72px');
    expect(styleOf({ icon: { src: './icon.svg', height: 96 } })).toContain('height:96px');
    expect(styleOf({ icon: { src: './icon.svg', area: true } })).toContain('height:72px');
    expect(styleOf({ icon: { src: './icon.svg', area: 10_000 } })).toContain('height:100px');
    expect(() => styleOf({ icon: { src: './icon.svg', height: 0 } })).toThrow();
  });
});
