// passion が画面に表示するテキスト.
// 言語は S2 Provider のロケールに従うため, 常に S2 のコンポーネントのテキストと一致する.
// 辞書にない言語は en-US にフォールバックする. 言語を追加するには, その文字列をここに追加する.
import { LocalizedStringDictionary, LocalizedStringFormatter } from '@internationalized/string';
import { useLocale } from '@react-spectrum/s2';
import { useMemo } from 'react';

const dictionary = new LocalizedStringDictionary({
  'en-US': {
    close: 'Close',
  },
  'ja-JP': {
    close: '閉じる',
  },
});

export function usePassionStrings(): LocalizedStringFormatter<'close', string> {
  const { locale } = useLocale();
  return useMemo(() => new LocalizedStringFormatter(locale, dictionary), [locale]);
}
