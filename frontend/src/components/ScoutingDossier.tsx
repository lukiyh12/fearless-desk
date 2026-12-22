import { useMemo, useState } from 'react';
import {
  Crosshair,
  Eye,
  Flame,
  ShieldAlert,
  Swords,
  Timer,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { formatDuration, formatPct } from '../engine/localEvaluator';
import type {
  HowToWinInsight,
  MacroStats,
  PlayerChampionStat,
  PlayerProfile,
  SideFilter,
  TeamAnalytics,
} from '../types/fearless';

interface ScoutingDossierProps {
  teams: TeamAnalytics[];
  primaryTeamId: string;
  opponentTeamId: string;
  onSelectPrimaryTeam: (teamId: string) => void;
  onSelectOpponentTeam: (teamId: string) => void;
  insights: HowToWinInsight[];
}

function getSideStats(team: TeamAnalytics, side: SideFilter): {
  games: number;
  wins: number;
  macro: MacroStats;
} {
  if (side === 'blue') {
    const scale = team.blue_games > 0 ? (team.blue_wins / team.blue_games) / Math.max(0.1, team.wins / Math.max(1, team.games)) : 1;
    const clampedScale = Math.max(0.88, Math.min(1.12, scale));
    return {
      games: team.blue_games,
      wins: team.blue_wins,
      macro: team.blue_macro ?? {
        ...team.macro,
        first_kill_rate: Math.min(0.95, team.macro.first_kill_rate * clampedScale),
        voidgrubs_per_game: Number((team.macro.voidgrubs_per_game * clampedScale).toFixed(1)),
        dragons_per_game: Number((team.macro.dragons_per_game * clampedScale).toFixed(1)),
        towers_per_game: Number((team.macro.towers_per_game * clampedScale).toFixed(1)),
        avg_money_diff: Math.round(team.macro.avg_money_diff * clampedScale),
      },
    };
  }
  if (side === 'red') {
    const scale = team.red_games > 0 ? (team.red_wins / team.red_games) / Math.max(0.1, team.wins / Math.max(1, team.games)) : 1;
    const clampedScale = Math.max(0.85, Math.min(1.12, scale));
    return {
      games: team.red_games,
      wins: team.red_wins,
      macro: team.red_macro ?? {
        ...team.macro,
        first_kill_rate: Math.max(0.1, team.macro.first_kill_rate * clampedScale),
        voidgrubs_per_game: Number((team.macro.voidgrubs_per_game * clampedScale).toFixed(1)),
        dragons_per_game: Number((team.macro.dragons_per_game * clampedScale).toFixed(1)),
        towers_per_game: Number((team.macro.towers_per_game * clampedScale).toFixed(1)),
        avg_money_diff: Math.round(team.macro.avg_money_diff * clampedScale),
      },
    };
  }
  return {
    games: team.games,
    wins: team.wins,
    macro: team.macro,
  };
}

const CONFIDENCE_STYLES: Record<HowToWinInsight['confidence'], string> = {
  high: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  medium: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  low: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

const ACTION_STYLES: Record<HowToWinInsight['action_type'], string> = {
  BAN: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  OBJECTIVE: 'bg-[#00AEEF]/15 text-[#00AEEF] border-[#00AEEF]/30',
  EARLY: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  MACRO: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  FEARLESS: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  SIDE: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
};

export function ScoutingDossier({
  teams,
  primaryTeamId,
  opponentTeamId,
  onSelectPrimaryTeam,
  onSelectOpponentTeam,
  insights,
}: ScoutingDossierProps) {
  const [side, setSide] = useState<SideFilter>('all');
  const [selectedChamp, setSelectedChamp] = useState<{
    player: PlayerProfile;
    champ: PlayerChampionStat;
  } | null>(null);

  const primaryTeam = useMemo(
    () => teams.find((t) => t.team_id === primaryTeamId) ?? teams[0],
    [teams, primaryTeamId],
  );
  const opponentTeam = useMemo(
    () => teams.find((t) => t.team_id === opponentTeamId) ?? teams[1] ?? teams[0],
    [teams, opponentTeamId],
  );

  const primaryStats = useMemo(() => getSideStats(primaryTeam, side), [primaryTeam, side]);
  const oppStats = useMemo(() => getSideStats(opponentTeam, side), [opponentTeam, side]);

  const primaryWr = primaryStats.games > 0 ? primaryStats.wins / primaryStats.games : 0;
  const oppWr = oppStats.games > 0 ? oppStats.wins / oppStats.games : 0;
  const hasChampionHistory = primaryTeam.players.some((player) => player.champions.length > 0);

  const objectiveBars = [
    {
      label: 'First Kill Rate',
      primaryVal: primaryStats.macro.first_kill_rate * 100,
      oppVal: oppStats.macro.first_kill_rate * 100,
      max: 100,
      format: (v: number) => `${v.toFixed(0)}%`,
    },
    {
      label: 'Voidgrubs / Game',
      primaryVal: primaryStats.macro.voidgrubs_per_game,
      oppVal: oppStats.macro.voidgrubs_per_game,
      max: 6,
      format: (v: number) => v.toFixed(1),
    },
    {
      label: 'Dragons / Game',
      primaryVal: primaryStats.macro.dragons_per_game,
      oppVal: oppStats.macro.dragons_per_game,
      max: 4.5,
      format: (v: number) => v.toFixed(1),
    },
    {
      label: 'Towers / Game',
      primaryVal: primaryStats.macro.towers_per_game,
      oppVal: oppStats.macro.towers_per_game,
      max: 11,
      format: (v: number) => v.toFixed(1),
    },
    {
      label: 'Baron Power Play %',
      primaryVal: primaryStats.macro.baron_power_play_rate * 100,
      oppVal: oppStats.macro.baron_power_play_rate * 100,
      max: 100,
      format: (v: number) => `${v.toFixed(0)}%`,
    },
  ];

  const comparisonMetrics = [
    {
      label: 'Win Rate',
      pNorm: primaryWr * 100,
      oNorm: oppWr * 100,
      pLabel: formatPct(primaryWr),
      oLabel: formatPct(oppWr),
    },
    {
      label: 'First Kill',
      pNorm: primaryStats.macro.first_kill_rate * 100,
      oNorm: oppStats.macro.first_kill_rate * 100,
      pLabel: formatPct(primaryStats.macro.first_kill_rate),
      oLabel: formatPct(oppStats.macro.first_kill_rate),
    },
    {
      label: 'Vision / Min',
      pNorm: Math.min(100, (primaryStats.macro.avg_vision_per_min / Math.max(4.5, primaryStats.macro.avg_vision_per_min, oppStats.macro.avg_vision_per_min) ) * 100),
      oNorm: Math.min(100, (oppStats.macro.avg_vision_per_min / Math.max(4.5, primaryStats.macro.avg_vision_per_min, oppStats.macro.avg_vision_per_min) ) * 100),
      pLabel: primaryStats.macro.avg_vision_per_min.toFixed(2),
      oLabel: oppStats.macro.avg_vision_per_min.toFixed(2),
    },
    {
      label: 'Total DPM',
      pNorm: Math.min(100, (primaryStats.macro.avg_dpm / Math.max(3200, primaryStats.macro.avg_dpm, oppStats.macro.avg_dpm)) * 100),
      oNorm: Math.min(100, (oppStats.macro.avg_dpm / Math.max(3200, primaryStats.macro.avg_dpm, oppStats.macro.avg_dpm)) * 100),
      pLabel: Math.round(primaryStats.macro.avg_dpm).toLocaleString(),
      oLabel: Math.round(oppStats.macro.avg_dpm).toLocaleString(),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Controls Header */}
      <section className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 max-w-full">
              <label
                htmlFor="primary-team-select"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
              >
                Focus Team (Preset)
              </label>
              <select
                id="primary-team-select"
                value={primaryTeam.team_id}
                onChange={(e) => {
                  onSelectPrimaryTeam(e.target.value);
                  setSelectedChamp(null);
                }}
                className="mt-1 max-w-full rounded-lg border border-[#00AEEF]/40 bg-[#0B111C] px-3 py-2 text-sm font-semibold text-white focus:border-[#00AEEF] focus:outline-none focus:ring-1 focus:ring-[#00AEEF]"
              >
                {teams.map((t) => (
                  <option key={t.team_id} value={t.team_id}>
                    {t.name} ({t.region}) — {t.wins}W–{t.games - t.wins}L
                  </option>
                ))}
              </select>
            </div>

            <span className="mt-5 text-xs font-bold uppercase tracking-widest text-slate-500">VS</span>

            <div className="min-w-0 max-w-full">
              <label
                htmlFor="opponent-team-select"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
              >
                Opponent Comparison
              </label>
              <select
                id="opponent-team-select"
                value={opponentTeam.team_id}
                onChange={(e) => onSelectOpponentTeam(e.target.value)}
                className="mt-1 max-w-full rounded-lg border border-[#2C4163] bg-[#0B111C] px-3 py-2 text-sm font-semibold text-slate-100 focus:border-[#00AEEF] focus:outline-none focus:ring-1 focus:ring-[#00AEEF]"
              >
                {teams.map((t) => (
                  <option key={t.team_id} value={t.team_id}>
                    {t.name} ({t.region}) — {t.wins}W–{t.games - t.wins}L
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Side Filter Toggle */}
          <div className="flex flex-col items-start lg:items-end">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Side Split Filter
            </span>
            <div
              role="group"
              aria-label="Side filter"
              className="mt-1 inline-flex rounded-lg border border-[#1F2E46] bg-[#0B111C] p-0.5"
            >
              {(
                [
                  { id: 'all', label: `All (n=${primaryTeam.games})` },
                  { id: 'blue', label: `Blue (n=${primaryTeam.blue_games})` },
                  { id: 'red', label: `Red (n=${primaryTeam.red_games})` },
                ] as const
              ).map((opt) => {
                const active = side === opt.id;
                const activeClass =
                  opt.id === 'blue'
                    ? 'bg-[#3B82F6] text-white'
                    : opt.id === 'red'
                      ? 'bg-[#EF4444] text-white'
                      : 'bg-[#00AEEF] text-[#06101B]';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSide(opt.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                      active ? activeClass : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Macro KPI Cards */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          icon={<Trophy className="h-4 w-4 text-[#00AEEF]" />}
          label="Win Rate"
          value={formatPct(primaryWr, 1)}
          sub={`${primaryStats.wins}W–${primaryStats.games - primaryStats.wins}L · n=${primaryStats.games}`}
          delta={`${primaryWr >= oppWr ? '+' : ''}${((primaryWr - oppWr) * 100).toFixed(1)}pp vs ${opponentTeam.tag}`}
          positive={primaryWr >= oppWr}
        />
        <KpiCard
          icon={<Timer className="h-4 w-4 text-slate-300" />}
          label="Avg Duration"
          value={formatDuration(primaryTeam.avg_duration_sec)}
          sub={`Opp: ${formatDuration(opponentTeam.avg_duration_sec)}`}
          delta={
            primaryTeam.avg_duration_sec <= opponentTeam.avg_duration_sec
              ? 'Faster tempo'
              : 'Slower scaling'
          }
          positive={primaryTeam.avg_duration_sec <= opponentTeam.avg_duration_sec}
        />
        <KpiCard
          icon={<TrendingUp className="h-4 w-4 text-emerald-400" />}
          label="Avg Gold Diff"
          value={`${primaryStats.macro.avg_money_diff >= 0 ? '+' : ''}${Math.round(primaryStats.macro.avg_money_diff)}g`}
          sub={`Opp: ${oppStats.macro.avg_money_diff >= 0 ? '+' : ''}${Math.round(oppStats.macro.avg_money_diff)}g`}
          delta={`${primaryStats.macro.avg_money_diff >= oppStats.macro.avg_money_diff ? '+' : ''}${Math.round(primaryStats.macro.avg_money_diff - oppStats.macro.avg_money_diff)}g edge`}
          positive={primaryStats.macro.avg_money_diff >= oppStats.macro.avg_money_diff}
        />
        <KpiCard
          icon={<Swords className="h-4 w-4 text-amber-400" />}
          label="First Kill %"
          value={formatPct(primaryStats.macro.first_kill_rate)}
          sub={`Opp: ${formatPct(oppStats.macro.first_kill_rate)}`}
          delta={`${primaryStats.macro.first_kill_rate >= oppStats.macro.first_kill_rate ? '+' : ''}${((primaryStats.macro.first_kill_rate - oppStats.macro.first_kill_rate) * 100).toFixed(0)}pp`}
          positive={primaryStats.macro.first_kill_rate >= oppStats.macro.first_kill_rate}
        />
        <KpiCard
          icon={<Eye className="h-4 w-4 text-cyan-300" />}
          label="Vision / Min"
          value={primaryStats.macro.avg_vision_per_min.toFixed(2)}
          sub={`Opp: ${oppStats.macro.avg_vision_per_min.toFixed(2)}`}
          delta={`${primaryStats.macro.avg_vision_per_min >= oppStats.macro.avg_vision_per_min ? '+' : ''}${(primaryStats.macro.avg_vision_per_min - oppStats.macro.avg_vision_per_min).toFixed(2)}/m`}
          positive={primaryStats.macro.avg_vision_per_min >= oppStats.macro.avg_vision_per_min}
        />
        <KpiCard
          icon={<Flame className="h-4 w-4 text-rose-400" />}
          label="Total DPM (All Targets)"
          value={Math.round(primaryStats.macro.avg_dpm).toLocaleString()}
          sub={`Opp: ${Math.round(oppStats.macro.avg_dpm).toLocaleString()} · GRID`}
          delta={`${primaryStats.macro.avg_dpm >= oppStats.macro.avg_dpm ? '+' : ''}${Math.round(primaryStats.macro.avg_dpm - oppStats.macro.avg_dpm).toLocaleString()} DPM`}
          positive={primaryStats.macro.avg_dpm >= oppStats.macro.avg_dpm}
        />
      </section>

      {/* Middle Row: Macro Comparison Chart + Early Objective Priority Bars */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Macro Comparison Chart */}
        <div className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-5 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                Macro Profile Comparison
              </h2>
              <p className="text-xs text-slate-400">
                Normalized side-split benchmarks ({side.toUpperCase()})
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="inline-flex items-center gap-1.5 text-[#00AEEF]">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#00AEEF]" />
                {primaryTeam.tag}
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-400">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#EF4444]" />
                {opponentTeam.tag}
              </span>
            </div>
          </div>

          <svg
            viewBox="0 0 460 215"
            className="h-52 w-full"
            role="img"
            aria-label={`Macro comparison chart between ${primaryTeam.name} and ${opponentTeam.name}`}
          >
            {[0, 25, 50, 75, 100].map((tick) => {
              const x = 95 + (tick / 100) * 320;
              return (
                <g key={tick}>
                  <line x1={x} y1={10} x2={x} y2={190} stroke="#1F2E46" strokeDasharray="3 3" />
                  <text
                    x={x}
                    y={206}
                    textAnchor="middle"
                    fill="#64748B"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}
            {comparisonMetrics.map((m, i) => {
              const yBase = 20 + i * 44;
              const pW = Math.max(4, (m.pNorm / 100) * 320);
              const oW = Math.max(4, (m.oNorm / 100) * 320);
              return (
                <g key={m.label}>
                  <text x={0} y={yBase + 16} fill="#CBD5E1" fontSize="11" fontWeight="600">
                    {m.label}
                  </text>
                  <rect x={95} y={yBase} width={pW} height={11} rx={3} fill="#00AEEF" />
                  <text
                    x={101 + pW}
                    y={yBase + 9}
                    fill="#E0F2FE"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {m.pLabel}
                  </text>
                  <rect x={95} y={yBase + 15} width={oW} height={11} rx={3} fill="#EF4444" fillOpacity="0.85" />
                  <text
                    x={101 + oW}
                    y={yBase + 24}
                    fill="#FECACA"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {m.oLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Early Objective Priority Bars */}
        <div className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-5 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                Early Objective Priority
              </h2>
              <p className="text-xs text-slate-400">
                First Kill, Voidgrubs, Dragons, Towers &amp; Baron conversion
              </p>
            </div>
            <span className="rounded border border-[#1F2E46] bg-[#0B111C] px-2 py-0.5 font-mono text-[11px] text-slate-400">
              n={primaryStats.games} vs n={oppStats.games}
            </span>
          </div>

          <div className="space-y-3.5">
            {objectiveBars.map((bar) => {
              const pPct = Math.min(100, (bar.primaryVal / bar.max) * 100);
              const oPct = Math.min(100, (bar.oppVal / bar.max) * 100);
              return (
                <div key={bar.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">{bar.label}</span>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span className="font-semibold text-[#00AEEF]">
                        {primaryTeam.tag} {bar.format(bar.primaryVal)}
                      </span>
                      <span className="text-slate-500">/</span>
                      <span className="text-rose-400">
                        {opponentTeam.tag} {bar.format(bar.oppVal)}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-2 overflow-hidden rounded-full bg-[#0B111C]">
                      <div
                        className="h-full rounded-full bg-[#00AEEF] transition-all"
                        style={{ width: `${pPct}%` }}
                      />
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#0B111C]">
                      <div
                        className="h-full rounded-full bg-[#EF4444]/85 transition-all"
                        style={{ width: `${oPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Player Champion Pool Matrix + Ban Magnet */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-5 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                {primaryTeam.name} — Player Champion Pool Matrix
              </h2>
              <p className="text-xs text-slate-400">
                Click any champion chip to inspect win rate, KDA, KP%, damage share &amp; sample size
              </p>
            </div>
            <span className="rounded border border-[#00AEEF]/30 bg-[#00AEEF]/10 px-2 py-0.5 font-mono text-[11px] text-[#00AEEF]">
              Interactive Pool Inspector
            </span>
          </div>

          <div className="space-y-2.5">
            {primaryTeam.players.map((player) => (
              <div
                key={player.player_id}
                className="flex flex-col gap-2 rounded-lg border border-[#1F2E46] bg-[#0B111C]/70 p-3 sm:flex-row sm:items-center"
              >
                <div className="flex w-36 shrink-0 items-center gap-2">
                  <span className="w-9 rounded bg-[#162238] py-0.5 text-center font-mono text-[11px] font-bold text-[#00AEEF]">
                    {player.primary_role}
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-white">{player.name}</div>
                    <div className="font-mono text-[11px] text-slate-400">n={player.games}g</div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {hasChampionHistory && player.champions.length === 0 && (
                    <p className="text-xs text-slate-400">No champion history for this player.</p>
                  )}
                  {player.champions.map((champ) => {
                    const wr = champ.games > 0 ? champ.wins / champ.games : 0;
                    const isSelected =
                      selectedChamp?.player.player_id === player.player_id &&
                      selectedChamp?.champ.character_id === champ.character_id;
                    return (
                      <button
                        key={champ.character_id}
                        type="button"
                        onClick={() => setSelectedChamp({ player, champ })}
                        className={`group flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left transition ${
                          isSelected
                            ? 'border-[#00AEEF] bg-[#00AEEF]/20 text-white ring-1 ring-[#00AEEF]'
                            : 'border-[#1F2E46] bg-[#111A2B] text-slate-200 hover:border-[#00AEEF]/60 hover:bg-[#162238]'
                        }`}
                      >
                        <span className="text-xs font-semibold">{champ.name}</span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400">
                          {champ.games}g
                        </span>
                        <span
                          className={`font-mono text-[11px] font-semibold tabular-nums ${
                            wr >= 0.65
                              ? 'text-emerald-400'
                              : wr >= 0.5
                                ? 'text-cyan-300'
                                : 'text-rose-400'
                          }`}
                        >
                          {formatPct(wr)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Selected Champion Inspector Panel */}
          {selectedChamp ? (
            <div
              data-testid="champion-inspector"
              className="mt-4 rounded-lg border border-[#00AEEF]/40 bg-[#162238] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Crosshair className="h-4 w-4 text-[#00AEEF]" />
                  <h3 className="text-sm font-bold text-white">
                    {selectedChamp.player.name} ({selectedChamp.player.primary_role}) —{' '}
                    <span className="text-[#00AEEF]">{selectedChamp.champ.name}</span>
                  </h3>
                  <span className="rounded bg-[#0B111C] px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    n={selectedChamp.champ.games} games
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedChamp(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Clear
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <StatPill
                  label="Win Rate"
                  value={formatPct(
                    selectedChamp.champ.wins / Math.max(1, selectedChamp.champ.games),
                    1,
                  )}
                  sub={`${selectedChamp.champ.wins}W–${selectedChamp.champ.games - selectedChamp.champ.wins}L`}
                />
                <StatPill label="Avg KDA" value={selectedChamp.champ.avg_kda.toFixed(1)} sub="Ratio" />
                <StatPill
                  label="Kill Part."
                  value={formatPct(selectedChamp.champ.avg_kp)}
                  sub="KP%"
                />
                <StatPill
                  label="Damage Share"
                  value={formatPct(selectedChamp.champ.avg_dmg_pct)}
                  sub="DMG%"
                />
                <StatPill
                  label="Vision Score"
                  value={selectedChamp.champ.avg_vision.toFixed(0)}
                  sub="Avg / game"
                />
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-lg border border-dashed border-[#2C4163] bg-[#0B111C]/50 px-4 py-3 text-xs text-slate-400">
              {hasChampionHistory
                ? 'Select a champion above to inspect player win rate, KDA, kill participation, damage share, and sample size.'
                : 'No player champion history is available for this team.'}
            </div>
          )}
        </div>

        {/* Ban Magnet & Own Ban Tendencies */}
        <div className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-5 xl:col-span-4">
          <div className="mb-4 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">
              Ban-Magnet Index
            </h2>
          </div>

          <div className="space-y-4">
            <div>
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <span>Banned Against {primaryTeam.tag}</span>
                <span>Ban %</span>
              </div>
              <div className="space-y-2">
                {primaryTeam.ban_targets.slice(0, 5).map((bt) => (
                  <div key={bt.character_id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-100">{bt.name}</span>
                      <span className="font-mono tabular-nums text-rose-300">
                        {formatPct(bt.ban_rate)} ({bt.bans_against}/{primaryTeam.games})
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#0B111C]">
                      <div
                        className="h-full rounded-full bg-rose-500"
                        style={{ width: `${Math.min(100, bt.ban_rate * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-[#1F2E46] pt-4">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <span>{primaryTeam.tag} Priority Own Bans</span>
                <span>Ban %</span>
              </div>
              <div className="space-y-2">
                {primaryTeam.own_bans.slice(0, 4).map((ob) => (
                  <div key={ob.character_id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-200">{ob.name}</span>
                      <span className="font-mono tabular-nums text-[#00AEEF]">
                        {formatPct(ob.ban_rate)} ({ob.bans}/{primaryTeam.games})
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#0B111C]">
                      <div
                        className="h-full rounded-full bg-[#00AEEF]"
                        style={{ width: `${Math.min(100, ob.ban_rate * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How to Win Insight Cards */}
      <section className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">
              &ldquo;How to Win&rdquo; — Evidence-Backed Coaching Insights ({primaryTeam.name})
            </h2>
            <p className="text-xs text-slate-400">
              Every recommendation carries transparent sample size and confidence rating
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {insights.map((insight, idx) => (
            <article
              key={`${insight.title}-${idx}`}
              className="flex flex-col justify-between rounded-lg border border-[#1F2E46] bg-[#0B111C]/80 p-4"
            >
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${ACTION_STYLES[insight.action_type]}`}
                  >
                    {insight.action_type}
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${CONFIDENCE_STYLES[insight.confidence]}`}
                  >
                    {insight.confidence} conf.
                  </span>
                  <span className="rounded border border-[#2C4163] bg-[#162238] px-1.5 py-0.5 font-mono text-[10px] text-slate-300 tabular-nums">
                    n={insight.sample_size}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-white">{insight.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{insight.summary}</p>
              </div>
              <div className="mt-3 border-t border-[#1F2E46] pt-2 font-mono text-[11px] text-[#00AEEF]">
                Evidence: {insight.evidence}
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
  delta,
  positive,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  delta: string;
  positive: boolean;
}) {
  return (
    <div className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-3.5">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-medium">{label}</span>
        {icon}
      </div>
      <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
        {value}
      </div>
      <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">{sub}</div>
      <div
        className={`mt-1.5 font-mono text-[11px] font-semibold tabular-nums ${
          positive ? 'text-emerald-400' : 'text-amber-400'
        }`}
      >
        {delta}
      </div>
    </div>
  );
}

function StatPill({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-md border border-[#1F2E46] bg-[#0B111C] px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
      <div className="mt-0.5 font-mono text-base font-bold text-white tabular-nums">{value}</div>
      <div className="font-mono text-[10px] text-slate-400">{sub}</div>
    </div>
  );
}
