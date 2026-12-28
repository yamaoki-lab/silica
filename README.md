# silica

Web の画面のフレームワークです.
ウインドウの管理, メニュー, 見た目を持っており, silica を組み込む製品がアプリケーションを登録して画面を作ります.

各バージョンでできることと, まだできないことは `docs/releases/` のリリースノートに記載されています.

サンプルと API ドキュメントは <https://yamaoki-lab.github.io/silica/> にあります.
同じドキュメントが Markdown でも利用でき, <https://yamaoki-lab.github.io/silica/api/md/README.md> から参照できます.

## 使い方

GitHub リリースから tarball を追加し, あわせて silica がプロダクトと共有するライブラリを追加してください.

```sh
pnpm add https://github.com/yamaoki-lab/silica/releases/download/v0.1.0/silica-0.1.0.tgz @react-spectrum/s2 react react-dom
pnpm add -D vite @vitejs/plugin-react
```

silica の依存関係が `@swc/core` を使用するため, `pnpm-workspace.yaml` でそのビルドスクリプトを許可してください.

```yaml
allowBuilds:
  '@swc/core': true
```

プラグインを `vite.config.ts` に追加してください.

```ts
import react from '@vitejs/plugin-react';
import silica from 'silica/vite';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [silica(), react()] });
```

ビルドが `assets/` に出力するファイルは, `Cache-Control: public, max-age=31536000, immutable` を付け, `Vary: Origin` を付けずに配信します.
ブラウザがこれらのファイルをキャッシュに保持している場合にのみ, 起動画面はどのくらい読み込まれたかを表示できます.
`index.html` にはこのヘッダを送ってはなりません: 更新後もブラウザが古いページを表示し続けてしまいます.

起動画面では, バーの上にアイコンと名前を表示できます.

```ts
silica({ boot: { icon: './icon.svg', name: 'Hello' } })
```

アイコンの高さは 72 px です.
別の高さにする場合は `{ src: './icon.svg', height: 96 }` を, 面積を指定する場合は `{ src: './icon.svg', area: 8000 }` を使用します.
SVG アイコンは, 自身の `<style>` 内に `@media (prefers-color-scheme: dark)` を記述することでダークスキームに対応できます.
Safari ではこれは OS の設定のみに従うため, `boot.scheme` が `'light'` または `'dark'` の場合は, 代わりに適切な色で描画したアイコンを使用します.
ファイルまたはデスクトップの読み込みに失敗すると, 起動画面にエラーとページを再読み込みするボタンが表示されます.

製品は, デスクトップが描画されるまで起動画面を独自のスプラッシュ画面に置き換えることができます.
製品のルートからのパスを指定します: `silica({ splash: './src/splash.ts' })`.
このモジュールは Web コンポーネントをエクスポートし, silica がそれをページ全体に生成します.

```ts
import type { Splash } from 'silica';
import styles from './splash.css?inline';

export default class extends HTMLElement implements Splash {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>${styles}</style><p></p>`;
  }
  progress(fraction?: number) {
    const text = fraction === undefined ? '' : `${Math.round(fraction * 100)}%`;
    this.shadowRoot!.querySelector('p')!.textContent = text;
  }
  finish() {
    this.remove(); // アニメーションを待つことができます.
  }
}
```

silica はこのモジュールを他のすべてのファイルより前に読み込むため, モジュールと画像を圧縮後で約 16 KB 以内に収めます.
これらのスタイルは 1 つの大きなファイルにまとまっているため, 中で S2 のコンポーネントや `style` マクロを使用してはなりません.
`color` マクロは問題ありません: 値になります.
ページを起動できない場合, コンポーネントに `fail(errors)` メソッドがなければ, silica はエラーを表示するために起動画面に戻ります.
開発サーバ上では, スプラッシュ画面は進捗なしで表示されます.
silica のバージョンを表示するには, `import { version } from 'silica/package.json'` を使用します.

ビルドしたページでは, エントリファイルは `DOMContentLoaded` の後, 場合によっては `load` の後に実行されるため, これらのイベントを待機してはなりません.

ページのエントリファイルにアプリケーションを登録してください.
デスクトップはその要素のサイズになるため, 要素に高さを指定してください.

```ts
import '@react-spectrum/s2/page.css';
import { mount } from 'silica';

await mount(document.getElementById('root')!, {
  apps: [{ app: { id: 'example.hello', name: 'Hello', load: () => import('./hello') }, autostart: true }],
});
```

アプリケーションは, 起動関数をエクスポートするモジュールです (`hello.ts`).

```ts
import { defineAppStart } from 'silica';

