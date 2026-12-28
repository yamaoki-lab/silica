import { defineAppStart, type WindowId } from 'silica'
import { type License, licenses, showLicense, showLicenses } from './licenses.ts'
import { type Page, showPage } from './page.ts'

// silica のドキュメント. 各ページは専用のウインドウを持ち, 同じページが 2 度開かれることはない.
// ページは docs/api が生成するファイルである. api/md/ には他のツール向けの同じページが Markdown で置かれている.
const root = new URL(`${import.meta.env.BASE_URL}api/`, location.href)

export default defineAppStart(({ openWindow, bringWindowToFront }) => {
  const pages = new Map<string, { id: WindowId; page: Promise<Page | void> }>()

  // `key` は同じページに対して同じ値になる.
  function open(key: string, title: string, show: (el: HTMLElement) => Promise<Page | void>) {
    let shown = pages.get(key)
    if (shown === undefined) {
      const { promise: page, resolve } = Promise.withResolvers<Page | void>()
      const content = (el: HTMLElement) => {
        el.addEventListener('click', followLink)
        show(el).then(resolve, (error: unknown) => {
          el.append(String(error))
          resolve(undefined)
        })
        return () => pages.delete(key)
      }
      shown = { id: openWindow({ title, content }), page }
      pages.set(key, shown)
    } else {
      bringWindowToFront(shown.id)
    }
    return shown.page
  }

  function openPage(url: URL) {
    const page = open(url.pathname, titleOf(url), (el) => showPage(el, url, root))
    if (url.hash !== '') void page.then((page) => page?.scrollTo(decodeURIComponent(url.hash.slice(1))))
  }

  const openLicenses = () => void open(licenses.pathname, 'ライセンス', (el) => showLicenses(el, openLicense))
  const openLicense = (license: License) => void open(`license ${license.name}`, license.name, async (el) => showLicense(el, license))

  function followLink(event: MouseEvent) {
    const link = event.composedPath().find((target) => target instanceof HTMLAnchorElement)
    // その他のリンクは新しいタブで開く.
    if (link === undefined) return
    if (link.href === licenses.href) openLicenses()
    // 同じディレクトリに Markdown 版のページがある.
    else if (link.href.startsWith(root.href) && link.pathname.endsWith('.html')) openPage(new URL(link.href))
    else return
    event.preventDefault()
  }

  openPage(new URL('index.html', root))
  openPage(new URL('modules.html', root))
  return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null }
})

// interfaces/silica.AppContext.html は AppContext になり, modules/silica_vite.html は silica/vite になる.
function titleOf(url: URL): string {
  const name = url.pathname.slice(root.pathname.length).replace(/\.html$/, '')
  if (name === 'index') return 'silica'
  if (name === 'modules') return 'API'
  if (name.startsWith('modules/')) return name.slice('modules/'.length).replace('_', '/')
  return name.slice(name.lastIndexOf('.') + 1)
}
