import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Lock,
  PlusCircle,
  RotateCcw,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { ROLES } from '../data/demoData';
import type {
  ChampionMeta,
  DepletionAlert,
  DepletionStatus,
  DraftEvaluateResponse,
  GameDraftState,
  Role,
  SeriesFormat,
  TeamAnalytics,
} from '../types/fearless';
import { ActiveDraftSlot, ChampionDrawer } from './ChampionDrawer';

interface FearlessDraftRoomProps {
  teams: TeamAnalytics[];
  champions: ChampionMeta[];
  format: SeriesFormat;
  onFormatChange: (format: SeriesFormat) => void;
  activeGame: number;
  onActiveGameChange: (game: number) => void;
  blueTeamId: string;
  redTeamId: string;
  onBlueTeamChange: (id: string) => void;
  onRedTeamChange: (id: string) => void;
  onSwapSides: () => void;
  seriesDrafts: GameDraftState[];
  onUpdateSlot: (
    gameIndex: number,
    side: 'blue' | 'red',
    type: 'ban' | 'pick',
    slotIndex: number,
    champion: string | null,
  ) => void;
  onResetCurrentGame: () => void;
  onLoadSampleSeries: () => void;
  evaluation: DraftEvaluateResponse;
}

const DEPLETION_BADGE: Record<DepletionStatus, string> = {
  OK: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  WARNING: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  CRITICAL: 'border-rose-500/50 bg-rose-500/20 text-rose-300',
};

