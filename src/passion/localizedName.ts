// アプリケーションが指定する名前: 1 つの文字列, または言語ごとの文字列.
export type LocalizedName = string | Readonly<Record<string, string>>;

// ja-JP から ja へ, そして英語へフォールバックする.
export function localizedName(name: LocalizedName, locale: string): string {
  if (typeof name === 'string') return name;
  return name[locale] ?? name[new Intl.Locale(locale).language] ?? name['en'] ?? Object.values(name)[0] ?? '';
}
