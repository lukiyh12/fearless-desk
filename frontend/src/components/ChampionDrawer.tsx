import { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Search, Trash2, X } from 'lucide-react';
import { ROLES } from '../data/demoData';
import { formatPct } from '../engine/localEvaluator';
import type { ChampionMeta, Role } from '../types/fearless';

export interface ActiveDraftSlot {
  side: 'blue' | 'red';
  type: 'ban' | 'pick';
  index: number;
  currentChampion: string | null;
}

interface ChampionDrawerProps {
  slot: ActiveDraftSlot | null;
  champions: ChampionMeta[];
  lockedMap: Map<string, number>;
  currentDraftUsed: Set<string>;
  onSelect: (championName: string) => void;
  onClearSlot: () => void;
  onClose: () => void;
}

export function ChampionDrawer({
  slot,
  champions,
  lockedMap,
  currentDraftUsed,
  onSelect,
  onClearSlot,
  onClose,
}: ChampionDrawerProps) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!slot) return;
    setQuery('');
    setRoleFilter(slot.type === 'pick' ? ROLES[slot.index] ?? 'ALL' : 'ALL');
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [slot]);

  useEffect(() => {
    if (!slot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [slot, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return champions
      .filter((c) => {
        if (roleFilter !== 'ALL' && !c.roles.includes(roleFilter)) return false;
        if (q && !c.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const aLocked = lockedMap.has(a.name) ? 1 : 0;
        const bLocked = lockedMap.has(b.name) ? 1 : 0;
        if (aLocked !== bLocked) return aLocked - bLocked;
        return b.presence_rate - a.presence_rate;
      });
  }, [champions, query, roleFilter, lockedMap]);

  if (!slot) return null;

  const sideLabel = slot.side === 'blue' ? 'BLUE SIDE' : 'RED SIDE';
  const slotLabel =
    slot.type === 'ban'
      ? `Ban ${slot.index + 1}`
      : `Pick ${slot.index + 1} (${ROLES[slot.index]})`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Select champion for ${sideLabel} ${slotLabel}`}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-[#2C4163] bg-[#0F172A] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1F2E46] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  slot.side === 'blue'
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'bg-[#EF4444]/20 text-[#F87171]'
                }`}
              >
                {sideLabel}
              </span>
              <span className="text-sm font-bold text-white">{slotLabel}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Fearless-locked champions from prior games are disabled.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close champion drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#162238] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search & Role Filters */}
        <div className="space-y-3 border-b border-[#1F2E46] px-5 py-3.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search champion name..."
              aria-label="Search champion"
              className="w-full rounded-lg border border-[#2C4163] bg-[#0B111C] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-[#00AEEF] focus:outline-none focus:ring-1 focus:ring-[#00AEEF]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {(['ALL', ...ROLES] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`rounded px-2 py-1 font-mono text-[11px] font-semibold transition ${
                    roleFilter === r
                      ? 'bg-[#00AEEF] text-[#06101B]'
                      : 'bg-[#162238] text-slate-300 hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            {slot.currentChampion && (
              <button
                type="button"
                onClick={onClearSlot}
                className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Champion List */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <div className="grid grid-cols-1 gap-1.5">
            {filtered.map((champ) => {
              const lockedGame = lockedMap.get(champ.name);
              const isFearlessLocked = lockedGame !== undefined;
              const isUsedInCurrent =
                currentDraftUsed.has(champ.name) && champ.name !== slot.currentChampion;
              const isDisabled = isFearlessLocked || isUsedInCurrent;
              const wr = champ.games > 0 ? champ.wins / champ.games : 0.5;

              return (
                <button
                  key={champ.character_id}
                  type="button"
                  disabled={isDisabled}
                  data-testid={`drawer-champ-${champ.name}`}
                  onClick={() => onSelect(champ.name)}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition ${
                    isFearlessLocked
                      ? 'cursor-not-allowed border-rose-500/25 bg-rose-950/20 opacity-55'
                      : isUsedInCurrent
                        ? 'cursor-not-allowed border-[#1F2E46] bg-[#0B111C]/40 opacity-45'
                        : 'border-[#1F2E46] bg-[#111A2B] hover:border-[#00AEEF] hover:bg-[#162238]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {isFearlessLocked && <Lock className="h-3.5 w-3.5 shrink-0 text-rose-400" />}
                    <div>
                      <div
                        className={`text-sm font-semibold ${
                          isFearlessLocked ? 'line-through text-slate-400' : 'text-white'
                        }`}
                      >
                        {champ.name}
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                        <span>{champ.roles.join('/')}</span>
                        <span>·</span>
                        <span>WR {formatPct(wr)}</span>
                        <span>·</span>
                        <span>Pres. {formatPct(champ.presence_rate)}</span>
                      </div>
                    </div>
                  </div>

                  {isFearlessLocked ? (
                    <span className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-300">
                      LOCKED G{lockedGame}
                    </span>
                  ) : isUsedInCurrent ? (
                    <span className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-300">
                      IN DRAFT
                    </span>
                  ) : (
                    <span className="font-mono text-[11px] font-semibold text-[#00AEEF]">
                      Select
                    </span>
                  )}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-400">
                {champions.length === 0
                  ? 'No champions are available in the current dataset.'
                  : 'No matching champions. Try another name or role filter.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
