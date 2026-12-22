import { expectTypeOf, test } from 'vitest';
import { defineAppStart, type AppStart } from './app.ts';

const defaults = { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null };

test('defineAppStart は同期および非同期のどちらの起動関数に対しても AppStart を返す', () => {
  expectTypeOf(defineAppStart(() => defaults)).toEqualTypeOf<AppStart>();
  expectTypeOf(defineAppStart(async ({ openWindow, closeWindow }) => {
    closeWindow(openWindow({ title: 'Test', content: () => {} }));
    return {
      open: () => false,
      shouldTerminateAfterLastWindowClosed: () => true,
      cleanup: async () => {},
    };
  })).toEqualTypeOf<AppStart>();
});

test('defineAppStart は項目の欠落, 名前の綴り誤り, および誤った戻り値を型チェック時に拒否する', () => {
  // @ts-expect-error 項目が欠落している.
  defineAppStart(() => ({ open: null, cleanup: null }));
  // @ts-expect-error 項目が欠落している.
  defineAppStart(async () => ({ open: null, cleanup: null }));
  // @ts-expect-error 項目の名前の綴りが誤っている.
  defineAppStart(() => ({ open: null, shouldTerminateAfterLastWindowClose: null, cleanup: null }));
  // @ts-expect-error 項目の名前の綴りが誤っている.
  defineAppStart(async () => ({ open: null, shouldTerminateAfterLastWindowClose: null, cleanup: null }));
  // @ts-expect-error 起動関数は項目を返さなければならない.
  defineAppStart(() => {});
  // @ts-expect-error 起動関数は項目を返さなければならない.
  defineAppStart(async () => {});
  // @ts-expect-error undefined には項目が含まれていない.
  defineAppStart(() => undefined);
  // @ts-expect-error 非同期関数についても同様である.
  defineAppStart(async () => undefined);
  // @ts-expect-error すべての項目が揃っていても, 未知の項目は拒否される.
  defineAppStart(() => ({ ...defaults, menu: null }));
  // @ts-expect-error 非同期関数でも未知の項目は拒否される.
  defineAppStart(async () => ({ ...defaults, menu: null }));
  // @ts-expect-error open は同期的に結果を返さなければならない.
  defineAppStart(() => ({ ...defaults, open: async () => false }));
  // @ts-expect-error shouldTerminateAfterLastWindowClosed は同期的に結果を返さなければならない.
  defineAppStart(() => ({ ...defaults, shouldTerminateAfterLastWindowClosed: async () => false }));

  // @ts-expect-error 正しい形式の関数であっても defineAppStart でラップする必要がある.
  const sync: AppStart = () => defaults;
  // @ts-expect-error 正しい形式の非同期関数についても同様である.
  const asyncStart: AppStart = async () => defaults;
  expectTypeOf(sync).toEqualTypeOf(asyncStart);
});
