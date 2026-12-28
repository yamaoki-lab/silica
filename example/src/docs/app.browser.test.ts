import { mount } from 'silica'
import { beforeAll, expect, onTestFinished, test, vi } from 'vitest'
import start from './app.ts'
import { sessionLicenses, showLicenses } from './licenses.ts'
import { showPage } from './page.ts'

// TypeDoc の新しいバージョンが気付かれないままウインドウを壊してしまわないよう, docs/api が生成したページを表示する.
const root = new URL('/api/', location.href)

const windowOf = (title: string) => windowsOf(title)[0]
const windowsOf = (title: string) =>
  [...document.querySelectorAll('span')].filter((span) => span.textContent === title).map((span) => span.parentElement!.parentElement!.parentElement!)

// 各ページは shadow root 内にある.
const pageIn = (el: Element | undefined) => [...(el?.querySelectorAll('div') ?? [])].find((div) => div.shadowRoot)?.shadowRoot?.querySelector<HTMLElement>('.page') ?? undefined

async function pageOf(title: string): Promise<HTMLElement> {
  return vi.waitFor(() => pageIn(windowOf(title)) ?? expect.fail(`${title} が表示されていません`))
}

async function follow(title: string, link: string) {
  const page = await pageOf(title)
  const found = [...page.querySelectorAll('a')].find((a) => a.textContent === link)
  expect(found, `${link} in ${title}`).toBeDefined()
  found!.click()
}

const isFront = (title: string) => windowOf(title)!.contains(document.elementFromPoint(...centerOf(windowOf(title)!)))
function centerOf(el: Element): [number, number] {
  const { left, top, width, height } = el.getBoundingClientRect()
  return [left + width / 2, top + height / 2]
}

// ウインドウなしの独立したページ. 高さ 200 px のウインドウはスクロールする.
async function show(path: string) {
  const el = document.createElement('div')
  el.style.cssText = 'height: 200px'
  document.body.append(el)
  onTestFinished(() => el.remove())
  const { scrollTo } = await showPage(el, new URL(path, root), root)
  const page = pageIn(el)!
  return { scrollTo, page, shadow: page.getRootNode() as ShadowRoot }
}

beforeAll(async () => {
  const el = document.createElement('div')
  el.style.cssText = 'width: 1280px; height: 720px;'
  document.body.append(el)
  await mount(el, { apps: [{ app: { id: 'yamaoki.test.docs', name: 'Docs', load: async () => ({ default: start }) }, autostart: true }] })
})

test('最初に README とモジュールの一覧が開き, README のタイトルは 1 つである', async () => {
  const readme = await pageOf('silica')
  await pageOf('API')
  expect([...readme.querySelectorAll('h1')].filter((h1) => h1.checkVisibility())).toHaveLength(1)
})

test('リンクはそのページを専用のウインドウで開き, 同じページは 2 度開かれない', async () => {
  await follow('API', 'silica/vite')
  await pageOf('silica/vite')
  await follow('API', 'silica')
  await vi.waitFor(() => expect(windowsOf('silica')).toHaveLength(2))
  await follow('API', 'silica/vite')
  expect(windowsOf('silica/vite')).toHaveLength(1)
  await expect.poll(() => isFront('silica/vite')).toBe(true)
})

test('ページが閉じられたウインドウは再び開く', async () => {
  windowOf('silica/vite')!.querySelector('button')!.click()
  await expect.poll(() => windowOf('silica/vite')).toBeUndefined()
  await follow('API', 'silica/vite')
  await pageOf('silica/vite')
})

test.each(['api/md/README.md', 'other.html'])('ページ以外へのリンクはブラウザが開く: %s', async (path) => {
  const page = await pageOf('silica')
  const link = document.createElement('a')
  link.href = new URL(`/${path}`, location.href).href
  page.append(link)
  const windows = document.querySelectorAll('[aria-label="ウインドウを閉じる"]').length
  const isHandled = new Promise((resolve) => {
    document.addEventListener('click', (event) => {
      resolve(event.defaultPrevented)
      // テストのページにとどまる.
      event.preventDefault()
    }, { once: true })
  })
  link.click()
  link.remove()
  expect(await isHandled).toBe(false)
  expect(document.querySelectorAll('[aria-label="ウインドウを閉じる"]')).toHaveLength(windows)
})

