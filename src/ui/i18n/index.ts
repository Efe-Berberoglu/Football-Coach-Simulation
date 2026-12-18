/**
 * Internationalisation helpers: message translation, pluralisation,
 * and locale-aware number, money, percent and date formatting.
 */

import type { Lang, Msg } from '../../core/types';
import en from './en.json';
import tr from './tr.json';

export { formatDate } from '../../core/calendar';

const CURRENCY_SYMBOL = '₭';

const LOCALES: Record<Lang, string> = {
  tr: 'tr-TR',
  en: 'en-GB',
};

const DICTS: Record<Lang, Readonly<Record<string, string>>> = {
  tr,
  en,
};

interface MoneyUnit {
  threshold: number;
  decimals: number;
  suffix: Record<Lang, string>;
}

const MONEY_UNITS: readonly [MoneyUnit, ...MoneyUnit[]] = [
  { threshold: 1, decimals: 0, suffix: { tr: '', en: '' } },
  { threshold: 1_000, decimals: 1, suffix: { tr: ' B', en: 'K' } },
  { threshold: 1_000_000, decimals: 2, suffix: { tr: ' Mn', en: 'M' } },
  { threshold: 1_000_000_000, decimals: 2, suffix: { tr: ' Mr', en: 'B' } },
  { threshold: 1_000_000_000_000, decimals: 2, suffix: { tr: ' Tn', en: 'T' } },
];

const PLACEHOLDER_RE = /\{([^{}]+)\}/g;

const pluralRulesCache: Partial<Record<Lang, Intl.PluralRules>> = {};
const percentFormatCache: Partial<Record<Lang, Intl.NumberFormat>> = {};
const numberFormatCache = new Map<string, Intl.NumberFormat>();

function getPluralRules(lang: Lang): Intl.PluralRules {
  let cached = pluralRulesCache[lang];
  if (cached === undefined) {
    cached = new Intl.PluralRules(LOCALES[lang]);
    pluralRulesCache[lang] = cached;
  }
  return cached;
}

function getNumberFormat(lang: Lang, maxDecimals?: number): Intl.NumberFormat {
  const digits =
    maxDecimals !== undefined && Number.isFinite(maxDecimals)
      ? Math.max(0, Math.min(20, Math.trunc(maxDecimals)))
      : undefined;
  const cacheKey = digits === undefined ? lang : `${lang}:${digits}`;
  let cached = numberFormatCache.get(cacheKey);
  if (cached === undefined) {
    cached =
      digits === undefined
        ? new Intl.NumberFormat(LOCALES[lang])
        : new Intl.NumberFormat(LOCALES[lang], { maximumFractionDigits: digits });
    numberFormatCache.set(cacheKey, cached);
  }
  return cached;
}

function getPercentFormat(lang: Lang): Intl.NumberFormat {
  let cached = percentFormatCache[lang];
  if (cached === undefined) {
    cached = new Intl.NumberFormat(LOCALES[lang], {
      style: 'percent',
      maximumFractionDigits: 0,
    });
    percentFormatCache[lang] = cached;
  }
  return cached;
}

function roundToUnit(abs: number, unit: MoneyUnit): number {
  const factor = 10 ** unit.decimals;
  return Math.round(abs / (unit.threshold / factor)) / factor;
}

/**
 * Translates an i18n key or Msg and interpolates `{name}` placeholders.
 * Param values starting with `@` are treated as i18n keys and translated.
 * Unknown keys return the key itself; unknown placeholders stay intact.
 */
export function t(msg: Msg | string, lang: Lang, params?: Msg['params']): string {
  const key = typeof msg === 'string' ? msg : msg.key;
  const dict = DICTS[lang];
  if (!Object.hasOwn(dict, key)) return key;
  const template = dict[key];
  if (template === undefined) return key;

  const resolvedParams: Msg['params'] =
    typeof msg === 'string'
      ? params
      : msg.params && params
        ? { ...msg.params, ...params }
        : (params ?? msg.params);

  if (resolvedParams === undefined) return template;

  return template.replace(PLACEHOLDER_RE, (match: string, name: string) => {
    if (!Object.hasOwn(resolvedParams, name)) return match;
    const value = resolvedParams[name];
    if (value === undefined) return match;
    if (typeof value === 'string' && value.length > 1 && value.startsWith('@')) {
      return t(value.slice(1), lang);
    }
    // Years and small counts stay as they are; decimals and large numbers follow the language.
    if (typeof value === 'number' && (!Number.isInteger(value) || Math.abs(value) >= 10_000)) return formatNumber(value, lang, 2);
    return String(value);
  });
}

/**
 * Selects a pluralised key (`{key}.one` / `{key}.other`, falling back to `.other`)
 * using Intl.PluralRules and interpolates `{n}` alongside any extra params.
 */
export function plural(key: string, n: number, lang: Lang, params?: Msg['params']): string {
  const dict = DICTS[lang];
  const category = getPluralRules(lang).select(n);
  const candidate = `${key}.${category}`;
  const fallback = `${key}.other`;
  const resolvedKey = Object.hasOwn(dict, candidate) ? candidate : fallback;
  const mergedParams: Record<string, string | number> = params ? { n, ...params } : { n };
  return t(resolvedKey, lang, mergedParams);
}

/** Formats a number using locale conventions with an optional max decimal count. */
export function formatNumber(n: number, lang: Lang, maxDecimals?: number): string {
  return getNumberFormat(lang, maxDecimals).format(n === 0 ? 0 : n);
}

/**
 * Formats an amount in the fictional currency (`₭`) using compact units
 * (K/M/B/T in en, B/Mn/Mr/Tn in tr), promoting across unit boundaries on rounding.
 */
export function formatMoney(n: number, lang: Lang): string {
  if (!Number.isFinite(n)) {
    return `${formatNumber(n, lang)} ${CURRENCY_SYMBOL}`;
  }

  const abs = Math.abs(n);
  let idx = 0;
  for (let i = MONEY_UNITS.length - 1; i > 0; i--) {
    const candidate = MONEY_UNITS[i];
    if (candidate !== undefined && abs >= candidate.threshold) {
      idx = i;
      break;
    }
  }

  let unit = MONEY_UNITS[idx] ?? MONEY_UNITS[0];
  let scaled = roundToUnit(abs, unit);
  while (scaled >= 1_000 && idx + 1 < MONEY_UNITS.length) {
    idx++;
    unit = MONEY_UNITS[idx] ?? unit;
    scaled = roundToUnit(abs, unit);
  }

  const signed = n < 0 && scaled > 0 ? -scaled : scaled;
  return `${formatNumber(signed, lang, unit.decimals)}${unit.suffix[lang]} ${CURRENCY_SYMBOL}`;
}

/** Formats a ratio (0..1) as a whole-number percentage (`%45` in tr, `45%` in en). */
export function formatPercent(ratio: number, lang: Lang): string {
  const safe = Math.abs(ratio) < 0.005 ? 0 : ratio;
  return getPercentFormat(lang).format(safe);
}

/** Returns sorted lists of keys missing from each locale file compared to the other. */
export function missingKeys(): { tr: string[]; en: string[] } {
  const trDict = DICTS.tr;
  const enDict = DICTS.en;
  const trMissing: string[] = [];
  const enMissing: string[] = [];

  for (const key of Object.keys(enDict)) {
    if (!Object.hasOwn(trDict, key)) trMissing.push(key);
  }
  for (const key of Object.keys(trDict)) {
    if (!Object.hasOwn(enDict, key)) enMissing.push(key);
  }

  trMissing.sort();
  enMissing.sort();
  return { tr: trMissing, en: enMissing };
}
