import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { WindowStore } from '../agate/store.ts';
import { loadSession } from '../session/index.ts';
import type { WindowContent, WindowId } from './app.ts';
import { followFrontWindow } from './frontWindow.ts';
import { followSession } from './launch.ts';

const wasm = readFileSync(new URL('../session/session.wasm', import.meta.url));

async function desktop() {
  const applicationId = 'yamaoki.test.front';
  const session = await loadSession(new Response(wasm), { applications: [{ id: applicationId, singleInstance: false }] });
  const store = new WindowStore<WindowId>({ width: 1280, height: 720 });
  followSession(session, store, new Map<WindowId, string>(), new Map<WindowId, WindowContent>());
  const front = followFrontWindow(session, store);
  const opened = session.send({ body: { $case: 'openApplication', value: { applicationId, newInstance: false } } });
  if (opened.body?.$case !== 'openApplicationResult') throw new Error('アプリケーションが開きませんでした');
  const { instanceId } = opened.body.value;
  const open = (title: string) => {
    const response = session.send({ body: { $case: 'openWindow', value: { instanceId, title, attributes: undefined } } });
    if (response.body?.$case !== 'openWindowResult') throw new Error('ウインドウが開きませんでした');
    return response.body.value.windowId as WindowId;
  };
  const close = (windowId: WindowId) => session.send({ body: { $case: 'closeWindow', value: { windowId } } });
  const topmost = () => [...store.entries()].sort((a, b) => b.zIndex - a.zIndex)[0]?.id;
  return { front, open, close, topmost };
}

test('開いたウインドウまたは要求されたウインドウが, 前面のウインドウになり最も上に来る', async () => {
  const { front, open, topmost } = await desktop();
  expect(front.get()).toBeUndefined();
  const first = open('1');
  const second = open('2');
  expect([front.get(), topmost()]).toEqual([second, second]);
  front.request(first);
  expect([front.get(), topmost()]).toEqual([first, first]);
});

test('前面のウインドウが閉じると, その前に前面だったウインドウが代わりになる', async () => {
  const { front, open, close, topmost } = await desktop();
  const [first, second, third] = [open('1'), open('2'), open('3')];
  front.request(first);
  close(first);
  expect([front.get(), topmost()]).toEqual([third, third]);
  close(third);
  close(second);
  expect(front.get()).toBeUndefined();
});

test('前面のウインドウが変わった時だけリスナに知らせる', async () => {
  const { front, open } = await desktop();
  const first = open('1');
  open('2');
  const listener = vi.fn();
  const stop = front.subscribe(listener);
  front.request(first);
  front.request(first);
  expect(listener).toHaveBeenCalledOnce();
  stop();
  open('3');
  expect(listener).toHaveBeenCalledOnce();
});

test('セッションが拒否した時は変わらない', async () => {
  const { front, open, close } = await desktop();
  const [first, second] = [open('1'), open('2')];
  close(first);
  front.request(first);
  expect(front.get()).toBe(second);
});
