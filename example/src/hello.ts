import { defineAppStart } from 'silica'
import { TITLE_CASES, selectedTitleCase, selectedWindowCount } from './cases.ts'

// 起動時にウインドウを 1 つ開く. タイトルの見え方を確認するためのものなので, 中身は描画しない.
// タイトルは ?title=<ケース名> で指定する (cases.ts を参照).
export default defineAppStart(({ openWindow }) => {
  openWindow({ title: TITLE_CASES[selectedTitleCase()], content: () => {} })
  if (selectedWindowCount() > 1) {
    openWindow({ title: 'Button', content: showButton })
    openWindow({ title: 'iframe', content: showIframe })
  }
  return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null }
})

// この回数は, 押下がボタンに届いたかどうかを示す.
function showButton(el: HTMLElement) {
  const button = document.createElement('button')
  let count = 0
  const update = () => (button.textContent = `Pressed ${count}`)
  button.addEventListener('click', () => {
    count++
    update()
  })
  update()
  const input = document.createElement('input')
  input.placeholder = 'Input'
  el.append(button, input)
}

function showIframe(el: HTMLElement) {
  const iframe = document.createElement('iframe')
  iframe.title = 'iframe'
  iframe.srcdoc = '<input placeholder="Input in an iframe">'
  iframe.style.cssText = 'display: block; width: 100%; height: 100%; border: 0;'
  el.append(iframe)
}
