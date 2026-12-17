import { expect, test, vi } from 'vitest';
import { createLocalStorageBackend } from './localStorageBackend.ts';

function createStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, item) => void values.set(key, item),
  };
}

class StorageView extends EventTarget {
  readonly localStorage = createStorage();

  emitStorage(key: string | null, newValue: string | null, storageArea = this.localStorage) {
    this.dispatchEvent(Object.assign(new Event('storage'), { key, newValue, storageArea }));
  }
}

test('保存された JSON を読み戻し, 保存された null と値が存在しない場合を区別する', async () => {
  const view = new StorageView();
  const backend = createLocalStorageBackend(view);
  const value = { position: [4, 5], enabled: false, label: 'Map', previous: null };
  expect(await backend.read('settings')).toBeUndefined();
  await backend.write('settings', value);
  expect(view.localStorage.getItem('settings')).toBe(JSON.stringify(value));
  expect(await backend.read('settings')).toEqual(value);
  await backend.write('settings', null);
  expect(await backend.read('settings')).toBeNull();
  await backend.remove('settings');
  expect(await backend.read('settings')).toBeUndefined();
});

test('同じタブ内の変更を, 購読中のキーに対してのみ配信する', async () => {
  const view = new StorageView();
  const reader = createLocalStorageBackend(view);
  const writer = createLocalStorageBackend(view);
  const listener = vi.fn();
  const stop = reader.subscribe('settings', listener);

  await writer.write('other', true);
  await Promise.all([
    writer.write('settings', 1),
    writer.write('settings', 1),
    writer.write('settings', 2),
  ]);
  expect(await reader.read('settings')).toBe(2);
  await writer.remove('settings');
  await writer.remove('settings');
  stop();
  await writer.write('settings', 3);
  expect(listener.mock.calls).toEqual([[1], [2], [undefined]]);
});

test('別のタブでの書き込み, 削除, および全消去を配信する', () => {
  const view = new StorageView();
  const backend = createLocalStorageBackend(view);
  const listener = vi.fn();
  const stop = backend.subscribe('settings', listener);
  const other = vi.fn();
  backend.subscribe('other', other);

  view.emitStorage('irrelevant', '1');
  view.emitStorage('settings', '1', createStorage());
  view.emitStorage('settings', 'null');
  view.emitStorage('settings', null);
  view.emitStorage(null, null);
  expect(listener.mock.calls).toEqual([[null], [undefined], [undefined]]);
  expect(other.mock.calls).toEqual([[undefined]]);

  stop();
  view.emitStorage('settings', '3');
  view.emitStorage(null, null);
  expect(listener).toHaveBeenCalledTimes(3);
});

test('JSON として読み取れない値を報告し, 値が存在しないものとして扱う', async () => {
  const view = new StorageView();
  const report = vi.fn();
  const backend = createLocalStorageBackend(view, report);
  view.localStorage.setItem('settings', '{');
  expect(await backend.read('settings')).toBeUndefined();

  const listener = vi.fn();
  backend.subscribe('settings', listener);
  view.emitStorage('settings', '{');
  expect(listener).toHaveBeenCalledExactlyOnceWith(undefined);
  expect(report.mock.calls).toEqual([
    [expect.stringContaining('settings'), expect.any(SyntaxError)],
    [expect.stringContaining('settings'), expect.any(SyntaxError)],
  ]);
});

test('値を書き込めない場合は拒否し, 購読者には通知しない', async () => {
  const view = new StorageView();
  const backend = createLocalStorageBackend(view);
  const listener = vi.fn();
  backend.subscribe('settings', listener);
  const error = new DOMException('Storage quota exceeded', 'QuotaExceededError');
  vi.spyOn(view.localStorage, 'setItem').mockImplementation(() => {
    throw error;
  });
  await expect(backend.write('settings', 1)).rejects.toBe(error);
  expect(listener).not.toHaveBeenCalled();
});

test('ブラウザが localStorage を許可していない場合は拒否する', async () => {
  const error = new DOMException('Storage access denied', 'SecurityError');
  const view = new StorageView();
  Object.defineProperty(view, 'localStorage', {
    get() {
      throw error;
    },
  });
  const backend = createLocalStorageBackend(view);
  await expect(backend.read('settings')).rejects.toBe(error);
  await expect(backend.write('settings', 1)).rejects.toBe(error);
  await expect(backend.remove('settings')).rejects.toBe(error);
});
