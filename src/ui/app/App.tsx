import { Component, useEffect } from 'react';
import type { ReactNode } from 'react';
import { Crest } from '../components/Crest';
import { Button, Pending } from '../components/ui';
import { Home, Inbox, Season } from '../screens/Home';
import { Fixtures, Match, Table } from '../screens/League';
import { LineupScreen } from '../screens/Lineup';
import { Transfers } from '../screens/Transfers';
import { ClubScreen } from '../screens/Club';
import { YouthScreen } from '../screens/Youth';
import { Live } from '../screens/Live';
import { NewGame, Saves, Settings, Start } from '../screens/Menu';
import { PlayerScreen, Squad } from '../screens/Squad';
import { api, continueGame, isOpenMatch, useGame, useQuery } from './game';
import { useText } from './prefs';
import { href, parseHash, useRoute } from './router';
import type { Route, RouteName } from './router';

/** Phones show the first six in the bottom bar; the top bar has messages and settings, and settings lead to the saves. */
const NAV: readonly RouteName[] = ['home', 'squad', 'lineup', 'transfers', 'table', 'fixtures', 'club', 'youth', 'inbox', 'saves', 'settings'];

function screen({ name, id }: Route): ReactNode {
  switch (name) {
    case 'home': return <Home />;
    case 'squad': return <Squad />;
    case 'lineup': return <LineupScreen />;
    case 'transfers': return <Transfers />;
    case 'club': return <ClubScreen />;
    case 'youth': return <YouthScreen />;
    case 'player': return <PlayerScreen key={id} id={id ?? ''} />;
    case 'table': return <Table />;
    case 'fixtures': return <Fixtures />;
    case 'match': return <Match key={id} id={id ?? ''} />;
    case 'live': return <Live key={id} fixtureId={id ?? ''} />;
    case 'inbox': return <Inbox />;
    case 'season': return <Season key={id} seasonId={Number(id)} />;
    case 'saves': return <Saves />;
    case 'settings': return <Settings />;
    case 'new': return <NewGame />;
  }
}

/** A broken screen must not take the navigation down with it. */
class ScreenGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  override render() { return this.state.broken ? <Pending failed /> : this.props.children; }
}

function Toast() {
  const { t } = useText();
  const toast = useGame((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => useGame.setState({ toast: undefined }), 6000);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 top-16 z-20 flex justify-center">
      {toast && <p className={`rounded-md border bg-panel px-4 py-3 shadow-lg ${toast.bad ? 'border-bad' : 'border-good'}`}>{t(toast.text)}</p>}
    </div>
  );
}

function ContinueButton({ className }: { className?: string }) {
  const { t } = useText();
  const busy = useGame((s) => s.busy);
  const route = useRoute();
  const { data } = useQuery((g) => g.home());
  if (route.name === 'live') return null; // the match has its own controls
  const open = data?.settings.matchView === 'resultOnly' ? 'match.play' : 'match.watch';
  return (
    <Button kind="primary" disabled={busy} onClick={() => void continueGame()} className={className ?? ''}>
      {t(busy ? 'ui.working' : !data?.next?.isToday ? 'ui.continue' : isOpenMatch(data.next.id) ? open : 'ui.toMatch')}
    </Button>
  );
}

function Shell({ route }: { route: Route }) {
  const { t, date } = useText();
  const { data: home, failed } = useQuery((g) => g.home());
  const autoSave = home?.settings.autoSave ?? false;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.code !== 'Space' || e.repeat || parseHash(window.location.hash).name === 'live' || target.closest('button, a, input, select, textarea, summary')) return;
      e.preventDefault();
      void continueGame();
    };
    // Android may close the app at any time once it is hidden.
    const onHide = () => { if (autoSave && document.visibilityState === 'hidden') void api().save('auto').catch(console.error); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [autoSave]);
  useEffect(() => { void window.scrollTo(0, 0); }, [route.name, route.id]);

  if (!home) return <Pending failed={failed} />;
  const link = (name: RouteName, extra: string, label = `nav.${name}`) => (
    <a
      key={name} href={href(name)} aria-current={route.name === name ? 'page' : undefined}
      className={`rounded-md font-semibold ${route.name === name ? 'bg-raised text-accent' : 'text-muted hover:text-ink'} ${extra}`}
    >
      {t(label)}{name === 'inbox' && home.unread > 0 ? ` (${home.unread})` : ''}
    </a>
  );
  return (
    <div className="min-h-dvh pb-32 lg:pb-0 lg:pl-52">
      <header className="sticky top-0 z-10 border-b border-line bg-panel" style={{ boxShadow: `inset 0 4px 0 ${home.club.colors.primary}` }}>
        <div className="flex flex-wrap items-center gap-x-3 px-3 pt-3 pb-2 sm:px-5">
          <Crest club={home.club} size={32} />
          <div className="min-w-24 flex-1">
            <div className="truncate font-display text-lg leading-tight font-semibold">{home.club.name}</div>
            <div className="text-sm whitespace-nowrap text-muted">{date(home.date)}</div>
          </div>
          <nav aria-label={t('nav.more')} className="flex lg:hidden">
            {link('club', 'px-2 py-2.5 text-sm')}{link('inbox', 'px-2 py-2.5 text-sm')}{link('settings', 'px-2 py-2.5 text-sm')}
          </nav>
          <ContinueButton className="hidden lg:block" />
        </div>
      </header>
      <nav aria-label={t('nav.main')} className="fixed inset-y-0 left-0 hidden w-52 flex-col gap-1 border-r border-line bg-panel p-3 lg:flex">
        <div className="px-3 py-2 font-display text-xl font-semibold">{t('app.title')}</div>
        {NAV.map((n) => link(n, 'px-3 py-2.5'))}
      </nav>
      <main><ScreenGuard key={href(route.name, route.id)}>{screen(route)}</ScreenGuard></main>
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-panel px-2 pt-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] lg:hidden">
        <ContinueButton className="w-full" />
        <nav aria-label={t('nav.main')} className="grid grid-cols-6">
          {NAV.slice(0, 6).map((n) => link(n, 'truncate py-3 text-center text-[min(0.875rem,3.5vw)]', `nav.short.${n}`))}
        </nav>
      </div>
    </div>
  );
}

export function App() {
  const route = useRoute();
  const playing = useGame((s) => s.playing);
  const menu = route.name === 'new' ? <NewGame /> : route.name === 'saves' ? <Saves /> : route.name === 'settings' ? <Settings /> : <Start />;
  return (
    <>
      {playing && route.name !== 'new' ? <Shell route={route} /> : <main className="min-h-dvh">{menu}</main>}
      <Toast />
    </>
  );
}
