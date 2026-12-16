import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { WindowStore } from '../agate/store.ts';
import { loadSession } from '../session/index.ts';
import { defineAppStart, type AppDeclaration, type AppStart, type WindowContent, type WindowId } from './app.ts';
import { claimPage, followSession, launch, toApplications, toLaunchEntries } from './launch.ts';

const wasm = readFileSync(new URL('../session/session.wasm', import.meta.url));

const defaultHandlers = { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null };
const declare = (id: string, start: AppStart = defineAppStart(() => defaultHandlers)): AppDeclaration => ({
  id,
  name: id,
  load: async () => ({ default: start }),
});

async function desktop(apps: AppDeclaration[]) {
  const session = await loadSession(new Response(wasm), { applications: toApplications(toLaunchEntries(apps)) });
  const store = new WindowStore<WindowId>({ width: 1280, height: 720 });
  const titles = new Map<WindowId, string>();
  const contents = new Map<WindowId, WindowContent>();
  followSession(session, store, titles, contents);
  return { session, store, titles, contents };
}

test('宣言そのものは自動起動しない組にし, 組はそのまま使う', () => {
  const hello = declare('yamaoki.example.hello');
  const editor = declare('yamaoki.example.editor');
  expect(toLaunchEntries([hello, { app: editor, autostart: true }, { app: hello }])).toEqual([
    { app: hello, autostart: false },
    { app: editor, autostart: true },
    { app: hello, autostart: false },
  ]);
});

test('mount は1つのページで1回だけ', () => {
  claimPage();
  expect(() => claimPage()).toThrow('1回だけ');
});

describe('launch', () => {
  test('起動関数が開いたウインドウのタイトルと中身を保持する', async () => {
    let opened: WindowId | undefined;
    const content = () => {};
    const hello = declare(
      'yamaoki.example.hello',
      defineAppStart(({ openWindow }) => {
        opened = openWindow({ title: 'こんにちは', content });
        return defaultHandlers;
      }),
    );
    const { session, store, titles, contents } = await desktop([hello]);
    await launch(session, hello, contents);
    expect(opened).toBeDefined();
    expect(store.entries().map((entry) => entry.id)).toEqual([opened]);
    expect(titles.get(opened!)).toBe('こんにちは');
    expect(contents.get(opened!)).toBe(content);
  });

  test('閉じたウインドウはストアから消し, タイトルと中身を捨てる', async () => {
    let close: (() => void) | undefined;
    const hello = declare(
      'yamaoki.example.hello',
      defineAppStart(({ openWindow, closeWindow }) => {
        const opened = openWindow({ title: 'こんにちは', content: () => {} });
        close = () => closeWindow(opened);
        return defaultHandlers;
      }),
    );
    const { session, store, titles, contents } = await desktop([hello]);
    await launch(session, hello, contents);
    close!();
    expect(close).toThrow('閉じませんでした');
    expect(store.entries()).toEqual([]);
    expect(titles.size).toBe(0);
    expect(contents.size).toBe(0);
  });

  test('起動の失敗は例外にせず, 報告に渡す', async () => {
    const broken: AppDeclaration = { id: 'yamaoki.example.broken', name: 'broken', load: () => Promise.reject(new Error('読めない')) };
    const { session, contents } = await desktop([broken]);
    const report = vi.fn();
    await expect(launch(session, broken, contents, report)).resolves.toBeUndefined();
    expect(report).toHaveBeenCalledWith('アプリケーション yamaoki.example.broken を起動できなかった', new Error('読めない'));
  });

  test('非同期の起動関数の拒否も, 起動の失敗として報告に渡す', async () => {
    const failing = declare(
      'yamaoki.example.async',
      defineAppStart(async () => {
        await Promise.resolve();
        throw new Error('設定を読めない');
      }),
    );
    const { session, contents } = await desktop([failing]);
    const report = vi.fn();
    await launch(session, failing, contents, report);
    expect(report).toHaveBeenCalledWith('アプリケーション yamaoki.example.async を起動できなかった', new Error('設定を読めない'));
  });

  test('登録していないアプリケーションは, 起動の失敗として報告に渡す', async () => {
    const { session, contents } = await desktop([]);
    const report = vi.fn();
    await launch(session, declare('yamaoki.example.hello'), contents, report);
    expect(report).toHaveBeenCalledOnce();
  });
});

describe('登録', () => {
  test.for([
    ['形の誤った id', [declare('hello')]],
    ['重複した id', [declare('yamaoki.example.hello'), declare('yamaoki.example.hello')]],
  ] as const)('%s は登録を断る', async ([, apps]) => {
    await expect(desktop([...apps])).rejects.toThrow('アプリケーションを登録できなかった');
  });
});
