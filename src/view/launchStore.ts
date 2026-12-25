// 起動中のアプリケーションと, それぞれについてデスクトップが表示するもの.
import type { AppDeclaration, AppName } from './app.ts';

export interface Launch {
  readonly key: number;
  readonly app: { readonly id: string; readonly name: AppName };
  // 中央から何段階ずらして表示するか. 他の項目が消えても位置は保つ.
  readonly step: number;
  // 消え始めている. デスクトップはアニメーションの後に `remove` を呼び出す.
  readonly isLeaving: boolean;
}

export interface LaunchProgress {
  finish(): void;
}

export class LaunchStore {
  readonly #listeners = new Set<() => void>();
  #launches: readonly Launch[] = [];
  #lastKey = 0;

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
    this.#set([...this.#launches, { key, app, step, isLeaving: false }]);
    return {
      finish: () => {
        this.#set(this.#launches.map((launch) => (launch.key === key ? { ...launch, isLeaving: true } : launch)));
      },
    };
  }

  remove(key: number): void {
    this.#set(this.#launches.filter((launch) => launch.key !== key));
  }

  #set(launches: readonly Launch[]): void {
    this.#launches = launches;
    for (const listener of this.#listeners) listener();
  }
}
