// mount: 要素の中にデスクトップを描き, セッションを立ち上げ, アプリケーションを登録して自動起動する.
import { createRoot } from 'react-dom/client';
import { WindowStore } from '../agate/store.ts';
import { bootElementId } from '../boot/ids.ts';
import { type BootScreen, bootScreen } from '../boot/screen.ts';
import { loadSession } from '../session/index.ts';
import { sessionWasmSize, sessionWasmUrl } from '../session/wasm.ts';
import type { MountOptions, WindowContent, WindowId } from './app.ts';
import { AppFiles, keepsFiles } from './appFiles.ts';
import { AppSplashes } from './appSplashes.ts';
import { createAppStorage } from './appStorage.ts';
import { Desktop } from './Desktop.tsx';
import { followFrontWindow } from './frontWindow.ts';
import { createLauncher } from './instanceLifecycle.ts';
import { claimPage, followSession, toApplications, toLaunchEntries } from './launch.ts';
import { Launches } from './Launches.tsx';
import { LaunchStore } from './launchStore.ts';

// デスクトップが出たら解決する. 自動起動したアプリケーションは待たない.
// silica 自体を起動できない場合 (wasm を読み込めない場合, 2 回目の `mount`, 不正または重複したアプリケーション ID, あるいは初回のレンダリング中のエラー) にのみ拒否する.
export async function mount(el: HTMLElement, options: MountOptions): Promise<void> {
  // 2 回目の `mount` は画面に触れずに拒否する: 1 回目がまだ起動中である可能性があるためである.
  claimPage();
  const screen = bootScreen(el.ownerDocument.getElementById(bootElementId));
  try {
    await start(el, options, screen);
  } catch (error) {
    screen.fail([error]);
    throw error;
  }
}

async function start(el: HTMLElement, { apps, storage }: MountOptions, screen: BootScreen): Promise<void> {
  const view = el.ownerDocument.defaultView;
  if (view === null) throw new Error('mount に渡した要素が, ウインドウに表示される文書の中に無い');
  const entries = toLaunchEntries(apps);
  const splashes = new AppSplashes(view.customElements);
  const [session] = await Promise.all([
    loadSession(sessionWasmUrl, { applications: toApplications(entries), size: sessionWasmSize }),
    // これらのアプリケーションはデスクトップが表示されるとすぐに起動する.
    ...entries.filter(({ autostart }) => autostart).map(({ app }) => splashes.load(app)),
  ]);

  // デスクトップは el の大きさに合わせ, 大きさの変化は el を見て追う.
  const store = new WindowStore<WindowId>({ width: el.clientWidth, height: el.clientHeight });
  new view.ResizeObserver(([entry]) => {
    if (entry !== undefined) store.setContainer({ width: entry.contentRect.width, height: entry.contentRect.height });
  }).observe(el);
  const titles = new Map<WindowId, string>();
  const contents = new Map<WindowId, WindowContent>();
  followSession(session, store, titles, contents);
  const front = followFrontWindow(session, store);
  const launches = new LaunchStore(splashes);
  const files = new AppFiles(el.ownerDocument, keepsFiles(view));
  const launch = createLauncher(session, contents, (applicationId) => createAppStorage(applicationId, view, storage), launches, files);

  await new Promise<void>((resolve, reject) => {
    let ready = false;
    const onReady = () => {
      ready = true;
      resolve();
    };
    // 初回のレンダリングでエラーが投げられた場合, `onReady` は決して呼ばれない. それ以降のエラーは, React のデフォルトの動作どおりページに報告される.
    const onUncaughtError = (error: unknown) => (ready ? view.reportError(error) : reject(error));
    // ウインドウの中身で発生した例外は各ウインドウの Error Boundary によって捕捉される. これらもページに報告される.
    const onCaughtError = (error: unknown) => view.reportError(error);
    createRoot(el, { onUncaughtError, onCaughtError }).render(
      <Desktop
        store={store}
        front={front}
        titleOf={(id) => titles.get(id) ?? ''}
        contentOf={(id) => contents.get(id)}
        // セッションが拒否した場合, 何もする必要はない: ウインドウは開いたままになる.
        onClose={(id) => session.send({ body: { $case: 'closeWindow', value: { windowId: id } } })}
        onReady={onReady}
      >
        <Launches store={launches} />
      </Desktop>,
    );
  });
  screen.finish();
  for (const { app, autostart } of entries) {
    if (autostart) void launch(app);
  }
  for (const { app } of entries) void splashes.load(app);
}
