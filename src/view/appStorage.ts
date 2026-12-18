// アプリケーションの設定を保存するストレージ.
// この端末とユーザの 2 つのスコープを持つ.
// キーは silica/<device or user>/<application ID>/<key> の形式をとる.
// この形式が変わると, すでに保存されている設定が失われる.
import { createLocalStorageBackend, type StorageWindow } from './localStorageBackend.ts';

export type StorageValue =
  | null
  | boolean
  | number
  | string
  | readonly StorageValue[]
  | { readonly [key: string]: StorageValue };

export interface StorageBackend {
  // 値が存在しない場合は undefined.
  // null は保存された値であることを表す.
  read(key: string): Promise<StorageValue | undefined>;
  write(key: string, value: StorageValue): Promise<void>;
  remove(key: string): Promise<void>;
  // 値の変更を購読する.
  // 返される関数を呼び出すと購読を停止する.
  subscribe(key: string, listener: (value: StorageValue | undefined) => void): () => void;
}

export interface StorageBackends {
  readonly device: StorageBackend;
  readonly user: StorageBackend;
}

// JSON として保存可能な場合の T.
// interface で宣言されたオブジェクトはインデックスシグネチャを持たず StorageValue に代入できないため, 代わりにそのプロパティを検証する.
export type Storable<T> = T extends StorageValue
  ? T
  : T extends (...args: never) => unknown
    ? never
    : T extends object
      ? { [K in keyof T]: Storable<T[K]> }
      : never;

// アプリケーションに渡されるストレージ.
// アプリケーションは自身のキーにのみアクセスできる.
export interface ScopedStorage extends Omit<StorageBackend, 'write'> {
  write<T>(key: string, value: T & Storable<T>): Promise<void>;
}

export interface AppStorage {
  readonly device: ScopedStorage;
  readonly user: ScopedStorage;
}

// JSON は NaN と Infinity を null に変換してしまうが, null はアプリケーション自身が保存できる値でもある.
// `number` 型にはこれらが含まれるため, すべてのバックエンドに対してここで検証する.
function hasOnlyFiniteNumbers(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value !== 'object' || value === null || Object.values(value).every(hasOnlyFiniteNumbers);
}

function scope(backend: StorageBackend, prefix: string): ScopedStorage {
  return {
    read: (key) => backend.read(prefix + key),
    async write(key, value) {
      if (!hasOnlyFiniteNumbers(value)) throw new Error(`設定 "${key}" の値に NaN または Infinity が含まれています`);
      await backend.write(prefix + key, value as StorageValue);
    },
    remove: (key) => backend.remove(prefix + key),
    subscribe: (key, listener) => backend.subscribe(prefix + key, listener),
  };
}

export function createAppStorage(
  applicationId: string,
  view: StorageWindow,
  backends: Partial<StorageBackends> = {},
): AppStorage {
  const segments = applicationId.split('.');
  if (segments.length < 2 || segments.some((segment) => segment === '' || /[^a-z0-9-]/.test(segment))) {
    throw new Error(`無効なアプリケーション ID です: ${applicationId}`);
  }
  return {
    device: scope(backends.device ?? createLocalStorageBackend(view), `silica/device/${applicationId}/`),
    user: scope(backends.user ?? createLocalStorageBackend(view), `silica/user/${applicationId}/`),
  };
}
