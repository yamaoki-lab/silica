// アプリケーションとの契約の型. エントリ (src/index.ts) から出す.
import type { ReactElement } from 'react';
import type { Splash } from '../boot/splash.ts';
import type { AppStorage, StorageBackends } from './appStorage.ts';

declare const windowIdBrand: unique symbol;
declare const instanceIdBrand: unique symbol;
declare const appStartBrand: unique symbol;

// ウインドウとインスタンスの id. 中身は数だが, 型の上では別のものにし, 取り違えをビルドで止める.
// 作れるのは silica だけで, アプリケーションは受け取った id を持ち回る.
export type WindowId = number & { readonly [windowIdBrand]: true };
export type InstanceId = number & { readonly [instanceIdBrand]: true };

// アプリケーションの名前. 文字列か, 言語ごとの表 (例 { ja: '...', en: '...' }).
export type AppName = string | Readonly<Record<string, string>>;

export interface AppFile {
  readonly url: string;
  // 非圧縮, バイト単位.
  readonly size: number;
}

export interface AppDeclaration {
  // 所有者の名前を先頭に, ドットで区切った2段以上 (例 yamaoki.example.hello).
  readonly id: string;
  readonly name: AppName;
  // 実行中のインスタンスがあれば, 新しく起動せずにそちらへ渡すか.
  readonly singleInstance?: boolean;
  // 起動関数を default export するモジュールを読む. 宣言だけを先に読み, アプリケーションのコードは起動の時まで読まない.
  readonly load: () => Promise<{ default: AppStart }>;
  /**
   * `load` がダウンロードするファイル (どれくらい読み込まれたかを表示するため).
   * `load` が `() => import('./app')` と書かれている場合, silica/vite がビルド時にこれを埋める.
   */
  readonly files?: readonly AppFile[];
  /**
   * ファイルの読み込みがバーのどれくらいを占めるか (0 から 1 まで).
   * 起動関数が `reportProgress` で残りを動かす. これがない場合, 読み込みがバー全体を占める.
   */
  readonly loadShare?: number;
  /**
   * アプリケーションの起動中に, 汎用表示の代わりに画面の中央に表示される.
   * silica はアプリケーションを起動する前にこれを読み込むため, 製品のスプラッシュ画面と同様の `Splash` として, 独立した小さなモジュールにしなければならない.
   */
  readonly splash?: () => Promise<{ default: new () => Splash }>;
}

// 開く要求. 書類や処理の指定を入れる所で, 中身は後で決める (#7).
export type OpenRequest = Readonly<Record<never, never>>;

// ウインドウの中身を描画する関数. silica は中身の領域が作成されたときにこの関数を呼び出し, ウインドウが閉じるときに返された関数 (後始末) を呼び出す.
// 中身の描画方法には依存しない. Custom Element や iframe を `el` に追加するだけである.
export type WindowContentRenderer = (el: HTMLElement) => (() => void) | void;

// ウインドウの中身: 描画関数または React 要素. React 要素は silica の React ルート内で描画されるため, S2 `Provider` やその他のコンテキストが中身に届く.
export type WindowContent = WindowContentRenderer | ReactElement;

export interface WindowOptions {
  readonly title: string;
  readonly content: WindowContent;
}

export interface AppContext {
  readonly request: OpenRequest;
  readonly instanceId: InstanceId;
  readonly storage: AppStorage;
  // ウインドウを開き, その id を返す. 開けなければ例外を投げる.
  openWindow(options: WindowOptions): WindowId;
  /**
   * ウインドウを閉じる.
   * 閉じられない場合は例外を投げる.
   */
  closeWindow(id: WindowId): void;
  /**
   * アプリケーションのウインドウを前面に出す.
   * モーダルウインドウにブロックされている場合など, 前面に出せないときは例外を投げる.
   */
  bringWindowToFront(id: WindowId): void;
  /**
   * `loadShare` が残したバーの部分に, 最初のウインドウまでの処理がどれくらい終わったかを 0 から 1 までで表示する.
   * ブラウザは起動関数が何かを待っている間だけバーを描画するため, 長い計算は分割する必要がある.
   */
  reportProgress(fraction: number): void;
  /**
   * アプリケーションのスプラッシュを非表示にする.
   * これを呼ばない場合, 最初のウインドウが開くか起動関数が終了したときに消える.
   */
  dismissSplash(): void;
}

export interface AppHandlers {
  /**
   * アプリケーションの実行中に再度開かれた時に呼ばれる.
   * アプリケーションを最前面に出さない場合は false を返す.
   */
  readonly open: ((request: OpenRequest) => boolean | void) | null;
  /**
   * 最後のウインドウが閉じた後に呼ばれる.
   * false を返した場合にのみ, アプリケーションは実行を継続する.
   */
  readonly shouldTerminateAfterLastWindowClosed: (() => boolean) | null;
  /**
   * アプリケーションが終了する直前に呼ばれる.
   * silica はその完了を待たない.
   */
  readonly cleanup: (() => void | Promise<void>) | null;
}

// silica が項目を追加した後も .d.ts 付きで配布されたアプリケーションが型チェックを通過できるよう, これらの項目はこの型に含めない.
export type AppStart = ((context: AppContext) => unknown) & { readonly [appStartBrand]: true };

type UnknownHandlerKeys<H> = H extends AppHandlers ? Exclude<keyof H, keyof AppHandlers> : never;
type ExactHandlers<H> = H & Record<UnknownHandlerKeys<H>, never>;

/**
 * アプリケーションの起動関数をこれでラップする.
 * すべての項目を記述し, 既定の動作にする場合は null を指定する.
 */
export function defineAppStart<H extends AppHandlers>(
  start: (context: AppContext) => ExactHandlers<H> | Promise<ExactHandlers<H>>,
): AppStart {
  return start as AppStart;
}

// mount に渡すアプリケーション. 宣言そのものか, 宣言と組み込みの指定の組.
// 自動起動等は mount を書く人が決めることなので, 宣言には入れない.
export type AppEntry = AppDeclaration | { readonly app: AppDeclaration; readonly autostart?: boolean };

export interface MountOptions {
  readonly apps: readonly AppEntry[];
  /**
   * アプリケーションの設定の保存先.
   * 指定されなかったスコープは localStorage を使用する.
   */
  readonly storage?: Partial<StorageBackends>;
}
