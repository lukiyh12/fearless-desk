import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, Database, FileOutput, RotateCw, Shield, Swords } from 'lucide-react';
import { apiClient, type FearlessApiClient } from './api/client';
import { FearlessDraftRoom } from './components/FearlessDraftRoom';
import { MatchPrepExport } from './components/MatchPrepExport';
import { ScoutingDossier } from './components/ScoutingDossier';
import {
  createEmptyGameDraft,
  createSampleSeriesDrafts,
  SYNTHETIC_CHAMPIONS,
  SYNTHETIC_COVERAGE,
  SYNTHETIC_TEAMS,
} from './data/demoData';
import {
  computeTeamScoutingLocally,
  evaluateDraftLocally,
  generateBriefLocally,
} from './engine/localEvaluator';
import type {
  ChampionMeta,
  CoverageInfo,
  DataSource,
  GameDraftState,
  SeriesFormat,
  TeamAnalytics,
} from './types/fearless';

export type NavTab = 'scouting' | 'draft' | 'export';

interface AppProps {
  client?: FearlessApiClient;
  initialTab?: NavTab;
}

export function App({ client = apiClient, initialTab = 'scouting' }: AppProps) {
  const [activeTab, setActiveTab] = useState<NavTab>(initialTab);
  const [dataSource, setDataSource] = useState<DataSource>('synthetic_demo');
  const [coverage, setCoverage] = useState<CoverageInfo>(SYNTHETIC_COVERAGE);
  const [teams, setTeams] = useState<TeamAnalytics[]>(SYNTHETIC_TEAMS);
  const [champions, setChampions] = useState<ChampionMeta[]>(SYNTHETIC_CHAMPIONS);

  const [connection, setConnection] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retryCount, setRetryCount] = useState(0);

  const [primaryTeamId, setPrimaryTeamId] = useState(SYNTHETIC_TEAMS[0].team_id);
  const [opponentTeamId, setOpponentTeamId] = useState(SYNTHETIC_TEAMS[1].team_id);
  const [format, setFormat] = useState<SeriesFormat>('bo5');
  const [activeGame, setActiveGame] = useState(3);
  const [blueTeamId, setBlueTeamId] = useState(SYNTHETIC_TEAMS[0].team_id);
  const [redTeamId, setRedTeamId] = useState(SYNTHETIC_TEAMS[1].team_id);
  const [seriesDrafts, setSeriesDrafts] = useState<GameDraftState[]>(() => createSampleSeriesDrafts());

  useEffect(() => {
    let cancelled = false;
    setConnection('loading');

    async function hydrate() {
      try {
        const health = await client.getHealth();
        if (cancelled) return;
        const [loadedTeams, loadedChamps] = await Promise.all([
          client.getTeams(),
          client.getChampions(),
        ]);
        if (cancelled) return;
        const first = loadedTeams[0];
        const rival = (health.data_source === 'grid_local'
          ? loadedTeams.slice(1).find((team) => /flyquest/i.test(team.name))
          : undefined) ?? loadedTeams[1] ?? first;
        const keepOrDefault = (id: string, fallback: string) =>
          loadedTeams.some((team) => team.team_id === id) ? id : fallback;

        setPrimaryTeamId((id) => keepOrDefault(id, first?.team_id ?? ''));
        setBlueTeamId((id) => keepOrDefault(id, first?.team_id ?? ''));
        setOpponentTeamId((id) => keepOrDefault(id, rival?.team_id ?? ''));
        setRedTeamId((id) => keepOrDefault(id, rival?.team_id ?? ''));
        setDataSource(health.data_source);
        if (health.coverage) setCoverage(health.coverage);
        setTeams(loadedTeams);
        setChampions(loadedChamps);
        setConnection('ready');
      } catch {
        if (!cancelled) setConnection('error');
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [client, retryCount]);

  const currentDraft = seriesDrafts[activeGame - 1];

  const draftRequest = useMemo(() => {
    const prior_games_picks: string[][] = [];
    for (let g = 0; g < activeGame - 1; g++) {
      const gd = seriesDrafts[g];
      if (!gd) continue;
      prior_games_picks.push(
        [...gd.bluePicks, ...gd.redPicks].filter((c): c is string => Boolean(c)),
      );
    }
    return {
      format,
      game_number: activeGame,
      blue_team_id: blueTeamId,
      red_team_id: redTeamId,
      prior_games_picks,
      blue_bans: currentDraft.blueBans.filter((c): c is string => Boolean(c)),
      red_bans: currentDraft.redBans.filter((c): c is string => Boolean(c)),
      blue_picks: currentDraft.bluePicks.filter((c): c is string => Boolean(c)),
      red_picks: currentDraft.redPicks.filter((c): c is string => Boolean(c)),
    };
  }, [format, activeGame, blueTeamId, redTeamId, seriesDrafts, currentDraft]);

  const blueTeam = teams.find((t) => t.team_id === blueTeamId) ?? teams[0];
  const redTeam = teams.find((t) => t.team_id === redTeamId) ?? teams[1] ?? teams[0];
  const primaryTeam = teams.find((t) => t.team_id === primaryTeamId) ?? teams[0];
  const isLive = dataSource === 'grid_local';
  const connected = connection === 'ready';
  const hasMatchup = teams.length >= 2;
  const sameTeamMatchup = hasMatchup && blueTeamId === redTeamId;
  const canAnalyzeMatchup = hasMatchup && !sameTeamMatchup;

  const loadPrimary = useCallback(
    () => connected && activeTab === 'scouting' && primaryTeamId ? client.getTeamScouting(primaryTeamId) : null,
    [client, connected, activeTab, primaryTeamId],
  );
  const loadMatchup = useCallback(
    () => connected && activeTab === 'export' && canAnalyzeMatchup
      ? Promise.all([client.getTeamScouting(blueTeamId), client.getTeamScouting(redTeamId)])
      : null,
    [client, connected, activeTab, canAnalyzeMatchup, blueTeamId, redTeamId],
  );
  const loadEvaluation = useCallback(
    () => connected && isLive && canAnalyzeMatchup && activeTab !== 'scouting' ? client.evaluateDraft(draftRequest) : null,
    [client, connected, isLive, canAnalyzeMatchup, activeTab, draftRequest],
  );
  const loadBrief = useCallback(
    () => connected && isLive && canAnalyzeMatchup && activeTab === 'export' ? client.exportBrief(draftRequest) : null,
    [client, connected, isLive, canAnalyzeMatchup, activeTab, draftRequest],
  );
  const primary = useApiResult(loadPrimary);
  const matchup = useApiResult(loadMatchup);
  const liveEvaluation = useApiResult(loadEvaluation);
  const liveBrief = useApiResult(loadBrief);

  const primaryInsights = primary?.value?.how_to_win ?? localInsights(primaryTeam);
  const blueInsights = matchup?.value?.[0].how_to_win ?? localInsights(blueTeam);
  const redInsights = matchup?.value?.[1].how_to_win ?? localInsights(redTeam);
  const localEvaluation = useMemo(
    () => hasMatchup ? evaluateDraftLocally(draftRequest, teams, champions) : null,
    [draftRequest, hasMatchup, teams, champions],
  );
  const evaluation = liveEvaluation?.value ?? localEvaluation;
  const localBrief = useMemo(
    () => canAnalyzeMatchup && activeTab === 'export' ? generateBriefLocally(draftRequest, teams, champions).markdown : '',
    [draftRequest, canAnalyzeMatchup, teams, champions, activeTab],
  );
  const briefMarkdown = liveBrief?.value?.markdown ?? localBrief;
  const apiError = connection === 'error'
    ? isLive ? 'Could not refresh the API. Showing the last loaded data with local analysis.'
      : 'Could not load the API. You can keep working with synthetic demo data.'
    : primary?.error || matchup?.error || liveEvaluation?.error || liveBrief?.error
      ? 'Could not load API analysis for this view. Showing local analysis instead.'
      : null;

  const handleFormatChange = (nextFormat: SeriesFormat) => {
    setFormat(nextFormat);
    if (nextFormat === 'bo3' && activeGame > 3) {
      setActiveGame(3);
    }
  };

  const handleUpdateSlot = (
    gameIndex: number,
    side: 'blue' | 'red',
    type: 'ban' | 'pick',
    slotIndex: number,
    champion: string | null,
  ) => {
    setSeriesDrafts((prev) =>
      prev.map((gd, idx) => {
        if (idx === gameIndex) {
          const next: GameDraftState = {
            blueBans: [...gd.blueBans],
            redBans: [...gd.redBans],
            bluePicks: [...gd.bluePicks],
            redPicks: [...gd.redPicks],
          };
          if (side === 'blue' && type === 'ban') next.blueBans[slotIndex] = champion;
          if (side === 'red' && type === 'ban') next.redBans[slotIndex] = champion;
          if (side === 'blue' && type === 'pick') next.bluePicks[slotIndex] = champion;
          if (side === 'red' && type === 'pick') next.redPicks[slotIndex] = champion;
          return next;
        }
        // Fearless rule: a champion picked in an earlier game is locked out of all subsequent games
        if (idx > gameIndex && type === 'pick' && champion !== null) {
          const strip = (slots: (string | null)[]) =>
            slots.map((s) => (s === champion ? null : s));
          return {
            blueBans: strip(gd.blueBans),
            redBans: strip(gd.redBans),
            bluePicks: strip(gd.bluePicks),
            redPicks: strip(gd.redPicks),
          };
        }
        return gd;
      }),
    );
  };

  const handleResetCurrentGame = () => {
    setSeriesDrafts((prev) =>
      prev.map((gd, idx) => (idx === activeGame - 1 ? createEmptyGameDraft() : gd)),
    );
  };

  const handleSwapSides = () => {
    setBlueTeamId(redTeamId);
    setRedTeamId(blueTeamId);
  };

  return (
    <div className="min-h-screen bg-[#0B111C] text-slate-100">
      {/* Top War Room Navigation */}
      <header className="no-print sticky top-0 z-40 border-b border-[#1F2E46] bg-[#0B111C]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#00AEEF]/40 bg-[#00AEEF]/15 text-[#00AEEF]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-white">
                  FearlessDesk
                </span>
                <span className="rounded bg-[#00AEEF]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#00AEEF]">
                  C9 KIA WAR ROOM
                </span>
              </div>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Macro Scouting &amp; Bo3/Bo5 Fearless Draft Intelligence
              </p>
            </div>
          </div>

          {/* 3 Crisp View Tabs */}
          <nav aria-label="Primary views" className="order-last grid w-full grid-cols-3 gap-1 rounded-xl border border-[#1F2E46] bg-[#111A2B] p-1 md:order-none md:flex md:w-auto">
            <NavTabButton
              active={activeTab === 'scouting'}
              onClick={() => setActiveTab('scouting')}
              icon={<BarChart3 className="h-4 w-4" />}
              label="Scouting Dossier"
            />
            <NavTabButton
              active={activeTab === 'draft'}
              onClick={() => setActiveTab('draft')}
              icon={<Swords className="h-4 w-4" />}
              label="Fearless Draft War Room"
            />
            <NavTabButton
              active={activeTab === 'export'}
              onClick={() => setActiveTab('export')}
              icon={<FileOutput className="h-4 w-4" />}
              label="Match Prep Export"
            />
          </nav>

          {/* Data Mode Badge */}
          <div
            data-testid="data-mode-badge"
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              isLive
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            <span>{isLive ? 'Live GRID Cache' : 'Demo Data (Synthetic)'}</span>
            <span className="hidden border-l border-current/25 pl-2 font-mono text-[10px] opacity-80 tabular-nums md:inline">
              {coverage.series_count}s · {coverage.valid_games}g
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] space-y-4 px-4 py-4 sm:px-6 sm:py-6">
        {connection === 'loading' && (
          <div role="status" className="no-print rounded-xl border border-[#1F2E46] bg-[#111A2B] p-3 text-xs text-slate-300">
            Checking for API data… {isLive ? 'Last loaded data is still available.' : 'Demo data is ready to use.'}
            <div aria-hidden="true" className="mt-2 flex gap-2 motion-safe:animate-pulse">
              <span className="h-2 w-24 rounded bg-[#2C4163]" />
              <span className="h-2 w-16 rounded bg-[#2C4163]" />
              <span className="hidden h-2 w-20 rounded bg-[#2C4163] sm:block" />
            </div>
          </div>
        )}
        {apiError && (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
            <p role="alert" className="flex items-start gap-2">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              {apiError}
            </p>
            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs font-semibold hover:bg-amber-500/15"
            >
              <RotateCw aria-hidden="true" className="h-3.5 w-3.5" />
              Retry API
            </button>
          </div>
        )}
        {sameTeamMatchup && activeTab !== 'scouting' && (
          <p role="alert" className="no-print flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Pick two different teams for Blue and Red{activeTab === 'export' ? ' in the Fearless Draft War Room' : ''}.</span>
          </p>
        )}

        {(teams.length === 0 || (activeTab !== 'scouting' && !hasMatchup)) && (
          <section className="rounded-xl border border-dashed border-[#2C4163] bg-[#111A2B] p-6 text-sm text-slate-300">
            <h2 className="mb-1 font-bold text-white">
              {teams.length === 0 ? 'No team data available' : 'Two teams are needed'}
            </h2>
            <p>{teams.length === 0 ? 'The API returned no teams to scout or draft with.' : 'Only one team is available. Open Scouting Dossier to review its history.'}</p>
          </section>
        )}

        {activeTab === 'scouting' && primaryTeam && (
          <ScoutingDossier
            teams={teams}
            primaryTeamId={primaryTeamId}
            opponentTeamId={opponentTeamId}
            onSelectPrimaryTeam={setPrimaryTeamId}
            onSelectOpponentTeam={setOpponentTeamId}
            insights={primaryInsights}
          />
        )}

        {activeTab === 'draft' && evaluation && (
          <FearlessDraftRoom
            teams={teams}
            champions={champions}
            format={format}
            onFormatChange={handleFormatChange}
            activeGame={activeGame}
            onActiveGameChange={setActiveGame}
            blueTeamId={blueTeamId}
            redTeamId={redTeamId}
            onBlueTeamChange={setBlueTeamId}
            onRedTeamChange={setRedTeamId}
            onSwapSides={handleSwapSides}
            seriesDrafts={seriesDrafts}
            onUpdateSlot={handleUpdateSlot}
            onResetCurrentGame={handleResetCurrentGame}
            onLoadSampleSeries={() => {
              setSeriesDrafts(createSampleSeriesDrafts());
              setActiveGame(3);
            }}
            evaluation={evaluation}
          />
        )}

        {activeTab === 'export' && canAnalyzeMatchup && evaluation && (
          <MatchPrepExport
            blueTeam={blueTeam}
            redTeam={redTeam}
            format={format}
            activeGame={activeGame}
            currentDraft={currentDraft}
            evaluation={evaluation}
            opponentInsights={redInsights}
            selfInsights={blueInsights}
            markdown={briefMarkdown}
            dataSource={dataSource}
          />
        )}
      </main>
    </div>
  );
}

function NavTabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`inline-flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-center text-[11px] font-bold transition sm:flex-row sm:gap-1.5 sm:px-3 sm:text-xs ${
        active
          ? 'bg-[#00AEEF] text-[#06101B] shadow-sm'
          : 'text-slate-300 hover:bg-[#162238] hover:text-white'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function localInsights(team: TeamAnalytics | undefined) {
  return team ? computeTeamScoutingLocally(team).how_to_win : [];
}

function useApiResult<T>(load: () => Promise<T> | null) {
  const [result, setResult] = useState<{ load: typeof load; value?: T; error?: true } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const request = load();
    request?.then(
      (value) => { if (!cancelled) setResult({ load, value }); },
      () => { if (!cancelled) setResult({ load, error: true }); },
    );
    return () => {
      cancelled = true;
    };
  }, [load]);
  return result?.load === load ? result : null;
}

export default App;
