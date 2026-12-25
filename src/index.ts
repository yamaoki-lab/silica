// パッケージが "." からエクスポートするもの: エントリ (mount) とアプリケーションとの契約.
// @module silica
export type { Splash } from './boot/splash.ts';
export type {
  AppContext,
  AppDeclaration,
  AppEntry,
  AppFile,
  AppName,
  AppStart,
  InstanceId,
  MountOptions,
  OpenRequest,
  WindowContent,
  WindowContentRenderer,
  WindowId,
  WindowOptions,
} from './view/app.ts';
export { defineAppStart } from './view/app.ts';
export type { AppStorage, ScopedStorage, StorageBackend, StorageBackends, StorageValue } from './view/appStorage.ts';
export { mount } from './view/mount.tsx';