export function FearlessDraftRoom({
  teams,
  champions,
  format,
  onFormatChange,
  activeGame,
  onActiveGameChange,
  blueTeamId,
  redTeamId,
  onBlueTeamChange,
  onRedTeamChange,
  onSwapSides,
  seriesDrafts,
  onUpdateSlot,
  onResetCurrentGame,
  onLoadSampleSeries,
  evaluation,
}: FearlessDraftRoomProps) {
  const [drawerSlot, setDrawerSlot] = useState<ActiveDraftSlot | null>(null);
  const [waterfallOpen, setWaterfallOpen] = useState(true);
  const [recTab, setRecTab] = useState<'bans' | 'picks'>('bans');
  const [applyFeedback, setApplyFeedback] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const shortcutsButton = useRef<HTMLButtonElement>(null);
  const closeShortcutsButton = useRef<HTMLButtonElement>(null);

  const maxGames = format === 'bo3' ? 3 : 5;
  const gameIdx = activeGame - 1;
  const currentDraft = seriesDrafts[gameIdx];

  useEffect(() => {
    if (shortcutsOpen) closeShortcutsButton.current?.focus();
  }, [shortcutsOpen]);

  function closeShortcuts() {
    setShortcutsOpen(false);
    shortcutsButton.current?.focus();
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || drawerSlot) return;
      if (shortcutsOpen && event.key === 'Escape') {
        event.preventDefault();
        closeShortcuts();
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement && (
        target.isContentEditable || target.closest('input, textarea, select, [role="textbox"], [contenteditable]:not([contenteditable="false"])')
      )) return;
      if (event.key === '?') {
        event.preventDefault();
        if (shortcutsOpen) closeShortcuts();
        else setShortcutsOpen(true);
        return;
      }
      if (shortcutsOpen) return;
      const nextGame = event.key === '[' ? activeGame - 1
        : event.key === ']' ? activeGame + 1
        : /^[1-5]$/.test(event.key) ? Number(event.key)
        : null;
      if (nextGame !== null && nextGame >= 1 && nextGame <= maxGames) {
        event.preventDefault();
        onActiveGameChange(nextGame);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [activeGame, drawerSlot, maxGames, onActiveGameChange, shortcutsOpen]);

  const blueTeam = useMemo(
    () => teams.find((t) => t.team_id === blueTeamId) ?? teams[0],
    [teams, blueTeamId],
  );
  const redTeam = useMemo(
    () => teams.find((t) => t.team_id === redTeamId) ?? teams[1] ?? teams[0],
    [teams, redTeamId],
  );

  // Map every champion locked from prior games -> game number (1-based)
  const lockedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (let g = 0; g < gameIdx; g++) {
      const gd = seriesDrafts[g];
      if (!gd) continue;
      for (const c of [...gd.bluePicks, ...gd.redPicks]) {
        if (c && !map.has(c)) {
          map.set(c, g + 1);
        }
      }
    }
    return map;
  }, [seriesDrafts, gameIdx]);

  const currentDraftUsed = useMemo(() => {
    const set = new Set<string>();
    for (const c of [
      ...currentDraft.blueBans,
      ...currentDraft.redBans,
      ...currentDraft.bluePicks,
      ...currentDraft.redPicks,
    ]) {
      if (c) set.add(c);
    }
    return set;
  }, [currentDraft]);

  const handleSelectChampion = (champName: string) => {
    if (!drawerSlot) return;
    onUpdateSlot(gameIdx, drawerSlot.side, drawerSlot.type, drawerSlot.index, champName);
    setDrawerSlot(null);
  };

  const handleApplyRecommendation = (champName: string, kind: 'ban' | 'pick', role: Role) => {
    const blueSlots = kind === 'ban' ? currentDraft.blueBans : currentDraft.bluePicks;
    const redSlots = kind === 'ban' ? currentDraft.redBans : currentDraft.redPicks;

    const blueFilled = blueSlots.filter(Boolean).length;
    const redFilled = redSlots.filter(Boolean).length;
    const preferredSide: 'blue' | 'red' = blueFilled <= redFilled ? 'blue' : 'red';
    const secondarySide: 'blue' | 'red' = preferredSide === 'blue' ? 'red' : 'blue';

    const findSlotForSide = (side: 'blue' | 'red'): number => {
      const slots = side === 'blue' ? blueSlots : redSlots;
      if (kind === 'pick') {
        const roleIdx = ROLES.indexOf(role);
        if (roleIdx !== -1 && slots[roleIdx] === null) {
          return roleIdx;
        }
      }
      return slots.findIndex((s) => s === null);
    };

    let targetSide: 'blue' | 'red' | null = null;
    let targetIdx = findSlotForSide(preferredSide);
    if (targetIdx !== -1) {
      targetSide = preferredSide;
    } else {
      targetIdx = findSlotForSide(secondarySide);
      if (targetIdx !== -1) {
        targetSide = secondarySide;
      }
    }

    if (targetSide && targetIdx !== -1) {
      onUpdateSlot(gameIdx, targetSide, kind, targetIdx, champName);
      setApplyFeedback(
        `Applied ${champName} to ${targetSide === 'blue' ? 'Blue' : 'Red'} ${
          kind === 'ban' ? `Ban ${targetIdx + 1}` : `Pick ${targetIdx + 1} (${ROLES[targetIdx]})`
        }`,
      );
      window.setTimeout(() => setApplyFeedback(null), 2600);
    }
  };

  const blueAlerts = evaluation.depletion_alerts.filter((a) => a.side === 'blue');
  const redAlerts = evaluation.depletion_alerts.filter((a) => a.side === 'red');
  const { win_probability: wp } = evaluation;

  return (
    <div className="space-y-5">
      {/* Series & Game Selector Bar */}
      <section className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-4">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          {/* Format & Game Tabs */}
          <div className="relative flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Series format"
              className="inline-flex rounded-lg border border-[#1F2E46] bg-[#0B111C] p-0.5"
            >
              {(['bo3', 'bo5'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={format === f}
                  onClick={() => onFormatChange(f)}
                  className={`rounded-md px-3 py-1.5 font-mono text-xs font-bold uppercase transition ${
                    format === f
                      ? 'bg-[#00AEEF] text-[#06101B]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {f.toUpperCase()}
                </button>
              ))}
            </div>

            <div
              role="tablist"
              aria-label="Series game selector"
              className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#1F2E46] bg-[#0B111C] p-1"
            >
              {Array.from({ length: maxGames }, (_, i) => i + 1).map((g) => {
                const gDraft = seriesDrafts[g - 1];
                const pickCount =
                  gDraft.bluePicks.filter(Boolean).length + gDraft.redPicks.filter(Boolean).length;
                const active = activeGame === g;
                return (
                  <button
                    key={g}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onActiveGameChange(g)}
                    className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 font-mono text-xs font-bold transition sm:px-3 ${
                      active
                        ? 'bg-[#1E3A5F] text-white ring-1 ring-[#00AEEF]'
                        : 'text-slate-400 hover:bg-[#162238] hover:text-slate-100'
                    }`}
                  >
                    <span>G{g}</span>
                    <span className="hidden text-[10px] font-normal text-slate-400 tabular-nums sm:inline">
                      {pickCount}/10
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="sm:relative">
              <button
                ref={shortcutsButton}
                type="button"
                aria-label="Draft keyboard shortcuts"
                aria-expanded={shortcutsOpen}
                aria-haspopup="dialog"
                aria-keyshortcuts="?"
                onClick={() => shortcutsOpen ? closeShortcuts() : setShortcutsOpen(true)}
                className="rounded-lg border border-[#2C4163] bg-[#0B111C] px-2.5 py-1.5 font-mono text-xs font-bold text-slate-300 hover:border-[#00AEEF] hover:text-white"
              >
                ?
              </button>
              {shortcutsOpen && (
                <div
                  role="dialog"
                  aria-label="Draft keyboard shortcuts"
                  className="absolute left-0 top-full z-30 mt-2 w-60 max-w-full rounded-lg border border-[#2C4163] bg-[#111A2B] p-3 text-xs text-slate-300 shadow-xl sm:left-auto sm:right-0 sm:max-w-none"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h2 className="font-bold text-white">Draft shortcuts</h2>
                    <button
                      ref={closeShortcutsButton}
                      type="button"
                      onClick={closeShortcuts}
                      aria-label="Close shortcuts"
                      className="rounded p-1 hover:bg-[#162238] hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <dl className="grid grid-cols-[4rem_1fr] gap-2">
                    <dt><kbd>1</kbd>–<kbd>{maxGames}</kbd></dt><dd>Jump to a game</dd>
                    <dt><kbd>[</kbd> / <kbd>]</kbd></dt><dd>Previous / next game</dd>
                    <dt><kbd>?</kbd> / <kbd>Esc</kbd></dt><dd>Toggle / close this guide</dd>
                  </dl>
                </div>
              )}
            </div>
          </div>

          {/* Blue / Red Team Matchup & Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Blue side team"
              value={blueTeam.team_id}
              onChange={(e) => onBlueTeamChange(e.target.value)}
              className="min-w-0 max-w-full rounded-lg border border-[#3B82F6]/50 bg-[#0B111C] px-2.5 py-1.5 text-xs font-semibold text-[#93C5FD] focus:border-[#3B82F6] focus:outline-none"
            >
              {teams.map((t) => (
                <option key={t.team_id} value={t.team_id}>
                  BLUE: {t.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onSwapSides}
              title="Swap Blue and Red sides"
              aria-label="Swap Blue and Red sides"
              className="rounded-lg border border-[#2C4163] bg-[#0B111C] p-1.5 text-slate-300 hover:border-[#00AEEF] hover:text-white"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>

            <select
              aria-label="Red side team"
              value={redTeam.team_id}
              onChange={(e) => onRedTeamChange(e.target.value)}
              className="min-w-0 max-w-full rounded-lg border border-[#EF4444]/50 bg-[#0B111C] px-2.5 py-1.5 text-xs font-semibold text-[#FCA5A5] focus:border-[#EF4444] focus:outline-none"
            >
              {teams.map((t) => (
                <option key={t.team_id} value={t.team_id}>
                  RED: {t.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onLoadSampleSeries}
              className="rounded-lg border border-[#2C4163] bg-[#162238] px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#00AEEF] hover:text-white"
            >
              Sample Bo5
            </button>

            <button
              type="button"
              onClick={onResetCurrentGame}
              className="inline-flex items-center gap-1 rounded-lg border border-[#2C4163] bg-[#0B111C] px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-rose-400 hover:text-rose-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear G{activeGame}
            </button>
          </div>
        </div>
      </section>

      {/* Live Fearless Locked Champions Strip */}
      <section
        data-testid="fearless-locked-strip"
        className="rounded-xl border border-rose-500/30 bg-[#111A2B] px-4 py-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Lock className="h-4 w-4 text-rose-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-rose-200">
              Fearless Locked Champions (Prior Games G1–G{Math.max(1, activeGame - 1)})
            </h2>
            <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-300 tabular-nums">
              {lockedMap.size} LOCKED
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Unavailable to both teams for the remainder of the series
          </span>
        </div>

        {lockedMap.size > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {Array.from(lockedMap.entries()).map(([champName, srcGame]) => (
              <span
                key={champName}
                className="inline-flex items-center gap-1.5 rounded border border-rose-500/30 bg-rose-950/40 px-2 py-1 font-mono text-[11px] text-rose-200"
              >
                <span className="rounded bg-rose-500/25 px-1 text-[10px] font-bold text-rose-300">
                  G{srcGame}
                </span>
                <span className="line-through opacity-85">{champName}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-1.5 text-xs text-slate-400">
            No champions locked yet — picks made in Game 1 will lock out automatically in Games 2–{maxGames}.
          </p>
        )}
      </section>

      {/* Prominent Live Win-Rate Impact Tug-of-War Bar + Expandable Factor Breakdown Waterfall */}
      <section className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#00AEEF]" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-white">
              Live Draft Win-Rate Impact — Game {activeGame}
            </h2>
            <span className="rounded border border-[#2C4163] bg-[#0B111C] px-2 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
              {wp.delta_from_base >= 0 ? '+' : ''}
              {wp.delta_from_base.toFixed(1)}% vs 50/50
            </span>
          </div>

          <button
            type="button"
            onClick={() => setWaterfallOpen((prev) => !prev)}
            aria-expanded={waterfallOpen}
            className="inline-flex items-center gap-1 rounded-md border border-[#2C4163] bg-[#0B111C] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-[#00AEEF]"
          >
            Factor Waterfall
            {waterfallOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Tug-of-war bar */}
        <div className="mt-3">
          <div className="mb-1.5 grid grid-cols-2 gap-2 font-mono tabular-nums">
            <div className="flex min-w-0 flex-col items-start sm:flex-row sm:items-baseline sm:gap-2">
              <span className="text-xs font-bold uppercase text-[#60A5FA]">{blueTeam.name}</span>
              <span className="text-xl font-extrabold text-[#3B82F6]">{wp.blue_pct.toFixed(1)}%</span>
            </div>
            <div className="flex min-w-0 flex-col-reverse items-end text-right sm:flex-row sm:items-baseline sm:justify-end sm:gap-2">
              <span className="text-xl font-extrabold text-[#EF4444]">{wp.red_pct.toFixed(1)}%</span>
              <span className="text-xs font-bold uppercase text-[#FCA5A5]">{redTeam.name}</span>
            </div>
          </div>

          <div className="relative flex h-4 w-full overflow-hidden rounded-full border border-[#2C4163] bg-[#0B111C]">
            <div
              className="h-full bg-gradient-to-r from-[#2563EB] to-[#3B82F6] transition-all duration-300"
              style={{ width: `${wp.blue_pct}%` }}
            />
            <div
              className="h-full bg-gradient-to-r from-[#EF4444] to-[#DC2626] transition-all duration-300"
              style={{ width: `${wp.red_pct}%` }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/75"
            />
          </div>
        </div>

        {/* Expandable Factor Breakdown Waterfall */}
        {waterfallOpen && (
          <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[#1F2E46] pt-3 md:grid-cols-5">
            {wp.factors.map((factor) => {
              const isBlueFavored = factor.impact_pct >= 0;
              const barPct = Math.min(100, Math.abs(factor.impact_pct) * 12);
              return (
                <div
                  key={factor.label}
                  className="rounded-lg border border-[#1F2E46] bg-[#0B111C]/80 p-2.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold text-slate-200">{factor.label}</span>
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        factor.impact_pct === 0
                          ? 'text-slate-400'
                          : isBlueFavored
                            ? 'text-[#60A5FA]'
                            : 'text-[#F87171]'
                      }`}
                    >
                      {factor.impact_pct > 0 ? '+' : ''}
                      {factor.impact_pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#162238]">
                    <div
                      className={`h-full rounded-full ${isBlueFavored ? 'bg-[#3B82F6]' : 'bg-[#EF4444]'}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[10px] leading-snug text-slate-400">{factor.detail}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Main 3-Column Draft Board + Intelligence Column */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* BLUE SIDE BOARD */}
        <div className="min-w-0 rounded-xl border border-[#3B82F6]/35 bg-[#111A2B] p-4 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between border-b border-[#1F2E46] pb-2.5">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#60A5FA]">
                BLUE SIDE
              </span>
              <h3 className="text-base font-bold text-white">{blueTeam.name}</h3>
            </div>
            <span className="rounded bg-[#3B82F6]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#93C5FD]">
              {blueTeam.tag}
            </span>
          </div>

          {/* Blue Bans */}
          <div className="mb-4">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Ban className="h-3.5 w-3.5 text-rose-400" />
              Blue Bans (5)
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {currentDraft.blueBans.map((champ, idx) => (
                <BanSlotButton
                  key={`blue-ban-${idx}`}
                  side="blue"
                  index={idx}
                  champion={champ}
                  onOpen={() =>
                    setDrawerSlot({ side: 'blue', type: 'ban', index: idx, currentChampion: champ })
                  }
                  onClear={() => onUpdateSlot(gameIdx, 'blue', 'ban', idx, null)}
                />
              ))}
            </div>
          </div>

          {/* Blue Picks */}
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Shield className="h-3.5 w-3.5 text-[#3B82F6]" />
              Blue Picks (5)
            </div>
            <div className="space-y-2">
              {currentDraft.bluePicks.map((champ, idx) => (
                <PickSlotButton
                  key={`blue-pick-${idx}`}
                  side="blue"
                  index={idx}
                  role={ROLES[idx]}
                  champion={champ}
                  playerName={
                    blueTeam.players.find((p) => p.primary_role === ROLES[idx])?.name ?? ROLES[idx]
                  }
                  onOpen={() =>
                    setDrawerSlot({ side: 'blue', type: 'pick', index: idx, currentChampion: champ })
                  }
                  onClear={() => onUpdateSlot(gameIdx, 'blue', 'pick', idx, null)}
                />
              ))}
            </div>
          </div>
        </div>

        {/* CENTER INTELLIGENCE: Pool Depletion Alerts + Top-5 Recommendations */}
        <div className="order-last min-w-0 space-y-5 xl:order-none xl:col-span-4">
          {/* Pool Depletion Alerts */}
          <div className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Pool Depletion Alerts
                </h3>
              </div>
              <span className="font-mono text-[10px] text-slate-400">Comfort picks (&ge;2g)</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <DepletionGroup title={`${blueTeam.tag} (Blue)`} accent="text-[#60A5FA]" alerts={blueAlerts} />
              <DepletionGroup title={`${redTeam.tag} (Red)`} accent="text-[#FCA5A5]" alerts={redAlerts} />
            </div>
          </div>

          {/* Top-5 Recommended Bans & Picks */}
          <div className="rounded-xl border border-[#1F2E46] bg-[#111A2B] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Top-5 Draft Recommendations
              </h3>
              <div className="inline-flex rounded-lg border border-[#1F2E46] bg-[#0B111C] p-0.5">
                <button
                  type="button"
                  onClick={() => setRecTab('bans')}
                  className={`rounded px-2.5 py-1 text-[11px] font-bold transition ${
                    recTab === 'bans'
                      ? 'bg-rose-500/25 text-rose-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Bans ({evaluation.recommended_bans.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRecTab('picks')}
                  className={`rounded px-2.5 py-1 text-[11px] font-bold transition ${
                    recTab === 'picks'
                      ? 'bg-[#00AEEF]/25 text-[#7DD3FC]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Picks ({evaluation.recommended_picks.length})
                </button>
              </div>
            </div>

            {applyFeedback && (
              <div
                role="status"
                className="mb-2.5 flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {applyFeedback}
              </div>
            )}

            <div className="space-y-2">
              {(recTab === 'bans' ? evaluation.recommended_bans : evaluation.recommended_picks).map(
                (rec, i) => (
                  <div
                    key={rec.champion}
                    className="rounded-lg border border-[#1F2E46] bg-[#0B111C]/80 p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-slate-500">
                          #{i + 1}
                        </span>
                        <span className="text-sm font-bold text-white">{rec.champion}</span>
                        <span className="rounded bg-[#162238] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#00AEEF]">
                          {rec.role}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          handleApplyRecommendation(
                            rec.champion,
                            recTab === 'bans' ? 'ban' : 'pick',
                            rec.role,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#00AEEF]/40 bg-[#00AEEF]/15 px-2 py-1 text-[11px] font-bold text-[#7DD3FC] transition hover:bg-[#00AEEF] hover:text-[#06101B]"
                      >
                        <PlusCircle className="h-3 w-3" />
                        Apply to slot
                      </button>
                    </div>

                    <p className="mt-1 text-xs text-slate-300">{rec.reason}</p>

                    <div
                      title={`Evidence: ${rec.evidence} (n=${rec.sample_size})`}
                      className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400"
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        <Info className="h-3 w-3 shrink-0 text-[#00AEEF]" />
                        {rec.evidence}
                      </span>
                      <span className="shrink-0 rounded bg-[#162238] px-1.5 py-0.5 text-slate-300 tabular-nums">
                        n={rec.sample_size}
                      </span>
                    </div>
                  </div>
                ),
              )}
            </div>
          </div>
        </div>

        {/* RED SIDE BOARD */}
        <div className="min-w-0 rounded-xl border border-[#EF4444]/35 bg-[#111A2B] p-4 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between border-b border-[#1F2E46] pb-2.5">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FCA5A5]">
                RED SIDE
              </span>
              <h3 className="text-base font-bold text-white">{redTeam.name}</h3>
            </div>
            <span className="rounded bg-[#EF4444]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#FCA5A5]">
              {redTeam.tag}
            </span>
          </div>

          {/* Red Bans */}
          <div className="mb-4">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Ban className="h-3.5 w-3.5 text-rose-400" />
              Red Bans (5)
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {currentDraft.redBans.map((champ, idx) => (
                <BanSlotButton
                  key={`red-ban-${idx}`}
                  side="red"
                  index={idx}
                  champion={champ}
                  onOpen={() =>
                    setDrawerSlot({ side: 'red', type: 'ban', index: idx, currentChampion: champ })
                  }
                  onClear={() => onUpdateSlot(gameIdx, 'red', 'ban', idx, null)}
                />
              ))}
            </div>
          </div>

          {/* Red Picks */}
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Shield className="h-3.5 w-3.5 text-[#EF4444]" />
              Red Picks (5)
            </div>
            <div className="space-y-2">
              {currentDraft.redPicks.map((champ, idx) => (
                <PickSlotButton
                  key={`red-pick-${idx}`}
                  side="red"
                  index={idx}
                  role={ROLES[idx]}
                  champion={champ}
                  playerName={
                    redTeam.players.find((p) => p.primary_role === ROLES[idx])?.name ?? ROLES[idx]
                  }
                  onOpen={() =>
                    setDrawerSlot({ side: 'red', type: 'pick', index: idx, currentChampion: champ })
                  }
                  onClear={() => onUpdateSlot(gameIdx, 'red', 'pick', idx, null)}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Searchable Champion Drawer */}
      <ChampionDrawer
        slot={drawerSlot}
        champions={champions}
        lockedMap={lockedMap}
        currentDraftUsed={currentDraftUsed}
        onSelect={handleSelectChampion}
        onClearSlot={() => {
          if (drawerSlot) {
            onUpdateSlot(gameIdx, drawerSlot.side, drawerSlot.type, drawerSlot.index, null);
            setDrawerSlot(null);
          }
        }}
        onClose={() => setDrawerSlot(null)}
      />
    </div>
  );
}

function BanSlotButton({
  side,
  index,
  champion,
  onOpen,
  onClear,
}: {
  side: 'blue' | 'red';
  index: number;
  champion: string | null;
  onOpen: () => void;
  onClear: () => void;
}) {
  const borderClass =
    side === 'blue' ? 'hover:border-[#3B82F6]' : 'hover:border-[#EF4444]';
  return (
    <div className="relative">
      <button
        type="button"
        data-testid={`${side}-ban-${index}`}
        onClick={onOpen}
        className={`flex h-14 w-full flex-col items-center justify-center rounded-lg border px-1 text-center transition ${
          champion
            ? 'border-rose-500/40 bg-rose-950/30 text-rose-100'
            : `border-dashed border-[#2C4163] bg-[#0B111C]/70 text-slate-500 ${borderClass}`
        }`}
      >
        <span className="font-mono text-[9px] uppercase text-slate-500">B{index + 1}</span>
        <span className="mt-0.5 line-clamp-1 text-[11px] font-bold">
          {champion ?? '+ Ban'}
        </span>
      </button>
      {champion && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClear();
          }}
          aria-label={`Clear ${side} ban ${index + 1}`}
          className="absolute -right-1 -top-1 rounded-full bg-[#162238] p-0.5 text-slate-400 ring-1 ring-[#2C4163] hover:text-white"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      )}
    </div>
  );
}

function PickSlotButton({
  side,
  index,
  role,
  champion,
  playerName,
  onOpen,
  onClear,
}: {
  side: 'blue' | 'red';
  index: number;
  role: string;
  champion: string | null;
  playerName: string;
  onOpen: () => void;
  onClear: () => void;
}) {
  const accentBorder =
    side === 'blue'
      ? champion
        ? 'border-[#3B82F6]/60 bg-[#3B82F6]/10'
        : 'border-[#1F2E46] bg-[#0B111C]/70 hover:border-[#3B82F6]'
      : champion
        ? 'border-[#EF4444]/60 bg-[#EF4444]/10'
        : 'border-[#1F2E46] bg-[#0B111C]/70 hover:border-[#EF4444]';

  return (
    <div className="relative">
      <button
        type="button"
        data-testid={`${side}-pick-${index}`}
        onClick={onOpen}
        className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left transition ${accentBorder}`}
      >
        <div className="flex items-center gap-2.5">
          <span className="w-9 rounded bg-[#162238] py-0.5 text-center font-mono text-[10px] font-bold text-slate-300">
            {role}
          </span>
          <div>
            <div className={`text-sm font-bold ${champion ? 'text-white' : 'text-slate-500'}`}>
              {champion ?? 'Select champion...'}
            </div>
            <div className="font-mono text-[10px] text-slate-400">{playerName}</div>
          </div>
        </div>
        <span className="font-mono text-[10px] font-semibold uppercase text-slate-400">
          {side === 'blue' ? `B${index + 1}` : `R${index + 1}`}
        </span>
      </button>
      {champion && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClear();
          }}
          aria-label={`Clear ${side} pick ${index + 1}`}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-[#162238] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function DepletionGroup({
  title,
  accent,
  alerts,
}: {
  title: string;
  accent: string;
  alerts: DepletionAlert[];
}) {
  return (
    <div className="space-y-1.5">
      <div className={`font-mono text-[11px] font-bold uppercase ${accent}`}>{title}</div>
      <div className="space-y-1">
        {alerts.map((alert) => (
          <div
            key={`${alert.team_id}-${alert.role}`}
            title={alert.detail}
            className="flex items-center justify-between gap-2 rounded-md border border-[#1F2E46] bg-[#0B111C]/75 px-2.5 py-1.5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] font-bold text-slate-400">{alert.role}</span>
                <span className="truncate text-xs font-semibold text-slate-100">
                  {alert.player_name}
                </span>
              </div>
              <div className="truncate font-mono text-[10px] text-slate-400">
                {alert.remaining_comfort_count}/{alert.total_comfort_count} comfort left
                {alert.remaining_champions.length > 0
                  ? ` (${alert.remaining_champions.slice(0, 2).join(', ')})`
                  : ''}
              </div>
            </div>
            <span
              className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${DEPLETION_BADGE[alert.status]}`}
            >
              {alert.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
