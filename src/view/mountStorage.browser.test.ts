import { afterEach, expect, test, vi } from 'vitest';
import { defineAppStart, type AppDeclaration } from './app.ts';
import type { AppStorage, StorageBackend, StorageValue } from './appStorage.ts';
import { mount } from './mount.tsx';

// 各テストで mount を 1 度ずつ呼び出すため, 1 回しか呼び出しを許可しないチェックは無効化している.
vi.mock(import('./launch.ts'), async (importOriginal) => ({ ...(await importOriginal()), claimPage: () => {} }));

const editorId = 'yamaoki.map';
const viewerId = 'yamaoki.map.viewer';
const key = 'theme';
const scopes = ['device', 'user'] as const;

afterEach(() => {
  document.body.replaceChildren();
  for (const scope of scopes) {
    for (const id of [editorId, viewerId]) window.localStorage.removeItem(`silica/${scope}/${id}/${key}`);
  }
});

test.for(scopes)('mount は %s スコープには指定されたバックエンドを使用し, もう一方のスコープには localStorage を使用する', async (providedScope) => {
  const defaultScope = providedScope === 'device' ? 'user' : 'device';
  const values = new Map<string, StorageValue>();
  const backend: StorageBackend = {
    read: async (id) => values.get(id),
    write: async (id, value) => { values.set(id, value); },
    remove: async (id) => { values.delete(id); },
    subscribe: () => () => {},
  };
  const started = new Map<string, AppStorage>();
  function declaration(id: string): AppDeclaration {
    const start = defineAppStart(({ storage }) => {
      started.set(id, storage);
      return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null };
    });
    return { id, name: id, load: async () => ({ default: start }) };
  }

  await mount(document.body.appendChild(document.createElement('div')), {
    apps: [editorId, viewerId].map((id) => ({ app: declaration(id), autostart: true })),
    storage: { [providedScope]: backend },
  });
  await expect.poll(() => started.size).toBe(2);
  const editor = started.get(editorId)!;
  const viewer = started.get(viewerId)!;

  await editor[providedScope].write(key, 'editor override');
  await editor[defaultScope].write(key, 'editor local');
  expect(await viewer[providedScope].read(key)).toBeUndefined();
  expect(await viewer[defaultScope].read(key)).toBeUndefined();

  await viewer[providedScope].write(key, 'viewer override');
  await viewer[defaultScope].write(key, 'viewer local');
  expect(await editor[providedScope].read(key)).toBe('editor override');
  expect(await editor[defaultScope].read(key)).toBe('editor local');
  expect(values).toEqual(new Map([
    [`silica/${providedScope}/${editorId}/${key}`, 'editor override'],
    [`silica/${providedScope}/${viewerId}/${key}`, 'viewer override'],
  ]));
  expect(window.localStorage.getItem(`silica/${defaultScope}/${editorId}/${key}`)).toBe('"editor local"');
  expect(window.localStorage.getItem(`silica/${defaultScope}/${viewerId}/${key}`)).toBe('"viewer local"');
  expect(window.localStorage.getItem(`silica/${providedScope}/${editorId}/${key}`)).toBeNull();
});
