// アプリケーションが宣言するスプラッシュ. ただちに表示されるよう, アプリケーションを起動する前に読み込まれる.
import type { Splash } from '../boot/splash.ts';
import type { AppDeclaration } from './app.ts';

type ReportError = (message: string, error: unknown) => void;

export class AppSplashes {
  readonly #registry: CustomElementRegistry;
  readonly #report: ReportError;
  readonly #loads = new Map<string, Promise<void>>();
  readonly #classes = new Map<string, new () => Splash>();

  constructor(registry: CustomElementRegistry, report: ReportError = (message, error) => console.error(message, error)) {
    this.#registry = registry;
    this.#report = report;
  }

  // 決して reject しない: スプラッシュを読み込めないアプリケーションには汎用表示が使われる.
  load({ id, splash }: AppDeclaration): Promise<void> {
    if (splash === undefined) return Promise.resolve();
    let loaded = this.#loads.get(id);
    if (loaded === undefined) {
      loaded = this.#define(id, splash).catch((error: unknown) => this.#report(`アプリケーション ${id} のスプラッシュを読み込めませんでした`, error));
      this.#loads.set(id, loaded);
    }
    return loaded;
  }

  // スプラッシュが読み込まれていない間, およびアプリケーションにスプラッシュがない場合は undefined を返す.
  create({ id }: AppDeclaration): Splash | undefined {
    const SplashElement = this.#classes.get(id);
    if (SplashElement === undefined) return undefined;
    try {
      const splash = new SplashElement();
      // アプリケーションがどれだけ読み込まれたかはまだ不明である (#13).
      splash.progress(undefined);
      return splash;
    } catch (error) {
      this.#report(`アプリケーション ${id} のスプラッシュを表示できませんでした`, error);
      return undefined;
    }
  }

  async #define(id: string, load: NonNullable<AppDeclaration['splash']>): Promise<void> {
    const { default: SplashElement } = await load();
    // アプリケーションは 1 つのスプラッシュを共有できるが, クラスは 1 回しか定義できない.
    if (this.#registry.getName(SplashElement) === null) {
      this.#registry.define(`silica-app-splash-${this.#classes.size + 1}`, SplashElement);
    }
    this.#classes.set(id, SplashElement);
  }
}
