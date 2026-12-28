import { afterEach, describe, expect, test, vi } from 'vitest';
import { AppFiles } from './appFiles.ts';

const files = [{ url: '/app.js', size: 30 }, { url: '/app.css', size: 10 }];

afterEach(() => vi.unstubAllGlobals());

// `missing` へのものを除くすべての <link> を読み込むページ.
function scenario({ keepsFiles = true, missing = new Set<string>() } = {}) {
  const links: { rel: string; href: string }[] = [];
  const page = {
    createElement: () => ({ remove() {} }),
    head: {
      append(link: { rel: string; href: string; onload(): void; onerror(): void }) {
        links.push(link);
        queueMicrotask(() => (missing.has(link.href) ? link.onerror() : link.onload()));
      },
    },
  } as unknown as Document;
  // 10 バイトずつのチャンクで.
  const read = vi.fn(async (url: string) => {
    if (missing.has(url)) return new Response(null, { status: 503 });
    const { size } = files.find((file) => file.url === url)!;
    return new Response(
      new ReadableStream({
        start(stream) {
          for (let sent = 0; sent < size; sent += 10) stream.enqueue(new Uint8Array(10));
          stream.close();
        },
      }),
    );
  });
  vi.stubGlobal('fetch', read);
  return { app: new AppFiles(page, keepsFiles), links, read, missing, progress: vi.fn() };
}

const fractions = (progress: ReturnType<typeof vi.fn>) => progress.mock.calls.map(([fraction]) => fraction);

describe('AppFiles', () => {
  test('届いたバイト数を報告してから, ブラウザにファイルを読み込ませる', async () => {
    const { app, links, progress } = scenario();
    await app.load(files, progress);
    expect(fractions(progress)).toEqual([0.25, 0.5, 0.75, 1, 1]);
    expect(links).toMatchObject([{ rel: 'modulepreload', href: '/app.js' }, { rel: 'stylesheet', href: '/app.css' }]);
  });

  test('ファイルが想定より大きい場合に末尾を超えない', async () => {
    const { app, progress } = scenario();
    await app.load(files.map((file) => ({ ...file, size: file.size / 2 })), progress);
    expect(Math.max(...fractions(progress))).toBe(1);
  });

  test('ファイルを保持しないブラウザでファイルを 2 回ダウンロードしない', async () => {
    const { app, links, read, progress } = scenario({ keepsFiles: false });
    await app.load(files, progress);
    expect(read).not.toHaveBeenCalled();
    expect(progress).not.toHaveBeenCalled();
    expect(links).toHaveLength(2);
  });

  test('前のアプリケーションと共有するファイルを 1 回だけ読み込む', async () => {
    const { app, links, read, progress } = scenario();
    await app.load([files[1]!], progress);
    await app.load(files, progress);
    await app.load(files, progress);
    expect(read.mock.calls).toEqual([['/app.css'], ['/app.js']]);
    expect(links).toHaveLength(2);
  });

  test.each([true, false])('読み込めなかったファイルの名前を示し, 再度試せる (keepsFiles: %s)', async (keepsFiles) => {
    const { app, links, missing, progress } = scenario({ keepsFiles, missing: new Set(['/app.css']) });
    await expect(app.load(files, progress)).rejects.toThrow('/app.css');
    if (keepsFiles) expect(fractions(progress).at(-1)).toBeUndefined();
    missing.clear();
    await app.load(files, progress);
    expect(links.filter(({ href }) => href === '/app.css')).toHaveLength(2);
  });
});
