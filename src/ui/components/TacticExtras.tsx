import { useMemo } from 'react';
import type { Id, Lineup, Tactics } from '../../core/types';
import type { LineupView, PlayerRow } from '../../worker/views';
import { act, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import { Card, Chip, Pending, Select } from './ui';

type TakerKind = 'penalty' | 'freeKick' | 'corner';

const TAKER_KINDS: readonly TakerKind[] = ['penalty', 'freeKick', 'corner'];

function withCaptain(lineup: Lineup, nextId: Id): Lineup {
  const tactics: Tactics = { ...lineup.tactics, formation: lineup.formation };
  if (nextId) {
    tactics.captainId = nextId;
  } else {
    delete tactics.captainId;
  }
  return { ...lineup, tactics };
}

function withSetPieceTaker(lineup: Lineup, kind: TakerKind, nextId: Id): Lineup {
  const takers: NonNullable<Tactics['setPieceTakers']> = {};
  for (const k of TAKER_KINDS) {
    const value = k === kind ? nextId : lineup.tactics.setPieceTakers?.[k];
    if (value) takers[k] = value;
  }
  const tactics: Tactics = { ...lineup.tactics, formation: lineup.formation };
  if (Object.keys(takers).length > 0) {
    tactics.setPieceTakers = takers;
  } else {
    delete tactics.setPieceTakers;
  }
  return { ...lineup, tactics };
}

export function TacticExtras({ view }: { view: LineupView }) {
  const { t } = useText();
  const busy = useGame((s) => s.busy);
  const { data: squad, failed } = useQuery((g) => g.squad(), 'squad');

  const playersById = useMemo(() => {
    const map = new Map<Id, PlayerRow>();
    if (!squad) return map;
    for (const p of squad.players) map.set(p.id, p);
    for (const p of squad.youth) map.set(p.id, p);
    return map;
  }, [squad]);

  const starterIds = useMemo(
    () => new Set(view.lineup.slots.map((s) => s.playerId)),
    [view.lineup.slots],
  );

  const baseOptions = useMemo<{ value: Id; label: string }[]>(() => {
    const auto = { value: '', label: t('lineup.auto') };
    const starters = view.lineup.slots.map((slot) => ({
      value: slot.playerId,
      label: playersById.get(slot.playerId)?.name ?? '-',
    }));
    return [auto, ...starters];
  }, [playersById, t, view.lineup.slots]);

  if (!squad) return <Pending failed={failed} />;

  const { lineup, warnings } = view;
  const { tactics } = lineup;

  const optionsFor = (currentId: Id | undefined): { value: Id; label: string }[] => {
    if (!currentId || starterIds.has(currentId)) return baseOptions;
    return [
      ...baseOptions,
      { value: currentId, label: playersById.get(currentId)?.name ?? '-' },
    ];
  };

  const handleCaptainChange = (nextId: Id) => {
    if (busy || nextId === (tactics.captainId ?? '')) return;
    void act({ type: 'setLineup', lineup: withCaptain(lineup, nextId) });
  };

  const handleTakerChange = (kind: TakerKind, nextId: Id) => {
    if (busy || nextId === (tactics.setPieceTakers?.[kind] ?? '')) return;
    void act({ type: 'setLineup', lineup: withSetPieceTaker(lineup, kind, nextId) });
  };

  return (
    <Card title={t('lineup.extrasTitle')}>
      <div className="flex flex-col gap-4">
        <section className="min-w-0">
          <h3 className="text-sm font-semibold text-muted">{t('tactic.warningsTitle')}</h3>
          {warnings.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-2">
              {warnings.map((w, i) => (
                <li
                  key={`${w.key}-${i}`}
                  className="flex items-start gap-2 rounded-md border border-line bg-raised px-3 py-2 text-sm text-ink"
                >
                  <span className="shrink-0 pt-0.5">
                    <Chip tone="warn">{t('match.warning')}</Chip>
                  </span>
                  <span className="min-w-0 flex-1 break-words">
                    {t(`tactic.warn.${w.key}`, w.params)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">{t('tactic.noWarnings')}</p>
          )}
        </section>

        <section className="min-w-0 border-t border-line pt-4">
          <h3 className="text-sm font-semibold text-muted">{t('lineup.dutiesTitle')}</h3>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label={t('lineup.captain')}
              value={tactics.captainId ?? ''}
              options={optionsFor(tactics.captainId)}
              onChange={handleCaptainChange}
            />
            {TAKER_KINDS.map((kind) => {
              const current = tactics.setPieceTakers?.[kind];
              return (
                <Select
                  key={kind}
                  label={t(`lineup.takerTitle.${kind}`)}
                  value={current ?? ''}
                  options={optionsFor(current)}
                  onChange={(nextId) => handleTakerChange(kind, nextId)}
                />
              );
            })}
          </div>
        </section>
      </div>
    </Card>
  );
}

