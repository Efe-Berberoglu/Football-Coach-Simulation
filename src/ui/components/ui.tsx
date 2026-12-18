/** Shared building blocks. Screens compose these instead of styling from scratch. */

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ClubRef, FixtureView } from '../../worker/views';
import { useText } from '../app/prefs';
import { href } from '../app/router';
import type { RouteName } from '../app/router';
import { Crest } from './Crest';

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

export function Page({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-3 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl leading-none font-bold tracking-wide uppercase sm:text-4xl">
            {title}
          </h1>
          <div
            aria-hidden="true"
            className="mt-2 h-[3px] w-16 rounded-full bg-gradient-to-r from-accent via-accent/70 to-transparent shadow-[0_0_12px_var(--accent-glow)]"
          />
        </div>
        {aside}
      </header>
      {children}
    </div>
  );
}

export function Card({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('card-glow min-w-0 rounded-2xl border border-line', className)}>
      {title !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border-b border-line bg-raised/45 px-4 py-3">
          <h2 className="flex min-w-0 items-center gap-2.5 font-display text-lg leading-tight font-bold tracking-wide uppercase">
            <span
              aria-hidden="true"
              className="h-5 w-1 shrink-0 rounded-full bg-accent shadow-[0_0_10px_var(--accent-glow)]"
            />
            <span className="min-w-0">{title}</span>
          </h2>
          {aside}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

const BUTTON = {
  primary: 'btn-primary shine',
  secondary: 'btn-glass',
  danger: 'btn-danger',
};

export function Button({ kind = 'secondary', onClick, disabled, children, className, pressed }: {
  kind?: keyof typeof BUTTON; onClick: () => void; disabled?: boolean; children: ReactNode; className?: string; pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 font-semibold tracking-wide transition-all duration-150 disabled:opacity-45 disabled:shadow-none',
        pressed && kind === 'primary' && 'ring-2 ring-accent/55 ring-offset-2 ring-offset-bg',
        pressed && kind === 'secondary' && 'border-accent text-accent',
        BUTTON[kind],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function LinkTo({ to, id, children, className }: { to: RouteName; id?: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href(to, id)}
      className={cx('underline-offset-4 transition-colors duration-150 hover:text-accent hover:underline', className)}
    >
      {children}
    </a>
  );
}

export function ClubName({ club, size = 20, strong, short }: { club: ClubRef; size?: number; strong?: boolean; short?: boolean }) {
  return (
    <span className={cx('inline-flex min-w-0 items-center gap-2', strong && 'font-semibold')}>
      <span className="inline-flex shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)]">
        <Crest club={club} size={size} />
      </span>
      <span className="truncate">{short ? club.shortName : club.name}</span>
    </span>
  );
}

/** One label and value, for small fact lists. */
export function Stat({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-semibold tracking-wider uppercase text-muted">{label}</div>
      <div className="mt-1 font-display text-2xl leading-tight font-bold tracking-tight tabular-nums text-ink sm:text-[1.7rem]">
        {value}
      </div>
      {hint !== undefined && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'neutral';
const TONE_TEXT: Record<Tone, string> = { good: 'text-good', warn: 'text-warn', bad: 'text-bad', info: 'text-info', neutral: 'text-muted' };
const TONE_FILL: Record<Tone, string> = { good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad', info: 'bg-info', neutral: 'bg-muted' };
const TONE_CHIP: Record<Tone, string> = {
  good: 'border-good/40 bg-good/14 text-good',
  warn: 'border-warn/40 bg-warn/14 text-warn',
  bad: 'border-bad/40 bg-bad/14 text-bad',
  info: 'border-info/40 bg-info/14 text-info',
  neutral: 'border-line bg-raised/70 text-muted',
};

/** Tone for a 0..100 value such as fitness or morale. */
export const toneOf = (value: number): Tone => (value >= 75 ? 'good' : value >= 50 ? 'warn' : 'bad');

export function Chip({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-bold tracking-wide',
        TONE_CHIP[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Meter({ label, value, max = 100, tone = toneOf((value / max) * 100), text }: {
  label: string; value: number; max?: number; tone?: Tone; text?: ReactNode;
}) {
  const share = Math.min(1, Math.max(0, value / max));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-display text-base font-bold tabular-nums">{text ?? Math.round(value)}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuenow={Math.round(value)}
        aria-valuemin={0}
        aria-valuemax={max}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-line/85 shadow-inner"
      >
        <div
          className={cx('h-full rounded-full transition-[width] duration-300', TONE_FILL[tone])}
          style={{ width: `${share * 100}%` }}
        />
      </div>
    </div>
  );
}

/** Overall rating, 0..99, with a colour-stepped shield/plate badge. */
export function Rating({ value }: { value: number }) {
  const tier = value >= 90
    ? 'rating-special'
    : value >= 80
      ? 'rating-gold'
      : value >= 70
        ? 'rating-silver'
        : value >= 60
          ? 'rating-bronze'
          : 'rating-grey';
  return (
    <span className={cx('rating-plate', tier)}>
      <span className="font-display text-base leading-none font-bold tabular-nums">{value}</span>
    </span>
  );
}

const STAR = 'M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z';

/** Stars out of five. Between `low` and `high` they are only outlined in colour: the staff are not sure. */
export function Stars({ low, high = low }: { low: number; high?: number }) {
  const { t, num } = useText();
  const id = useId();
  const label = low === high ? t('stars.one', { n: num(low, 1) }) : t('stars.range', { low: num(low, 1), high: num(high, 1) });
  const row = (part: string, cls: string) => (
    <g clipPath={`url(#${id}${part})`} className={cls}>
      {[0, 1, 2, 3, 4].map((i) => <path key={i} d={STAR} transform={`translate(${i * 20} 0)`} strokeWidth={1.4} />)}
    </g>
  );
  return (
    <svg role="img" aria-label={label} viewBox="0 0 100 20" className="inline-block h-4 w-20 shrink-0 align-middle">
      <title>{label}</title>
      <clipPath id={`${id}lo`}><rect width={low * 20} height={20} /></clipPath>
      <clipPath id={`${id}hi`}><rect x={low * 20} width={(high - low) * 20} height={20} /></clipPath>
      <clipPath id={`${id}no`}><rect x={high * 20} width={100 - high * 20} height={20} /></clipPath>
      {row('lo', 'fill-accent stroke-accent')}{row('hi', 'fill-none stroke-accent')}{row('no', 'fill-none stroke-line')}
    </svg>
  );
}

export function Tabs<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  const activeIndex = options.findIndex((o) => o.value === value);

  const measure = useCallback(() => {
    const el = activeIndex >= 0 ? btnRefs.current[activeIndex] : undefined;
    if (!el) {
      setIndicator(null);
      return;
    }
    const left = el.offsetLeft;
    const width = el.offsetWidth;
    setIndicator((prev) => (prev && prev.left === left && prev.width === width ? prev : { left, width }));
  }, [activeIndex]);

  useLayoutEffect(() => {
    btnRefs.current.length = options.length;
    measure();
  }, [measure, options]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(track);
    for (const btn of btnRefs.current) {
      if (btn) ro.observe(btn);
    }
    return () => ro.disconnect();
  }, [measure, options]);

  return (
    <div className="-m-0.5 max-w-full overflow-x-auto p-0.5">
      <div
        ref={trackRef}
        role="group"
        aria-label={label}
        className="tab-track relative inline-flex min-w-max items-center gap-1 rounded-full border border-line bg-raised/75 p-1 backdrop-blur-sm"
      >
        {indicator !== null && (
          <span
            aria-hidden="true"
            className="tab-indicator pointer-events-none absolute top-1 bottom-1 left-0 rounded-full"
            style={{ width: `${indicator.width}px`, transform: `translateX(${indicator.left}px)` }}
          />
        )}
        {options.map((o, i) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              ref={(el) => { btnRefs.current[i] = el; }}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={cx(
                'relative z-10 min-h-11 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold tracking-wide transition-colors duration-150',
                active
                  ? (indicator === null ? 'bg-accent text-on-accent' : 'text-on-accent')
                  : 'text-muted hover:text-ink',
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const FIELD =
  'min-h-11 w-full rounded-xl border border-line bg-raised/75 px-3.5 text-ink backdrop-blur-sm shadow-[inset_0_1px_0_var(--panel-highlight)] transition-colors duration-150 hover:border-muted/65 focus:border-accent';

export function Select<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-semibold tracking-wider uppercase text-muted">{label}</span>
      <select className={FIELD} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-[var(--panel-solid)] text-ink">
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function TextField({ label, value, onChange, maxLength, type = 'text' }: {
  label: string; value: string; onChange: (v: string) => void; maxLength?: number; type?: 'text' | 'number';
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-semibold tracking-wider uppercase text-muted">{label}</span>
      <input className={FIELD} type={type} value={value} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-7 text-center text-sm text-muted">{children}</p>;
}

/** Shown while a query has no data yet, or after it failed. */
export function Pending({ failed }: { failed: boolean }) {
  const { t } = useText();
  return <Empty>{t(failed ? 'error.unexpected' : 'ui.loading')}</Empty>;
}

const OUTCOME: Record<'W' | 'D' | 'L', Tone> = { W: 'good', D: 'neutral', L: 'bad' };

/** Recent results as letters, oldest first. */
export function FormLetters({ form }: { form: readonly ('W' | 'D' | 'L')[] }) {
  const { t } = useText();
  return (
    <span className="inline-flex gap-1">
      {form.map((f, i) => (
        <span
          key={i}
          title={t(`outcome.${f}.long`)}
          className={cx(
            'inline-flex h-6 w-6 items-center justify-center rounded-md border text-xs font-bold',
            TONE_CHIP[OUTCOME[f]],
          )}
        >
          {t(`outcome.${f}`)}
        </span>
      ))}
    </span>
  );
}

/** League matchday or cup round. */
export function useRoundText() {
  const { t } = useText();
  return (f: FixtureView) => (f.roundKey ? t(f.roundKey) : t('fixture.matchday', { n: f.round + 1 }));
}

export function scoreText(f: FixtureView): string {
  return f.score ? `${f.score[0]} - ${f.score[1]}` : '-';
}

/** One fixture as a linked row: date, teams, score. */
export function FixtureLine({ fixture: f }: { fixture: FixtureView }) {
  const { t, date } = useText();
  const round = useRoundText();
  return (
    <a
      href={href('match', f.id)}
      className="block rounded-xl border-b border-line/70 px-2 py-2.5 transition-colors duration-150 last:border-b-0 hover:bg-accent/10"
    >
      <span className="flex flex-wrap justify-between gap-x-3 text-xs font-medium text-muted">
        <span className="tabular-nums">{date(f.date)}</span>
        <span>{f.competition}, {round(f)}</span>
      </span>
      <span className="mt-1.5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <span className="flex min-w-0 justify-end">
          <ClubName club={f.home} short strong={f.userSide === 'home'} />
        </span>
        <span className="min-w-16 rounded-lg border border-line bg-raised/80 px-2.5 py-0.5 text-center font-display text-lg font-bold tabular-nums">
          {scoreText(f)}
        </span>
        <span className="flex min-w-0 items-center justify-between gap-2">
          <ClubName club={f.away} short strong={f.userSide === 'away'} />
          {f.outcome && <Chip tone={OUTCOME[f.outcome]}>{t(`outcome.${f.outcome}`)}</Chip>}
        </span>
      </span>
      {(f.aet || f.shootout) && (
        <span className="mt-1 block text-center text-xs text-muted">
          {f.shootout ? t('fixture.shootout', { home: f.shootout.home, away: f.shootout.away }) : t('fixture.aet')}
        </span>
      )}
    </a>
  );
}

export interface Column<T> {
  id: string;
  label: string;
  /** Full name for the header tooltip when the label is an abbreviation. */
  title?: string;
  cell: (row: T) => ReactNode;
  /** Makes the column sortable. Numbers start with the highest value, text with A. */
  sort?: (row: T) => number | string;
  align?: 'left' | 'center' | 'right';
  /** Hide below this width. Keep 3 to 5 columns visible on a 360 px phone. */
  from?: 'sm' | 'md' | 'lg';
}

const FROM = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' };
const ALIGN = { left: 'text-left', center: 'text-center whitespace-nowrap', right: 'text-right whitespace-nowrap' };

export function sortRows<T>(rows: readonly T[], value: (row: T) => number | string, descending: boolean, lang: string): T[] {
  const sign = descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    return sign * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), lang));
  });
}

export function DataTable<T>({ columns, rows, rowKey, caption, initialSort, highlight }: {
  columns: Column<T>[]; rows: readonly T[]; rowKey: (row: T) => string; caption: string;
  initialSort?: { id: string; descending: boolean }; highlight?: (row: T) => boolean;
}) {
  const { lang } = useText();
  const [sort, setSort] = useState(initialSort);
  const sorted = useMemo(() => {
    const value = columns.find((c) => c.id === sort?.id)?.sort;
    return sort && value ? sortRows(rows, value, sort.descending, lang) : rows;
  }, [columns, rows, sort, lang]);

  const toggle = (c: Column<T>) => setSort((s) => {
    if (s?.id === c.id) return { id: c.id, descending: !s.descending };
    const first = rows[0];
    return { id: c.id, descending: first !== undefined && typeof c.sort?.(first) === 'number' };
  });

  return (
    <div className="-mx-4 max-h-[75dvh] overflow-auto">
      <table className="w-full border-separate border-spacing-0">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-xs tracking-wider uppercase text-muted">
            {columns.map((c) => {
              const active = sort?.id === c.id;
              return (
                <th
                  key={c.id}
                  scope="col"
                  title={c.title}
                  className={cx(
                    'table-sticky-head sticky top-0 z-10 px-2.5 py-2.5 font-bold first:pl-4 last:pr-4',
                    ALIGN[c.align ?? 'left'],
                    c.from && FROM[c.from],
                  )}
                  aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}
                >
                  {c.sort ? (
                    <button
                      type="button"
                      onClick={() => toggle(c)}
                      className={cx(
                        'min-h-8 whitespace-nowrap uppercase tracking-wider transition-colors duration-150 hover:text-ink',
                        active && 'text-accent',
                      )}
                    >
                      {c.label}{active ? (sort.descending ? ' ▾' : ' ▴') : ''}
                    </button>
                  ) : c.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const isHighlighted = highlight?.(row) ?? false;
            return (
              <tr
                key={rowKey(row)}
                className={cx(
                  'group h-11 transition-colors duration-150',
                  isHighlighted
                    ? 'bg-accent/14 font-semibold hover:bg-accent/20'
                    : 'odd:bg-transparent even:bg-raised/32 hover:bg-accent/10',
                )}
              >
                {columns.map((c) => (
                  <td
                    key={c.id}
                    className={cx(
                      'border-b border-line/65 px-2.5 py-2.5 align-middle group-last:border-b-0 first:pl-4 last:pr-4',
                      isHighlighted && 'first:shadow-[inset_3px_0_0_var(--accent)]',
                      ALIGN[c.align ?? 'left'],
                      c.from && FROM[c.from],
                    )}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
