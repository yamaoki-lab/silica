import { expect, test, vi } from 'vitest';
import { createAppStorage, type StorageBackend, type StorageValue } from './appStorage.ts';

function storageView() {
  const localStorage: Storage = {
    length: 0,
    clear: vi.fn(),
    getItem: vi.fn(() => null),
    key: vi.fn(() => null),
    removeItem: vi.fn(),
    setItem: vi.fn(),
  };
  return Object.assign(new EventTarget(), { localStorage });
}

function memoryBackend() {
  const values = new Map<string, StorageValue>();
  const subscribe = vi.fn<StorageBackend['subscribe']>(() => () => {});
  const backend: StorageBackend = {
    async read(key) {
      return values.get(key);
    },
    async write(key, value) {
      values.set(key, value);
    },
    async remove(key) {
      values.delete(key);
    },
    subscribe,
  };
  return { backend, values, subscribe };
}

test('ID が別の ID の先頭部分と一致していても, 各アプリケーションは自身のキーにのみアクセスできる', async () => {
  const { backend, values, subscribe } = memoryBackend();
  const backends = { device: backend, user: backend };
  const map = createAppStorage('yamaoki.map', storageView(), backends);
  const editor = createAppStorage('yamaoki.map.editor', storageView(), backends);
  const internal = createAppStorage('silica.internal.windows', storageView(), backends);

  await map.device.write('editor.theme', 'map');
  await editor.device.write('theme', 'editor');
  await internal.device.write('theme', 'internal');
  expect(await map.device.read('editor.theme')).toBe('map');
  expect(await editor.device.read('theme')).toBe('editor');
  expect(await internal.device.read('theme')).toBe('internal');

  const listener = vi.fn();
  editor.device.subscribe('theme', listener);
  expect(subscribe).toHaveBeenCalledWith('silica/device/yamaoki.map.editor/theme', listener);
  await editor.device.remove('theme');
  expect(await map.device.read('editor.theme')).toBe('map');
  expect(values.has('silica/device/yamaoki.map.editor/theme')).toBe(false);
});

test('同じバックエンドを使用していても, 端末スコープとユーザスコープは分離されたまま保たれる', async () => {
  const { backend, values } = memoryBackend();
  const storage = createAppStorage('yamaoki.map', storageView(), { device: backend, user: backend });
  await storage.device.write('zoom', 2);
  await storage.user.write('zoom', 8);
  expect(await storage.device.read('zoom')).toBe(2);
  expect(await storage.user.read('zoom')).toBe(8);
  expect([...values]).toEqual([
    ['silica/device/yamaoki.map/zoom', 2],
    ['silica/user/yamaoki.map/zoom', 8],
  ]);
});

test.each([[NaN], [Infinity], [{ size: [1, -Infinity] }]])('%j は拒否され, 保存されている値が維持される', async (value) => {
  const { backend } = memoryBackend();
  const { device } = createAppStorage('yamaoki.map', storageView(), { device: backend });
  await device.write('size', 17);
  await expect(device.write('size', value)).rejects.toThrow('size');
  expect(await device.read('size')).toBe(17);
});

test('どちらのスコープも既定では localStorage を使用し, それぞれ個別に置き換えられる', async () => {
  const view = storageView();
  const storage = createAppStorage('yamaoki.map', view);
  await storage.device.write('zoom', 5);
  await storage.user.write('zoom', null);
  expect(vi.mocked(view.localStorage.setItem).mock.calls).toEqual([
    ['silica/device/yamaoki.map/zoom', '5'],
    ['silica/user/yamaoki.map/zoom', 'null'],
  ]);

  const { backend, values } = memoryBackend();
  const overridden = createAppStorage('yamaoki.map', view, { user: backend });
  await overridden.device.write('zoom', 2);
  await overridden.user.write('zoom', 8);
  expect(view.localStorage.setItem).toHaveBeenLastCalledWith('silica/device/yamaoki.map/zoom', '2');
  expect(values.get('silica/user/yamaoki.map/zoom')).toBe(8);
});

test('別のアプリケーションのキーにアクセスできる可能性のある ID は拒否される', () => {
  expect(() => createAppStorage('yamaoki.map/editor', storageView())).toThrow('無効なアプリケーション ID');
  expect(() => createAppStorage('yamaoki.map\n', storageView())).toThrow('無効なアプリケーション ID');
});

test('interface で宣言された設定は保存でき, JSON で保持できない値は型エラーになる', async () => {
  interface Settings {
    theme: string;
    zoom?: number;
    recent: { title: string }[];
  }
  const settings: Settings = { theme: 'dark', recent: [{ title: 'Map' }] };
  const { device } = createAppStorage('yamaoki.map', storageView(), { device: memoryBackend().backend });
  await device.write('settings', settings);
  expect((await device.read('settings')) as Settings | undefined).toEqual(settings);

  // これは型を検証するためだけのものであり, 呼び出されることはない.
  void (() => {
    // @ts-expect-error Date は文字列として読み戻されてしまう.
    void device.write('date', new Date());
    // @ts-expect-error Map は空のオブジェクトになってしまう.
    void device.write('map', new Map([['a', 1]]));
    // @ts-expect-error JSON には undefined がない.
    void device.write('undefined', undefined);
    // @ts-expect-error 関数は欠落してしまう.
    void device.write('function', { open() {} });
  });
});
