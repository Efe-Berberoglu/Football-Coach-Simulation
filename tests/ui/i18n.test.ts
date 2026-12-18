import { describe, expect, it } from 'vitest';
import { ROLES } from '../../src/engine/roles';
import { ALL_POSITIONS } from '../../src/engine/ratings';
import { formatMoney, formatNumber, formatPercent, missingKeys, plural, t } from '../../src/ui/i18n';
import en from '../../src/ui/i18n/en.json';
import tr from '../../src/ui/i18n/tr.json';

const placeholders = (s: string) => (s.match(/\{[^{}]+\}/g) ?? []).sort();

describe('i18n', () => {
  it('has the same keys and placeholders in both languages', () => {
    expect(missingKeys()).toEqual({ tr: [], en: [] });
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(tr[key]), String(key)).toEqual(placeholders(en[key]));
    }
  });

  it('covers every role and position', () => {
    const keys = [...ROLES.flatMap((r) => [`role.${r.id}`, `role.${r.id}.desc`]), ...ALL_POSITIONS.map((p) => `pos.${p}`)];
    for (const key of keys) expect(t(key, 'tr'), key).not.toBe(key);
  });

  it('fills placeholders, translates @keys and returns unknown keys', () => {
    expect(t({ key: 'season.label', params: { season: '2026/27' } }, 'en')).toBe('Season 2026/27');
    expect(t('season.label', 'en', { season: '@pos.GK' })).toBe('Season GK');
    expect(t('season.label', 'en')).toBe('Season {season}');
    expect(t('why.chanceQuality', 'tr', { home: 2.24, away: 1.9 })).toContain('2,24 - 1,9');
    expect(t('season.label', 'tr', { season: 2026 })).toContain('2026');
    expect(t('season.label', 'tr', { season: 17500 })).toContain('17.500');
    expect(t('no.such.key', 'tr')).toBe('no.such.key');
    expect(plural('unit.years', 1, 'en')).toBe('1 year');
    expect(plural('unit.years', 3, 'en')).toBe('3 years');
    expect(plural('unit.years', 3, 'tr')).toBe('3 yıl');
  });

  it('formats numbers, money and percentages per language', () => {
    expect(formatNumber(1234567, 'tr')).toBe('1.234.567');
    expect(formatMoney(1_250_000, 'tr')).toBe('1,25 Mn ₭');
    expect(formatMoney(1_250_000, 'en')).toBe('1.25M ₭');
    expect(formatMoney(45_000, 'tr')).toBe('45 B ₭');
    expect(formatMoney(-45_000, 'en')).toBe('-45K ₭');
    expect(formatMoney(999_950, 'en')).toBe('1M ₭');
    expect(formatMoney(0, 'en')).toBe('0 ₭');
    expect(formatPercent(0.45, 'tr')).toBe('%45');
    expect(formatPercent(0.45, 'en')).toBe('45%');
  });
});
