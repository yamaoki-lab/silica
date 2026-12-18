import { defineAppStart } from 'silica'
import { TITLE_CASES, selectedTitleCase } from './cases.ts'

// 起動時にウインドウを 1 つ開く. タイトルの見え方を確認するためのものなので, 中身は描画しない.
// タイトルは ?title=<ケース名> で指定する (cases.ts を参照).
export default defineAppStart(({ openWindow }) => {
  openWindow({ title: TITLE_CASES[selectedTitleCase()], content: () => {} })
  return { open: null, shouldTerminateAfterLastWindowClosed: null, cleanup: null }
})
