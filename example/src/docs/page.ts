import { color, style } from '@react-spectrum/s2/style' with { type: 'macro' }
import styles from './page.css?inline'
import { licenses } from './licenses.ts'

export interface Page {
  // この id を持つ要素へスクロールする.
  scrollTo(id: string): void
}

// ページは shadow root を通じて S2 のフォントを継承する.
const hostStyle = style({ font: 'body', height: 'full' })

// TypeDoc の変数.
const colors = `:host {
  --color-background: transparent;
  --color-background-secondary: ${color('gray-75')};
  --color-background-active: ${color('gray-200')};
  --color-accent: ${color('gray-300')};
  --color-text: ${color('gray-800')};
  --color-contrast-text: ${color('gray-900')};
  --color-text-aside: ${color('gray-700')};
  --color-link: ${color('accent-900')};
  --code-background: ${color('gray-75')};
}`

// すべてのウインドウがこれらを共有する.
let sheets: Promise<CSSStyleSheet[]> | undefined

// TypeDoc のページをヘッダ, 検索, メニュー, およびフッタなしで表示する.
// フッタの代わりに, ライセンスのウインドウに TypeDoc の名前を記載する.
// shadow root によって TypeDoc のスタイルを silica から切り離す.
export async function showPage(el: HTMLElement, url: URL, root: URL): Promise<Page> {
  const [html, adopted] = await Promise.all([read(url), (sheets ??= loadSheets(root))])
  const source = new DOMParser().parseFromString(html, 'text/html')
  const content = source.querySelector('.col-content')
  if (content === null) throw new Error(`${url.pathname} は TypeDoc のページではありません`)
  // ページ内の URL はページ自身に対する相対パスである.
  // アイコンはこのドキュメントに入るとすぐに要求されるため, これを最初に行う.
  for (const icon of content.querySelectorAll('use')) icon.setAttribute('href', new URL(icon.getAttribute('href') ?? '', url).href)
  for (const link of content.querySelectorAll('a')) {
    link.href = new URL(link.getAttribute('href') ?? '', url).href
    link.target = '_blank'
  }
  const page = el.ownerDocument.createElement('div')
  page.className = 'page'
  page.append(...content.childNodes)
  if (url.pathname === new URL('index.html', root).pathname) {
    const link = el.ownerDocument.createElement('a')
    link.href = licenses.href
    link.target = '_blank'
    link.textContent = 'ライセンス'
    page.append(link)
  }
  const host = el.ownerDocument.createElement('div')
  host.className = hostStyle
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.adoptedStyleSheets = adopted
  shadow.append(page)
  el.append(host)
  return {
    scrollTo(id) {
      const target = shadow.getElementById(id)
      if (target === null) return
      for (let details = target.closest('details'); details; details = details.parentElement?.closest('details') ?? null) details.open = true
      // ウインドウの一部がデスクトップの外にある場合, `scrollIntoView` はデスクトップもスクロールさせてしまう可能性がある.
      page.scrollTop += target.getBoundingClientRect().top - page.getBoundingClientRect().top
    },
  }
}

async function loadSheets(root: URL): Promise<CSSStyleSheet[]> {
  const generated = await Promise.all(['highlight.css', 'style.css', 'custom.css'].map((name) => read(new URL(`assets/${name}`, root))))
  // shadow root には :root も body もない.
  const adapted = generated.map((css) => css.replace(/:root(\[[^\]]+\])?/g, (_, theme?: string) => (theme ? `:host(${theme})` : ':host')).replace(/^(\s*)body\b/gm, '$1.page'))
  return Promise.all([...adapted, colors, styles].map((css) => new CSSStyleSheet().replace(css)))
}

async function read(url: URL): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url.pathname}: ${response.status}`)
  return response.text()
}
