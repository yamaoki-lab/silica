import { type AppDeclaration, mount } from 'silica'
import '@react-spectrum/s2/page.css'
import { measuresDrag, selectedLang } from './cases.ts'
import { showCaseLinks, showResult } from './caseLinks.ts'

const hello: AppDeclaration = {
  id: 'yamaoki.example.hello',
  name: { ja: 'こんにちは', en: 'Hello' },
  load: () => import('./hello.ts'),
}

const docs: AppDeclaration = {
  id: 'yamaoki.example.docs',
  name: { ja: 'ドキュメント', en: 'Documentation' },
  load: () => import('./docs/app.ts'),
}

// 文書の言語は描く前に決める. S2 は言語で行の高さを変えるため.
const lang = selectedLang()
if (lang !== undefined) document.documentElement.lang = lang
const links = showCaseLinks()

await mount(document.getElementById('root')!, {
  apps: [
    { app: hello, autostart: true },
    // クエリが確認用の状態を選択している間は行わない.
    { app: docs, autostart: location.search === '' },
  ],
})

// 測る時だけ読み込む.
if (measuresDrag()) {
  const { measureDrag } = await import('./measure.ts')
  const result = await measureDrag().catch((error: unknown) => `測れなかった: ${String(error)}`)
  console.log(result)
  showResult(links, result)
}
