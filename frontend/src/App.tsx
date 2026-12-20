import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Database, FileOutput, Shield, Swords } from 'lucide-react';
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
  DraftEvaluateResponse,
  GameDraftState,
  HowToWinInsight,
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
  const [hydrated, setHydrated] = useState<boolean>(false);

  // Scouting state (Cloud9 Kia preset first)
  const [primaryTeamId, setPrimaryTeamId] = useState<string>(SYNTHETIC_TEAMS[0].team_id);
  const [opponentTeamId, setOpponentTeamId] = useState<string>(SYNTHETIC_TEAMS[1].team_id);
  const [primaryInsights, setPrimaryInsights] = useState<HowToWinInsight[]>(
    () => computeTeamScoutingLocally(SYNTHETIC_TEAMS[0]).how_to_win,
  );
  const [blueInsights, setBlueInsights] = useState<HowToWinInsight[]>(
    () => computeTeamScoutingLocally(SYNTHETIC_TEAMS[0]).how_to_win,
  );
  const [redInsights, setRedInsights] = useState<HowToWinInsight[]>(
    () => computeTeamScoutingLocally(SYNTHETIC_TEAMS[1]).how_to_win,
  );

  // Fearless Draft state
  const [format, setFormat] = useState<SeriesFormat>('bo5');
  const [activeGame, setActiveGame] = useState<number>(3);
  const [blueTeamId, setBlueTeamId] = useState<string>(SYNTHETIC_TEAMS[0].team_id);
  const [redTeamId, setRedTeamId] = useState<string>(SYNTHETIC_TEAMS[1].team_id);
  const [seriesDrafts, setSeriesDrafts] = useState<GameDraftState[]>(() => createSampleSeriesDrafts());

  // Bootstrap from live API if reachable, otherwise remain cleanly on synthetic demo fixture
  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      const health = await client.getHealth();
      if (cancelled) return;
      setDataSource(health.data_source);
      if (health.coverage) setCoverage(health.coverage);

      const [loadedTeams, loadedChamps] = await Promise.all([
        client.getTeams(),
        client.getChampions(),
      ]);
      if (cancelled) return;
      if (loadedTeams.length > 0) {
        setTeams(loadedTeams);
        setPrimaryTeamId(loadedTeams[0].team_id);
        setBlueTeamId(loadedTeams[0].team_id);
        if (loadedTeams.length > 1) {
          const rival =
            health.data_source === 'grid_local'
              ? loadedTeams.find((t) => /flyquest/i.test(t.name) && t.team_id !== loadedTeams[0].team_id) ??
                loadedTeams[1]
              : loadedTeams[1];
          setOpponentTeamId(rival.team_id);
          setRedTeamId(rival.team_id);
        }
      }
      if (loadedChamps.length > 0) {
        setChampions(loadedChamps);
      }
      setHydrated(true);
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [client]);

  // Fetch scouting insights for Scouting Dossier focus team and active Draft Blue/Red teams
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    async function loadScouting() {
      const [pRes, bRes, rRes] = await Promise.all([
        client.getTeamScouting(primaryTeamId),
        client.getTeamScouting(blueTeamId),
        client.getTeamScouting(redTeamId),
      ]);
      if (cancelled) return;
      setPrimaryInsights(pRes.how_to_win);
      setBlueInsights(bRes.how_to_win);
      setRedInsights(rRes.how_to_win);
    }
    void loadScouting();
    return () => {
      cancelled = true;
    };
  }, [client, hydrated, primaryTeamId, blueTeamId, redTeamId]);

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

  // Immediate deterministic evaluation for zero-latency UI, synced with API when live
  const localEvaluation = useMemo(
    () => evaluateDraftLocally(draftRequest, teams, champions),
    [draftRequest, teams, champions],
  );
  const [liveEvaluation, setLiveEvaluation] = useState<DraftEvaluateResponse | null>(null);

  useEffect(() => {
    if (!hydrated || dataSource !== 'grid_local') {
      setLiveEvaluation(null);
      return;
    }
    let cancelled = false;
    client.evaluateDraft(draftRequest).then((res) => {
      if (!cancelled) setLiveEvaluation(res);
    });
    return () => {
      cancelled = true;
    };
  }, [client, hydrated, dataSource, draftRequest]);

  const evaluation = liveEvaluation ?? localEvaluation;

  // Brief Markdown (instant local generation, synced with live API if active)
  const localBrief = useMemo(
    () => generateBriefLocally(draftRequest, teams, champions).markdown,
    [draftRequest, teams, champions],
  );
  const [liveBrief, setLiveBrief] = useState<string | null>(null);

  useEffect(() => {
    if (!hydrated || dataSource !== 'grid_local') {
      setLiveBrief(null);
      return;
    }
    let cancelled = false;
    client.exportBrief(draftRequest).then((res) => {
      if (!cancelled && res.markdown) setLiveBrief(res.markdown);
    });
    return () => {
      cancelled = true;
    };
  }, [client, hydrated, dataSource, draftRequest]);

  const briefMarkdown = liveBrief ?? localBrief;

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

  const blueTeam = teams.find((t) => t.team_id === blueTeamId) ?? teams[0];
  const redTeam = teams.find((t) => t.team_id === redTeamId) ?? teams[1] ?? teams[0];

  const isLive = dataSource === 'grid_local';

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
          <nav aria-label="Primary views" className="flex items-center gap-1 rounded-xl border border-[#1F2E46] bg-[#111A2B] p-1">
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
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        {activeTab === 'scouting' && (
          <ScoutingDossier
            teams={teams}
            primaryTeamId={primaryTeamId}
            opponentTeamId={opponentTeamId}
            onSelectPrimaryTeam={setPrimaryTeamId}
            onSelectOpponentTeam={setOpponentTeamId}
            insights={primaryInsights}
          />
        )}

        {activeTab === 'draft' && (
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

        {activeTab === 'export' && (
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
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
        active
          ? 'bg-[#00AEEF] text-[#06101B] shadow-sm'
          : 'text-slate-300 hover:bg-[#162238] hover:text-white'
      }`}
    >
      {icon}
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

export default App;
