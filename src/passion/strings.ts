// passion が画面に表示するテキスト.
// 言語は S2 Provider のロケールに従うため, 常に S2 のコンポーネントのテキストと一致する.
// 辞書にない言語は en-US にフォールバックする. 言語を追加するには, その文字列をここに追加する.
import { type LocalizedString, LocalizedStringDictionary, LocalizedStringFormatter } from '@internationalized/string';
import { useLocale } from '@react-spectrum/s2';
import { useMemo } from 'react';
import { type LocalizedName, localizedName } from './localizedName.ts';

type Key = 'close' | 'details' | 'launching' | 'launchFailed' | 'reopen';

const dictionary = new LocalizedStringDictionary<Key, LocalizedString>({
  'en-US': {
    close: 'Close',
    details: 'Details',
    launching: (args) => `Opening ${args?.['name']}`,
    launchFailed: (args) => `Couldn't open ${args?.['name']}`,
    reopen: 'Open again',
  },
  'ja-JP': {
    close: '閉じる',
    details: '詳細',
    launching: (args) => `${args?.['name']}を起動中`,
    launchFailed: (args) => `${args?.['name']}を起動できませんでした`,
    reopen: '再度開く',
  },
});

export function usePassionStrings(): LocalizedStringFormatter<Key, LocalizedString> {
  const { locale } = useLocale();
  return useMemo(() => new LocalizedStringFormatter(locale, dictionary), [locale]);
}

export function useLocalizedName(name: LocalizedName): string {
  return localizedName(name, useLocale().locale);
}
