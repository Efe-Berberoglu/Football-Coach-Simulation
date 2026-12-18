import { useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { GameSettings, Lang } from '../../core/types';
import type { ClubChoice, GameApi } from '../../worker/views';
import { enterGame, notify, run, useGame, useQuery } from '../app/game';
import { TEXT_SIZES, usePrefs, useText } from '../app/prefs';
import { go } from '../app/router';
import {
  Button, Card, Chip, ClubName, DataTable, Empty, Page, Pending, Rating, Select, Stat, Tabs, TextField,
} from '../components/ui';
import type { Column } from '../components/ui';

type SaveItem = Awaited<ReturnType<GameApi['listSaves']>> extends readonly (infer T)[] ? T : never;

const ALL = '__all__';
const AUTOSAVE_SLOT = 'auto';
const MAX_SEED = 999_999_999;
const LANGS: readonly Lang[] = ['tr', 'en'];
const THEMES: readonly ('dark' | 'light')[] = ['dark', 'light'];
const PACES: readonly GameSettings['pace'][] = ['relaxed', 'standard', 'quick'];
/** Pressure systems that can be tuned mid-save (GDD "Settings"). */
const PRESSURE: readonly { key: 'boardPatience' | 'transferRequests' | 'injuries' | 'recovery' | 'smartStops'; options: readonly string[]; fallback: string }[] = [
  { key: 'boardPatience', options: ['patient', 'normal', 'strict'], fallback: 'normal' },
  { key: 'transferRequests', options: ['off', 'rare', 'realistic'], fallback: 'realistic' },
  { key: 'injuries', options: ['low', 'normal', 'high'], fallback: 'normal' },
  { key: 'recovery', options: ['slow', 'normal', 'fast'], fallback: 'normal' },
  { key: 'smartStops', options: ['off', 'important', 'all'], fallback: 'important' },
];
const MATCH_VIEWS: readonly GameSettings['matchView'][] = ['keyMoments', 'full', 'resultOnly'];

function parseSeed(raw: string, fallback: number): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return fallback;
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n >= 1 && n <= MAX_SEED ? n : null;
}