export default defineAppStart(({ openWindow }) => {
  openWindow({
    title: 'Hello',
    content: (el) => {
      el.textContent = 'Hello';
    },
  });
  // null はデフォルトの動作を意味します.
  return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null };
});
```

アプリケーションの起動中, 最初のウインドウが開くまで, silica はアプリケーションの名前を表示する小さなウインドウを表示します.
`load` を `() => import('./hello')` と書いた場合, ビルドしたページではアプリケーションがどれくらい読み込まれたかも表示されます. そうでない場合, バーは往復するだけです.
読み込みの後にさらに時間が必要なアプリケーションは, `loadShare: 0.5` でバーの一部を残し, 起動関数内で `reportProgress(0.3)` を使ってその部分を動かせます.
アプリケーションは代わりに独自のスプラッシュを表示できます: `{ id: 'example.hello', name: 'Hello', load: () => import('./hello'), splash: () => import('./hello-splash') }`.
これは上記のスプラッシュ画面と同じ種類の Web コンポーネントですが, デスクトップの中央に自身のサイズで表示されます.
silica はアプリケーションを開く前にこれを読み込むため, アプリケーションをインポートしてはなりません.
最初のウインドウが開く前にこれを非表示にするには, 起動関数が `openWindow` とともに受け取る `dismissSplash()` を呼び出します.
アプリケーションを起動できない場合, silica は再び開くためのボタンとともにダイアログにエラーを表示します.

## 構成

- `src/agate/`: ウインドウの状態, 位置と大きさ, 重なり順
- `src/passion/`: 見た目
- `src/view/`: アプリケーションとの契約と, agate と passion を組み合わせるコンポーネント
- `src/apps/`: 付属のアプリケーション. `silica/apps` から import する
- `src/vite/`: silica を組み込む製品の Vite の設定に足すプラグイン (`plugins: [silica(), react()]`). `silica/vite` から import する. 製品のビルド時に Node で動く. 起動画面と, ページを読み込んで進捗を表示するスクリプトも index.html に追加する.
  - S2 スタイルマクロを使用し TS ソースとして配布される別のパッケージを使うには, その名前を指定する: `silica({ packages: ['@example/pane'] })`
- `src/boot/`: 起動画面について, `silica/vite` とページの両方から参照するもの
- `src/session/`: セッションを TS から使う所 (ラッパーと, wasm を読んで立ち上げる処理). .proto から生成した型とセッションの wasm もここに作られる (リポジトリには入れない)
- `session/`: セッション (Rust). アプリケーションとウインドウの状態のうち, OS から見えない側を持つ. ページへは wasm で渡す. テストのシナリオは `session/testdata/scenarios/` にあり, cargo test と pnpm test の両方で流す
- `proto/`: ページやシェルとセッションの間で受け渡すメッセージ
- `example/`: silica を組み込む製品のサンプル
- `docs/api/`: 型とコメントから API ドキュメントを生成する TypeDoc の設定. サンプルがそれを表示するため, サンプルの `dev` と `build` が先にこれを生成する.

レイヤの依存の向きは `view → agate`, `view → passion`, `view → session` だけで, lint で縛っています.
付属のアプリケーションも, 外のアプリケーションと同じく公開のエントリ (`src/index.ts`) だけを使います.
`src/vite/` は Node で動くので, ページで動く層を使いません.

動作を確かめるブラウザは, 主に Firefox Developer Edition と WebView2 の, それぞれ最新のバージョンです (2026年9月の時点で, Firefox Developer Edition 157 と WebView2 154).

## 開発

Node のバージョンは `.node-version`, pnpm のバージョンは `package.json` の `packageManager`, Rust のバージョンは `rust-toolchain.toml` で決めています.
Rust は rustup を入れておけば, 決めたバージョンが自動で入ります.

```sh
pnpm install
pnpm dev        # サンプルを開く
pnpm typecheck
pnpm lint
pnpm test
pnpm build      # 型の宣言, セッションの wasm, silica/vite の JS を作る
pnpm build:wasm # セッションの wasm をビルドする
pnpm build:vite # silica/vite を JS にビルドする
pnpm check:size # セッションの大きさを測る (先に build:wasm)
pnpm check:dev  # example の開発サーバが CommonJS を配信しないことを確認する (先に build:wasm と build:vite を実行する)
cargo test      # セッションのテスト
```

dev, typecheck, test, build は, 先に .proto から TS の型を作ります (`pnpm gen`).
test と build はセッションの wasm もビルドします.
dev と build は silica/vite も JS にビルドします.

silica は TS のソースのまま配り, 製品のビルド時に一緒にビルドします.
パッケージ (`pnpm pack` の tgz) には, ソースと, 型の宣言 (`dist` の .d.ts) と, ビルド済みのセッションの wasm と, JS にビルドした silica/vite (`dist/vite/` と, そこから参照する `dist/boot/`) が入ります.
silica/vite だけを JS にするのは, 製品側の設定を読む時に Node が直に動かし, Node は node_modules の中の .ts を読めないためです.
wasm 内のライブラリのライセンスは, `bom.cdx.json` (CycloneDX) と `THIRD_PARTY_LICENSES` に記載されています.
`pnpm pack` は両方のファイルを生成し, `rust-src` が不足している場合は Rust ツールチェーンに追加します.

## ライセンス

MIT
