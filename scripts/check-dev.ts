// example の開発サーバがブラウザに CommonJS ファイルを配信する場合に失敗する (pnpm check:dev).
// ブラウザは CommonJS をインポートできないため, ページが空白のままになる. ビルドでは変換されるため, example をビルドするだけではこれを見つけられない.
// これは silica がパッケージからインストールされた場合にのみ発生するため, CI では example に tgz をインストールした後にこれを実行する.
// サーバが S2 のモジュールを 1 つずつ送る場合も失敗する: S2 は事前バンドルされているため, S2 が 2 つ存在することになる.
// アイコンがもう一方のコピーのコンテキストからサイズを受け取れなくなる.
// ブラウザは不要である: ブラウザと同じようにエントリからインポートをたどり, 各ファイルを確認する.
import { fileURLToPath } from 'node:url';
import { createServer, parseSync } from 'vite';

const root = fileURLToPath(new URL('../example', import.meta.url));
const entry = '/src/main.tsx';

const server = await createServer({
  root,
  logLevel: 'error',
  // 前回の実行で事前バンドルされた依存関係を再利用しない.
  optimizeDeps: { force: true },
  server: { host: '127.0.0.1', port: 0, watch: null, ws: false },
});
const commonJs: string[] = [];
const secondCopies: string[] = [];
const seen = new Set<string>();
try {
  await server.listen();
  const origin = server.resolvedUrls?.local[0];
  const queue = [entry];
  for (let url = queue.pop(); url !== undefined; url = queue.pop()) {
    if (seen.has(url)) continue;
    seen.add(url);
    // Vite はスクリプトのリクエストに対してのみ CSS をモジュールとして送信する.
    const response = await fetch(new URL(url, origin), { headers: { 'Sec-Fetch-Dest': 'script' } });
    if (!response.ok) throw new Error(`開発サーバが ${url} に対して ${response.status} を返しました`);
    const code = await response.text();
    if (/\/@react-spectrum\/s2\/.*\.m?js\b/.test(url)) secondCopies.push(url);
    const { module } = parseSync('served.js', code);
    if (!module.hasModuleSyntax && /\bexports\b/.test(code)) commonJs.push(url);
    // Vite によって, インポートがブラウザのリクエストする URL に書き換えられている.
    const requests = [
      ...module.staticImports.map((item) => item.moduleRequest.value),
      ...module.staticExports.flatMap((item) => item.entries.map((entry) => entry.moduleRequest?.value)),
      ...module.dynamicImports.map(({ moduleRequest: { start, end } }) => literal(code.slice(start, end))),
    ];
    for (const request of requests) {
      // 事前バンドルされた依存関係はすでに変換されている.
      if (request?.startsWith('/') && !request.includes('/.vite/deps/')) queue.push(request);
    }
  }
} finally {
  await server.close();
}

if (commonJs.length > 0) console.error(`開発サーバが CommonJS ファイルをそのまま配信しています:\n${commonJs.join('\n')}`);
if (secondCopies.length > 0) {
  console.error(`開発サーバが S2 の 2 つ目のコピーを送っています. これらを src/vite/index.ts の optimizeDeps.include に追加してください:\n${secondCopies.join('\n')}`);
}
if (commonJs.length + secondCopies.length > 0) process.exitCode = 1;
else console.log(`${seen.size} 個のモジュールをたどり, CommonJS は見つからなかった.`);

// 式でない場合の動的インポートの指定子.
function literal(expression: string): string | undefined {
  return /^(['"])(.*)\1$/.exec(expression)?.[2];
}
