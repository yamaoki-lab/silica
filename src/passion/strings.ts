// passion が画面に表示するテキスト.
// 言語は S2 Provider のロケールに従うため, 常に S2 のコンポーネントのテキストと一致する.
// 辞書にない言語は en-US にフォールバックする. 言語を追加するには, その文字列をここに追加する.
import { type LocalizedString, LocalizedStringDictionary, LocalizedStringFormatter } from '@internationalized/string';
import { useLocale } from '@react-spectrum/s2';
import { useMemo } from 'react';
import { type LocalizedName, localizedName } from './localizedName.ts';

type Key = 'close' | 'launching';

const dictionary = new LocalizedStringDictionary<Key, LocalizedString>({
  'en-US': {
    close: 'Close',
    launching: (args) => `Opening ${args?.['name']}`,
  },
  'ja-JP': {
    close: '閉じる',
    launching: (args) => `${args?.['name']}を起動中`,
  },
});

export function usePassionStrings(): LocalizedStringFormatter<Key, LocalizedString> {
  const { locale } = useLocale();
  return useMemo(() => new LocalizedStringFormatter(locale, dictionary), [locale]);
}

export function useLocalizedName(name: LocalizedName): string {
  return localizedName(name, useLocale().locale);
}