export function Start() {
  const { t, season } = useText();
  const busy = useGame((s) => s.busy);
  const { data: saves, failed } = useQuery((g) => g.listSaves(), 'saves');

  if (saves === undefined) return <Pending failed={failed} />;

  const latest = saves.reduce<SaveItem | undefined>(
    (best, item) => (!best || item.savedAt > best.savedAt ? item : best),
    undefined,
  );

  const onContinue = async () => {
    if (!latest) return;
    const ok = await run(async (g) => {
      await g.load(latest.slot);
      return true;
    });
    if (ok) await enterGame();
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-4">
      <header className="text-center">
        <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">{t('app.title')}</h1>
        <p className="mt-2 text-muted">{t('start.tagline')}</p>
      </header>
      <Card>
        <div className="flex flex-col gap-3">
          {latest && (
            <div className="flex flex-col gap-1.5">
              <Button kind="primary" disabled={busy} onClick={() => void onContinue()} className="w-full">
                {t(busy ? 'ui.working' : 'ui.continue')}
              </Button>
              <p className="text-center text-sm text-muted">
                {t('start.saveSummary', {
                  manager: latest.managerName,
                  club: latest.clubName,
                  season: season(latest.seasonId),
                })}
              </p>
            </div>
          )}
          <Button kind={latest ? 'secondary' : 'primary'} disabled={busy} onClick={() => go('new')} className="w-full">
            {t('start.newGame')}
          </Button>
          <Button disabled={busy} onClick={() => go('saves')} className="w-full">
            {t('start.loadGame')}
          </Button>
          <Button disabled={busy} onClick={() => go('settings')} className="w-full">
            {t('nav.settings')}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function ClubDetail({ choice, busy, onTakeCharge }: {
  choice: ClubChoice;
  busy: boolean;
  onTakeCharge: (clubId: string) => void;
}) {
  const { t, money, num } = useText();
  return (
    <Card title={<ClubName club={choice.club} size={28} strong />} className="lg:sticky lg:top-4">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          {t('new.clubContext', { nation: choice.nation, league: choice.league, tier: choice.tier })}
        </p>
        {choice.managerName && <p className="text-sm">{t('new.currentCoach', { name: choice.managerName })}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Stat label={t('new.colRatingFull')} value={<Rating value={choice.squadRating} />} />
          <Stat label={t('new.colReputationFull')} value={num(choice.reputation)} />
          <Stat label={t('new.colExpectedFull')} value={t('new.positionValue', { n: choice.expectedPosition })} />
          <Stat label={t('new.colTransferFull')} value={money(choice.transferBudget)} />
          <Stat label={t('new.colWageFull')} value={t('new.perWeek', { amount: money(choice.wageBudget) })} />
          <Stat label={t('new.stadium')} value={num(choice.capacity)} hint={choice.stadium} />
        </div>
        <Button kind="primary" disabled={busy} onClick={() => onTakeCharge(choice.club.id)} className="w-full">
          {t(busy ? 'ui.working' : 'new.takeCharge')}
        </Button>
      </div>
    </Card>
  );
}

type Difficulty = GameSettings['difficulty'];
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

function ClubPicker({ clubs, busy, onBack }: { clubs: ClubChoice[]; busy: boolean; onBack: () => void }) {
  const { t, lang, money, num } = useText();
  const [nation, setNation] = useState(ALL);
  const [leagueId, setLeagueId] = useState(ALL);
  const [selectedId, setSelectedId] = useState<string | undefined>(clubs[0]?.club.id);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');

  const nationOptions = useMemo(() => {
    const names = [...new Set(clubs.map((c) => c.nation))].sort((a, b) => a.localeCompare(b, lang));
    return [{ value: ALL, label: t('ui.all') }, ...names.map((n) => ({ value: n, label: n }))];
  }, [clubs, lang, t]);

  const leagueOptions = useMemo(() => {
    const byId = new Map<string, { id: string; league: string; tier: number }>();
    for (const c of clubs) {
      if (nation !== ALL && c.nation !== nation) continue;
      if (!byId.has(c.leagueId)) byId.set(c.leagueId, { id: c.leagueId, league: c.league, tier: c.tier });
    }
    const sorted = [...byId.values()].sort((a, b) => a.tier - b.tier || a.league.localeCompare(b.league, lang));
    return [
      { value: ALL, label: t('ui.all') },
      ...sorted.map((l) => ({ value: l.id, label: t('new.leagueOption', { league: l.league, tier: l.tier }) })),
    ];
  }, [clubs, nation, lang, t]);

  const filtered = useMemo(
    () => clubs.filter((c) => (nation === ALL || c.nation === nation) && (leagueId === ALL || c.leagueId === leagueId)),
    [clubs, nation, leagueId],
  );

  const selected = filtered.find((c) => c.club.id === selectedId) ?? filtered[0];

  const columns = useMemo<Column<ClubChoice>[]>(() => [
    {
      id: 'club',
      label: t('new.colClub'),
      sort: (c) => c.club.name,
      cell: (c) => {
        const active = c.club.id === selected?.club.id;
        return (
          <button
            type="button"
            onClick={() => setSelectedId(c.club.id)}
            aria-pressed={active}
            className="flex min-h-11 w-full min-w-0 items-center text-left"
          >
            <ClubName club={c.club} strong={active} />
          </button>
        );
      },
    },
    {
      id: 'squadRating',
      label: t('new.colRating'),
      title: t('new.colRatingFull'),
      align: 'right',
      sort: (c) => c.squadRating,
      cell: (c) => <Rating value={c.squadRating} />,
    },
    {
      id: 'expectedPosition',
      label: t('new.colExpected'),
      title: t('new.colExpectedFull'),
      align: 'right',
      sort: (c) => c.expectedPosition,
      cell: (c) => <span className="tabular-nums">{num(c.expectedPosition)}</span>,
    },
    {
      id: 'transferBudget',
      label: t('new.colTransfer'),
      title: t('new.colTransferFull'),
      align: 'right',
      from: 'sm',
      sort: (c) => c.transferBudget,
      cell: (c) => <span className="whitespace-nowrap tabular-nums">{money(c.transferBudget)}</span>,
    },
    {
      id: 'reputation',
      label: t('new.colReputation'),
      title: t('new.colReputationFull'),
      align: 'right',
      from: 'md',
      sort: (c) => c.reputation,
      cell: (c) => <span className="tabular-nums">{num(c.reputation)}</span>,
    },
    {
      id: 'wageBudget',
      label: t('new.colWage'),
      title: t('new.colWageFull'),
      align: 'right',
      from: 'lg',
      sort: (c) => c.wageBudget,
      cell: (c) => <span className="whitespace-nowrap tabular-nums">{money(c.wageBudget)}</span>,
    },
    {
      id: 'capacity',
      label: t('new.colCapacity'),
      title: t('new.colCapacityFull'),
      align: 'right',
      from: 'lg',
      sort: (c) => c.capacity,
      cell: (c) => <span className="tabular-nums">{num(c.capacity)}</span>,
    },
  ], [t, num, money, selected?.club.id]);

  const difficultyOptions = DIFFICULTIES.map((d) => ({ value: d, label: t(`new.difficulty.${d}`) }));

  const onNationChange = (next: string) => {
    setNation(next);
    setLeagueId(ALL);
  };

  const onTakeCharge = async (clubId: string) => {
    const ok = await run(async (g) => {
      await g.chooseClub(clubId, difficulty);
      return true;
    });
    if (ok) await enterGame();
  };

  return (
    <Page title={t('new.stepClub')} aside={<Button disabled={busy} onClick={onBack}>{t('ui.back')}</Button>}>
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={t('new.nation')} value={nation} options={nationOptions} onChange={onNationChange} />
          <Select label={t('new.league')} value={leagueId} options={leagueOptions} onChange={setLeagueId} />
        </div>
        <div className="mt-4">
          <div className="mb-1 text-sm text-muted">{t('new.difficulty')}</div>
          <Tabs label={t('new.difficulty')} value={difficulty} options={difficultyOptions} onChange={setDifficulty} />
          <p className="mt-2 text-sm text-muted">{t(`new.difficulty.${difficulty}.help`)}</p>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <Card>
          {filtered.length === 0 ? (
            <Empty>{t('new.noMatches')}</Empty>
          ) : (
            <DataTable
              columns={columns}
              rows={filtered}
              rowKey={(c) => c.club.id}
              caption={t('new.clubsCaption')}
              initialSort={{ id: 'squadRating', descending: true }}
              highlight={(c) => c.club.id === selected?.club.id}
            />
          )}
        </Card>
        {selected && <ClubDetail choice={selected} busy={busy} onTakeCharge={(id) => void onTakeCharge(id)} />}
      </div>
    </Page>
  );
}

export function NewGame() {
  const { t } = useText();
  const lang = usePrefs((p) => p.lang);
  const setPrefs = usePrefs((p) => p.set);
  const playing = useGame((s) => s.playing);
  const busy = useGame((s) => s.busy);

  const [defaultSeed] = useState(() => Math.floor(Math.random() * MAX_SEED) + 1);
  const [managerName, setManagerName] = useState('');
  const [seedText, setSeedText] = useState(() => String(defaultSeed));
  const [clubs, setClubs] = useState<ClubChoice[] | undefined>(undefined);

  if (clubs) {
    return <ClubPicker clubs={clubs} busy={busy} onBack={() => setClubs(undefined)} />;
  }

  const trimmedName = managerName.trim();
  const parsedSeed = parseSeed(seedText, defaultSeed);
  const canCreate = !busy && trimmedName.length > 0 && parsedSeed !== null;

  const langOptions = LANGS.map((code) => ({ value: code, label: t(`settings.lang.${code}`) }));

  const onCreate = async () => {
    if (!canCreate) return;
    const list = await run((g) => g.newGame({ seed: parsedSeed, lang, managerName: trimmedName }));
    if (list) {
      useGame.setState({ playing: false });
      setClubs(list);
    }
  };

  return (
    <Page title={t('nav.new')} aside={<Button disabled={busy} onClick={() => go('home')}>{t('ui.back')}</Button>}>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        {playing && (
          <Card className="border-warn">
            <div role="alert" className="flex flex-wrap items-start gap-2">
              <Chip tone="warn">{t('new.warningTitle')}</Chip>
              <p className="text-sm">{t('new.warningBody')}</p>
            </div>
          </Card>
        )}
        <Card title={t('new.stepSetup')}>
          <div className="flex flex-col gap-4">
            <div>
              <div className="mb-1 text-sm text-muted">{t('settings.lang')}</div>
              <Tabs label={t('settings.lang')} value={lang} options={langOptions} onChange={(v) => setPrefs({ lang: v })} />
            </div>
            <div>
              <TextField label={t('new.managerName')} value={managerName} maxLength={30} onChange={setManagerName} />
              {trimmedName.length === 0 && <p className="mt-1 text-sm text-muted">{t('new.managerNameRequired')}</p>}
            </div>
            <div>
              <TextField label={t('new.seed')} value={seedText} maxLength={9} type="number" onChange={setSeedText} />
              <p className="mt-1 text-sm text-muted">{t('new.seedHelp')}</p>
              {parsedSeed === null && <p role="alert" className="mt-1 text-sm text-bad">{t('new.seedInvalid')}</p>}
            </div>
            <Button kind="primary" disabled={!canCreate} onClick={() => void onCreate()} className="w-full sm:w-auto sm:self-end">
              {t(busy ? 'ui.working' : 'new.createWorld')}
            </Button>
          </div>
        </Card>
      </div>
    </Page>
  );
}

export function Saves() {
  const { t, lang, date, season } = useText();
  const playing = useGame((s) => s.playing);
  const busy = useGame((s) => s.busy);
  const { data: saves, failed } = useQuery((g) => g.listSaves(), 'saves');
  const [confirm, setConfirm] = useState<{ slot: string; action: 'delete' | 'overwrite' } | null>(null);

  const timeFmt = useMemo(
    () => new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
    [lang],
  );

  if (saves === undefined) return <Pending failed={failed} />;

  const onLoad = async (slot: string) => {
    setConfirm(null);
    const ok = await run(async (g) => {
      await g.load(slot);
      return true;
    });
    if (ok) await enterGame();
  };

  const onDelete = async (slot: string) => {
    if (confirm?.slot !== slot || confirm.action !== 'delete') {
      setConfirm({ slot, action: 'delete' });
      return;
    }
    setConfirm(null);
    const ok = await run(async (g) => {
      await g.removeSave(slot);
      return true;
    });
    if (ok) notify({ key: 'saves.deleted' });
  };

  const onSaveNew = async () => {
    setConfirm(null);
    const meta = await run((g) => g.save(`s${Date.now()}`));
    if (meta) notify({ key: 'saves.saved' });
  };

  const onOverwrite = async (slot: string) => {
    if (confirm?.slot !== slot || confirm.action !== 'overwrite') {
      setConfirm({ slot, action: 'overwrite' });
      return;
    }
    setConfirm(null);
    const meta = await run((g) => g.save(slot));
    if (meta) notify({ key: 'saves.saved' });
  };

  const onExport = async () => {
    setConfirm(null);
    const exported = await run(async (g) => {
      const [{ seasonId }, blob] = await Promise.all([g.home(), g.exportSave()]);
      return { seasonId, blob };
    });
    if (!exported) return;
    const url = URL.createObjectURL(exported.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `teknik-direktor-${exported.seasonId}.tdsave`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // The download starts after this handler, so the address must live a little longer.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setConfirm(null);
    const ok = await run(async (g) => {
      await g.importSave(file);
      return true;
    });
    if (ok) await enterGame();
  };

  return (
    <Page
      title={t('nav.saves')}
      aside={!playing ? <Button disabled={busy} onClick={() => go('home')}>{t('ui.back')}</Button> : undefined}
    >
      <Card title={t('saves.actionsTitle')}>
        <div className="flex flex-wrap gap-3">
          {playing && (
            <>
              <Button kind="primary" disabled={busy} onClick={() => void onSaveNew()}>
                {t('saves.saveNow')}
              </Button>
              <Button disabled={busy} onClick={() => void onExport()}>
                {t('saves.export')}
              </Button>
            </>
          )}
          <label
            className={`inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-line bg-raised px-4 py-2 font-semibold text-ink hover:border-muted focus-within:outline-2 focus-within:outline-accent ${busy ? 'pointer-events-none opacity-50' : ''}`}
          >
            <input
              type="file"
              accept=".tdsave,.gz,.json"
              disabled={busy}
              onChange={(e) => void onImport(e)}
              className="sr-only"
            />
            {t('saves.import')}
          </label>
        </div>
      </Card>
      <Card title={t('saves.listTitle')}>
        {saves.length === 0 ? (
          <Empty>{t('saves.empty')}</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {saves.map((save) => {
              const isAuto = save.slot === AUTOSAVE_SLOT;
              const confirmingDelete = confirm?.slot === save.slot && confirm.action === 'delete';
              const confirmingOverwrite = confirm?.slot === save.slot && confirm.action === 'overwrite';
              return (
                <li
                  key={save.slot}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{save.clubName}</span>
                      {isAuto && <Chip tone="info">{t('saves.autosave')}</Chip>}
                    </div>
                    <p className="text-sm text-muted">
                      {t('saves.meta', {
                        manager: save.managerName,
                        season: season(save.seasonId),
                        date: date(save.date),
                      })}
                    </p>
                    <p className="text-sm text-muted">
                      {t('saves.savedAt', { time: timeFmt.format(new Date(save.savedAt)) })}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button kind="primary" disabled={busy} onClick={() => void onLoad(save.slot)}>
                      {t('saves.load')}
                    </Button>
                    {playing && !isAuto && (
                      <>
                        <Button
                          kind={confirmingOverwrite ? 'danger' : 'secondary'}
                          disabled={busy}
                          onClick={() => void onOverwrite(save.slot)}
                        >
                          {t(confirmingOverwrite ? 'saves.confirmOverwrite' : 'saves.overwrite')}
                        </Button>
                        {confirmingOverwrite && (
                          <Button disabled={busy} onClick={() => setConfirm(null)}>
                            {t('ui.cancel')}
                          </Button>
                        )}
                      </>
                    )}
                    <Button kind="danger" disabled={busy} onClick={() => void onDelete(save.slot)}>
                      {t(confirmingDelete ? 'saves.confirmDelete' : 'saves.delete')}
                    </Button>
                    {confirmingDelete && (
                      <Button disabled={busy} onClick={() => setConfirm(null)}>
                        {t('ui.cancel')}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </Page>
  );
}

function GameSettingsCard() {
  const { t } = useText();
  const busy = useGame((s) => s.busy);
  const { data: home, failed } = useQuery((g) => g.home(), 'home');

  if (home === undefined) return <Pending failed={failed} />;

  const { autoSave, matchView, pace } = home.settings;
  const update = (change: Partial<GameSettings>) => {
    void run((g) => g.updateSettings(change));
  };

  return (
    <Card title={t('settings.gameTitle')}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div>
            <div className="font-semibold">{t('settings.autosave')}</div>
            <p className="text-sm text-muted">{t('settings.autosaveHelp')}</p>
          </div>
          <div role="group" aria-label={t('settings.autosave')} className="flex flex-wrap gap-2">
            <Button
              kind={autoSave ? 'primary' : 'secondary'}
              pressed={autoSave}
              disabled={busy}
              onClick={() => update({ autoSave: true })}
            >
              {t('settings.on')}
            </Button>
            <Button
              kind={!autoSave ? 'primary' : 'secondary'}
              pressed={!autoSave}
              disabled={busy}
              onClick={() => update({ autoSave: false })}
            >
              {t('settings.off')}
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <div>
            <div className="font-semibold">{t('settings.pace')}</div>
            <p className="text-sm text-muted">{t('settings.paceHelp')}</p>
          </div>
          <div role="group" aria-label={t('settings.pace')} className="flex flex-wrap gap-2">
            {PACES.map((option) => (
              <Button
                key={option}
                kind={pace === option ? 'primary' : 'secondary'}
                pressed={pace === option}
                disabled={busy}
                onClick={() => update({ pace: option })}
              >
                {t(`settings.pace.${option}`)}
              </Button>
            ))}
          </div>
        </div>
        {PRESSURE.map(({ key, options, fallback }) => {
          const current = (home.settings[key] ?? fallback) as string;
          return (
            <div key={key} className="flex flex-col gap-2">
              <div>
                <div className="font-semibold">{t(`settings.${key}`)}</div>
                <p className="text-sm text-muted">{t(`settings.${key}.hint`)}</p>
              </div>
              <div role="group" aria-label={t(`settings.${key}`)} className="flex flex-wrap gap-2">
                {options.map((option) => (
                  <Button
                    key={option}
                    kind={current === option ? 'primary' : 'secondary'}
                    pressed={current === option}
                    disabled={busy}
                    onClick={() => update({ [key]: option } as Partial<GameSettings>)}
                  >
                    {t(`settings.${key}.${option}`)}
                  </Button>
                ))}
              </div>
            </div>
          );
        })}
        <div className="flex flex-col gap-2">
          <div>
            <div className="font-semibold">{t('settings.matchView')}</div>
            <p className="text-sm text-muted">{t('settings.matchView.hint')}</p>
          </div>
          <div role="group" aria-label={t('settings.matchView')} className="flex flex-wrap gap-2">
            {MATCH_VIEWS.map((option) => (
              <Button
                key={option}
                kind={matchView === option ? 'primary' : 'secondary'}
                pressed={matchView === option}
                disabled={busy}
                onClick={() => update({ matchView: option })}
              >
                {t(`settings.matchView.${option}`)}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

export function Settings() {
  const { t, pct } = useText();
  const lang = usePrefs((p) => p.lang);
  const theme = usePrefs((p) => p.theme);
  const textSize = usePrefs((p) => p.textSize);
  const setPrefs = usePrefs((p) => p.set);
  const playing = useGame((s) => s.playing);
  const busy = useGame((s) => s.busy);

  const langOptions = LANGS.map((code) => ({ value: code, label: t(`settings.lang.${code}`) }));
  const themeOptions = THEMES.map((mode) => ({ value: mode, label: t(`settings.theme.${mode}`) }));
  const textSizeOptions = TEXT_SIZES.map((size) => ({ value: String(size), label: pct(size / 100) }));

  const onLang = (next: Lang) => {
    if (next === lang) return;
    setPrefs({ lang: next });
    if (playing) void run((g) => g.updateSettings({ lang: next }));
  };

  const onTextSize = (value: string) => {
    const found = TEXT_SIZES.find((size) => String(size) === value);
    if (found !== undefined) setPrefs({ textSize: found });
  };

  return (
    <Page
      title={t('nav.settings')}
      aside={!playing ? <Button disabled={busy} onClick={() => go('home')}>{t('ui.back')}</Button> : undefined}
    >
      <div className={`grid gap-4 lg:items-start ${playing ? 'lg:grid-cols-2' : 'mx-auto w-full max-w-xl'}`}>
        <Card title={t('settings.deviceTitle')}>
          <div className="flex flex-col gap-4">
            <div>
              <div className="mb-1 text-sm text-muted">{t('settings.lang')}</div>
              <Tabs label={t('settings.lang')} value={lang} options={langOptions} onChange={onLang} />
            </div>
            <div>
              <div className="mb-1 text-sm text-muted">{t('settings.theme')}</div>
              <Tabs label={t('settings.theme')} value={theme} options={themeOptions} onChange={(v) => setPrefs({ theme: v })} />
            </div>
            <div>
              <div className="mb-1 text-sm text-muted">{t('settings.textSize')}</div>
              <Tabs label={t('settings.textSize')} value={String(textSize)} options={textSizeOptions} onChange={onTextSize} />
            </div>
          </div>
        </Card>
        {playing && <GameSettingsCard />}
        {playing && (
          <Card title={t('settings.careerTitle')}>
            <div className="flex flex-wrap gap-3">
              <Button disabled={busy} onClick={() => go('saves')}>{t('nav.saves')}</Button>
              <Button disabled={busy} onClick={() => go('new')}>{t('nav.new')}</Button>
            </div>
          </Card>
        )}
      </div>
    </Page>
  );
}
