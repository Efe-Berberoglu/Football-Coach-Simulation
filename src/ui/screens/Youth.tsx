import { useMemo, useState } from 'react';
import type { Id, Position } from '../../core/types';
import type { PlayerRow, YouthView } from '../../worker/views';
import { act, notify, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import {
  Button, Card, DataTable, Empty, LinkTo, Page, Pending, Rating, Stars, Stat, toneOf,
} from '../components/ui';
import type { Column, Tone } from '../components/ui';

type Confidence = PlayerRow['report']['confidence'];

const POS_ORDER: Record<Position, number> = {
  GK: 0, CB: 1, LB: 2, RB: 3, LWB: 4, RWB: 5, DM: 6, CM: 7, AM: 8, LM: 9, RM: 10, LW: 11, RW: 12, ST: 13,
};

const CONFIDENCE_ORDER: Record<Confidence, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

const TONE_TEXT: Record<Tone, string> = {
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
  info: 'text-info',
  neutral: 'text-muted',
};

function IntakeCard({ preview, nextIntake }: Pick<YouthView, 'preview' | 'nextIntake'>) {
  const { t, date, num } = useText();

  if (preview) {
    return (
      <Card title={t('youth.intake')}>
        <div className="grid items-center gap-4 lg:grid-cols-[1fr_auto]">
          <p className="min-w-0 font-semibold text-ink">
            {t('youth.preview', { count: num(preview.count), date: date(preview.date) })}
          </p>
          <Stat label={t('youth.quality')} value={<Stars low={preview.quality} />} />
        </div>
      </Card>
    );
  }

  if (nextIntake === null) return null;

  return (
    <Card title={t('youth.intake')}>
      <p className="font-semibold text-ink">{t('youth.nextIntake', { date: date(nextIntake) })}</p>
      <p className="mt-1 text-sm text-muted">{t('youth.previewHint')}</p>
    </Card>
  );
}

export function YouthScreen() {
  const { t, num, money } = useText();
  const busy = useGame((s) => s.busy);
  const { data, failed } = useQuery((g) => g.youth(), 'youth');
  const [confirmReleaseId, setConfirmReleaseId] = useState<Id | null>(null);

  const columns = useMemo<Column<PlayerRow>[]>(() => {
    const promote = async (player: PlayerRow) => {
      setConfirmReleaseId(null);
      const ok = await act({ type: 'promoteYouth', playerId: player.id });
      if (ok) notify({ key: 'player.promoted', params: { name: player.name } });
    };

    const release = async (player: PlayerRow) => {
      setConfirmReleaseId(null);
      const ok = await act({ type: 'releaseYouth', playerId: player.id });
      if (ok) notify({ key: 'player.released', params: { name: player.name } });
    };

    return [
      {
        id: 'name',
        label: t('squad.col.name'),
        sort: (p) => p.name,
        cell: (p) => (
          <LinkTo to="player" id={p.id} className="flex min-h-11 flex-col justify-center font-semibold text-ink">
            <span>{p.name}</span>
            <span className="text-xs font-normal text-muted sm:hidden">
              {t(`pos.${p.position}`)} · {num(p.age)}
            </span>
          </LinkTo>
        ),
      },
      {
        id: 'position',
        label: t('squad.col.pos'),
        title: t('squad.col.pos.full'),
        from: 'sm',
        sort: (p) => POS_ORDER[p.position],
        cell: (p) => <span title={t(`pos.${p.position}.long`)}>{t(`pos.${p.position}`)}</span>,
      },
      {
        id: 'age',
        label: t('squad.col.age'),
        align: 'right',
        from: 'sm',
        sort: (p) => p.age,
        cell: (p) => <span className="tabular-nums">{num(p.age)}</span>,
      },
      {
        id: 'ability',
        label: t('youth.col.ability'),
        title: t('report.ability'),
        align: 'right',
        sort: (p) => p.report.ability,
        cell: (p) => <Stars low={p.report.ability} />,
      },
      {
        id: 'potential',
        label: t('squad.col.pot'),
        title: t('squad.col.pot.full'),
        align: 'right',
        sort: (p) => p.report.potential[0] + p.report.potential[1],
        cell: (p) => <Stars low={p.report.potential[0]} high={p.report.potential[1]} />,
      },
      {
        id: 'overall',
        label: t('squad.col.ovr'),
        title: t('squad.col.ovr.full'),
        align: 'right',
        from: 'sm',
        sort: (p) => p.overall,
        cell: (p) => <Rating value={p.overall} />,
      },
      {
        id: 'confidence',
        label: t('report.confidence'),
        from: 'md',
        sort: (p) => CONFIDENCE_ORDER[p.report.confidence],
        cell: (p) => t(`report.confidence.${p.report.confidence}`),
      },
      {
        id: 'fitness',
        label: t('squad.col.fit'),
        title: t('squad.col.fit.full'),
        align: 'right',
        from: 'lg',
        sort: (p) => p.fitness,
        cell: (p) => <span className={`font-semibold tabular-nums ${TONE_TEXT[toneOf(p.fitness)]}`}>{num(p.fitness)}</span>,
      },
      {
        id: 'morale',
        label: t('squad.col.morale'),
        align: 'right',
        from: 'lg',
        sort: (p) => p.morale,
        cell: (p) => <span className={`font-semibold tabular-nums ${TONE_TEXT[toneOf(p.morale)]}`}>{num(p.morale)}</span>,
      },
      {
        id: 'value',
        label: t('squad.col.value'),
        align: 'right',
        from: 'lg',
        sort: (p) => p.value,
        cell: (p) => <span className="tabular-nums">{money(p.value)}</span>,
      },
      {
        id: 'actions',
        label: t('transfer.col.action'),
        align: 'right',
        cell: (p) => {
          const confirming = confirmReleaseId === p.id;
          return (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!confirming && (
                <Button kind="primary" disabled={busy} onClick={() => void promote(p)}>
                  {t('youth.promote')}
                </Button>
              )}
              {confirming && (
                <Button disabled={busy} onClick={() => setConfirmReleaseId(null)}>
                  {t('ui.cancel')}
                </Button>
              )}
              <Button
                kind="danger"
                disabled={busy}
                onClick={() => {
                  if (confirming) void release(p);
                  else setConfirmReleaseId(p.id);
                }}
              >
                {t(confirming ? 'player.confirmRelease' : 'player.releaseYouth')}
              </Button>
            </div>
          );
        },
      },
    ];
  }, [t, num, money, busy, confirmReleaseId]);

  if (data === undefined) return <Pending failed={failed} />;

  const { players, preview, nextIntake, size } = data;

  return (
    <Page title={t('nav.youth')}>
      <IntakeCard preview={preview} nextIntake={nextIntake} />

      <Card
        title={t('youth.players')}
        aside={<span className="text-sm font-semibold tabular-nums text-muted">{`${players.length}/${size}`}</span>}
      >
        {players.length === 0 ? (
          <Empty>{t('youth.empty')}</Empty>
        ) : (
          <>
            <DataTable
              caption={t('youth.tableCaption')}
              columns={columns}
              rows={players}
              rowKey={(p) => p.id}
              initialSort={{ id: 'potential', descending: true }}
            />
            <p className="mt-3 text-sm text-muted">{t('report.note')}</p>
          </>
        )}
      </Card>
    </Page>
  );
}