test('ページ内の一部へのリンクはそこへスクロールし, その周りのセクションを開く', async () => {
  const { page, shadow, scrollTo } = await show('interfaces/silica.AppContext.html')
  for (const details of page.querySelectorAll('details')) details.open = false
  const target = shadow.getElementById('openwindow')!
  expect(target.checkVisibility()).toBe(false)
  scrollTo('openwindow')
  expect(target.checkVisibility()).toBe(true)
  await expect.poll(() => Math.abs(target.getBoundingClientRect().top - page.getBoundingClientRect().top)).toBeLessThan(2)
})

test('TypeDoc のスタイルとアイコンが shadow root 内で機能する', async () => {
  const { shadow } = await show('modules/silica.html')
  const rules = shadow.adoptedStyleSheets.flatMap((sheet) => [...sheet.cssRules]).map((rule) => rule.cssText).join('\n')
  expect(rules).toContain(':host')
  // ウインドウにメニューはない.
  expect(rules.match(/(?<!\.has-menu )(:root|\bbody\b)[^;{}]*\{/g)).toBeNull()
  const icons = [...shadow.querySelectorAll('use')].map((icon) => icon.getAttribute('href') ?? '')
  expect(icons.length).toBeGreaterThan(0)
  expect(icons.filter((href) => !href.startsWith(`${root.href}assets/icons.svg#`))).toEqual([])
  const requested = performance.getEntriesByType('resource').map(({ name }) => name).filter((name) => name.includes('icons.svg'))
  expect(requested.filter((name) => !name.startsWith(root.href))).toEqual([])
})

test('ライセンスは一覧で開き, 各ライセンスは専用のウインドウを持つ', async () => {
  await follow('silica', 'ライセンス')
  for (const [name, text] of [['TypeDoc', 'Apache License'], ['lunr', 'Permission is hereby granted']] as const) {
    const button = await vi.waitFor(() => [...(windowOf('ライセンス')?.querySelectorAll('button') ?? [])].find((el) => el.textContent === name) ?? expect.fail(`${name} がありません`))
    button.click()
    await vi.waitFor(() => expect(windowOf(name)?.querySelector('pre')?.textContent).toContain(text))
  }
  expect(windowOf('TypeDoc')).toBeDefined()
})

test('ライセンスが欠けている理由が一覧に表示される', async () => {
  const el = document.createElement('div')
  await showLicenses(el, () => {})
  // この 2 つのファイルがあるのは公開ページだけである.
  expect(el.textContent).toContain('/licenses.json が見つかりません')
  expect(el.textContent).toContain('/session-licenses.txt が見つかりません')
})

test('セッションのライセンスはパッケージごとに分割される', () => {
  const file = 'Third-party licenses\n\n=== alloc 1.99.0 (MIT OR Apache-2.0) ===\n\nMIT License\n=== not a package ===\n\n=== prost-types 0.14.1 (Apache-2.0) ===\n\nApache License\n'
  expect(sessionLicenses(file)).toEqual([
    { name: 'alloc', identifier: 'MIT OR Apache-2.0', text: 'MIT License\n=== not a package ===' },
    { name: 'prost-types', identifier: 'Apache-2.0', text: 'Apache License' },
  ])
})

test('生成されたすべてのページが表示でき, その中のすべてのリンクが実在するページと要素につながる', async () => {
  const shown = new Map<string, ShadowRoot>()
  const links: { from: string; url: URL }[] = [{ from: '', url: new URL('index.html', root) }, { from: '', url: new URL('modules.html', root) }]
  for (const { from, url } of links) {
    if (shown.has(url.pathname)) continue
    const el = document.createElement('div')
    document.body.append(el)
    await showPage(el, url, root).catch((error: unknown) => expect.fail(`${from} からリンクされている ${url.pathname}: ${String(error)}`))
    const page = pageIn(el)!
    shown.set(url.pathname, page.getRootNode() as ShadowRoot)
    for (const a of page.querySelectorAll('a')) if (a.href.startsWith(root.href)) links.push({ from: url.pathname, url: new URL(a.href) })
    el.remove()
  }
  const broken = links.filter(({ url }) => url.hash !== '' && shown.get(url.pathname)!.getElementById(decodeURIComponent(url.hash.slice(1))) === null)
  expect(broken.map(({ from, url }) => `${from} -> ${url.pathname}${url.hash}`)).toEqual([])
  expect([...shown.keys()]).toContain('/api/interfaces/silica.AppContext.html')
})
