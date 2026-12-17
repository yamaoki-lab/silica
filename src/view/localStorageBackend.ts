import type { StorageBackend, StorageValue } from './appStorage.ts';

export type StorageWindow = Pick<Window, 'localStorage' | 'addEventListener' | 'removeEventListener'>;

// storage イベントは他のタブにしか届かない.
// このタブでの変更はここで配信する.
const localChanges = new WeakMap<StorageWindow, EventTarget>();

export function createLocalStorageBackend(
  view: StorageWindow,
  report: (message: string, error: unknown) => void = console.warn,
): StorageBackend {
  const changes = localChanges.get(view) ?? new EventTarget();
  localChanges.set(view, changes);

  function decode(key: string, raw: string | null): StorageValue | undefined {
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw) as StorageValue;
    } catch (error) {
      report(`localStorage のキー "${key}" の値が有効な JSON ではありません`, error);
      return undefined;
    }
  }

  return {
    async read(key) {
      return decode(key, view.localStorage.getItem(key));
    },
    async write(key, value) {
      const storage = view.localStorage;
      const raw = JSON.stringify(value);
      const previous = storage.getItem(key);
      storage.setItem(key, raw);
      if (previous !== raw) changes.dispatchEvent(new CustomEvent(key, { detail: raw }));
    },
    async remove(key) {
      const storage = view.localStorage;
      const previous = storage.getItem(key);
      storage.removeItem(key);
      if (previous !== null) changes.dispatchEvent(new CustomEvent(key, { detail: null }));
    },
    subscribe(key, listener) {
      const onLocalChange = (event: Event) => {
        listener(decode(key, (event as CustomEvent<string | null>).detail));
      };
      const onStorage = (event: StorageEvent) => {
        if ((event.key === key || event.key === null) && event.storageArea === view.localStorage) {
          listener(decode(key, event.newValue));
        }
      };
      changes.addEventListener(key, onLocalChange);
      view.addEventListener('storage', onStorage);
      return () => {
        changes.removeEventListener(key, onLocalChange);
        view.removeEventListener('storage', onStorage);
      };
    },
  };
}
