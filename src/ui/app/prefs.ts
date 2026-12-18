/** Device preferences: language, theme and text size. Stored in this browser, not in the save. */

import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { GameDate, Lang, Msg } from '../../core/types';
import { formatDate, formatMoney, formatNumber, formatPercent, plural, t } from '../i18n';

export const TEXT_SIZES = [100, 115, 130] as const;

interface Prefs {
  lang: Lang;
  theme: 'dark' | 'light';
  textSize: (typeof TEXT_SIZES)[number];
  set(change: Partial<Pick<Prefs, 'lang' | 'theme' | 'textSize'>>): void;
}

const systemLang = (): Lang =>
  typeof navigator !== 'undefined' && !navigator.language.toLowerCase().startsWith('tr') ? 'en' : 'tr';

export const usePrefs = create<Prefs>()(
  persist((set) => ({ lang: systemLang(), theme: 'dark', textSize: 100, set: (change) => set(change) }), { name: 'td-prefs' }),
);

/** Applies the preferences to the document, now and after every change. */
export function applyPrefs(): void {
  const paint = ({ lang, theme, textSize }: Prefs) => {
    const root = document.documentElement;
    root.lang = lang;
    root.dataset['theme'] = theme;
    root.style.fontSize = `${textSize}%`;
    document.title = t('app.title', lang);
  };
  paint(usePrefs.getState());
  usePrefs.subscribe(paint);
}

/** Text and number formatting in the current language. */
export function useText() {
  const lang = usePrefs((p) => p.lang);
  return useMemo(() => ({
    lang,
    t: (msg: Msg | string, params?: Msg['params']) => t(msg, lang, params),
    plural: (key: string, n: number, params?: Msg['params']) => plural(key, n, lang, params),
    money: (n: number) => formatMoney(n, lang),
    num: (n: number, maxDecimals?: number) => formatNumber(n, lang, maxDecimals),
    pct: (ratio: number) => formatPercent(ratio, lang),
    date: (d: GameDate) => formatDate(d, lang),
    season: (id: number) => `${id}/${String((id + 1) % 100).padStart(2, '0')}`,
  }), [lang]);
}
