// 起動中のアプリケーションと, それぞれについてデスクトップが表示するもの.
import type { Splash } from '../boot/splash.ts';
import type { AppDeclaration, AppName } from './app.ts';
import type { AppSplashes } from './appSplashes.ts';

export interface Launch {
  readonly key: number;
  readonly app: { readonly id: string; readonly name: AppName };
  // 中央から何段階ずらして表示するか. 他の項目が消えても位置は保つ.
  readonly step: number;
  // 汎用表示の場合は undefined.
  readonly splash: Splash | undefined;
  // 消え始めている. デスクトップはアニメーションの後に `remove` を呼び出す.
  readonly isLeaving: boolean;
}

export interface LaunchProgress {
  finish(): void;
}

export class LaunchStore {
  readonly #splashes: Pick<AppSplashes, 'load' | 'create'>;
  readonly #listeners = new Set<() => void>();
  #launches: readonly Launch[] = [];
  #lastKey = 0;

  constructor(splashes: Pick<AppSplashes, 'load' | 'create'>) {
    this.#splashes = splashes;
  }

  readonly get = (): readonly Launch[] => this.#launches;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  begin(app: AppDeclaration): LaunchProgress {
    const key = ++this.#lastKey;
    const used = new Set(this.#launches.map(({ step }) => step));
    let step = 0;
    while (used.has(step)) step++;
    const splash = this.#splashes.create(app);
    this.#set([...this.#launches, { key, app, step, splash, isLeaving: false }]);
    const find = () => this.#launches.find((launch) => launch.key === key && !launch.isLeaving);
    if (splash === undefined && app.splash !== undefined) {
      void this.#splashes.load(app).then(() => {
        if (find() !== undefined) this.#update(key, { splash: this.#splashes.create(app) });
      });
    }
    return {
      finish: () => {
        if (find() !== undefined) this.leave(key);
      },
    };
  }

  leave(key: number): void {
    this.#update(key, { isLeaving: true });
  }

  remove(key: number): void {
    this.#set(this.#launches.filter((launch) => launch.key !== key));
  }

  #update(key: number, change: Partial<Launch>): void {
    this.#set(this.#launches.map((launch) => (launch.key === key ? { ...launch, ...change } : launch)));
  }

  #set(launches: readonly Launch[]): void {
    this.#launches = launches;
    for (const listener of this.#listeners) listener();
  }
}
