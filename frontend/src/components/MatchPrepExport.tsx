import { useState } from 'react';
import { Check, Code2, Copy, Download, FileText, Printer } from 'lucide-react';
import { formatDuration, formatPct } from '../engine/localEvaluator';
import type {
  DataSource,
  DraftEvaluateResponse,
  GameDraftState,
  HowToWinInsight,
  SeriesFormat,
  TeamAnalytics,
} from '../types/fearless';

interface MatchPrepExportProps {
  blueTeam: TeamAnalytics;
  redTeam: TeamAnalytics;
  format: SeriesFormat;
  activeGame: number;
  currentDraft: GameDraftState;
  evaluation: DraftEvaluateResponse;
  opponentInsights: HowToWinInsight[];
  selfInsights: HowToWinInsight[];
  markdown: string;
  dataSource: DataSource;
}

export function MatchPrepExport({
  blueTeam,
  redTeam,
  format,
  activeGame,
  currentDraft,
  evaluation,
  opponentInsights,
  selfInsights,
  markdown,
  dataSource,
}: MatchPrepExportProps) {
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<'formatted' | 'markdown'>('formatted');

  const handleCopyMarkdown = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(markdown);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadMd = () => {
    const filename = `fearlessdesk-brief-${blueTeam.tag.toLowerCase()}-vs-${redTeam.tag.toLowerCase()}-g${activeGame}.md`;
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const riskyAlerts = evaluation.depletion_alerts.filter((a) => a.status !== 'OK');

  return (
    <div className="space-y-5">
      {/* Export Action Bar (hidden when printing) */}
      <section className="no-print flex flex-col gap-3 rounded-xl border border-[#1F2E46] bg-[#111A2B] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">
            Stage Coach Brief Export
          </h2>
          <p className="text-xs text-slate-400">
            Synced live with {blueTeam.name} vs {redTeam.name} ({format.toUpperCase()} · G{activeGame})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#1F2E46] bg-[#0B111C] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('formatted')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                viewMode === 'formatted'
                  ? 'bg-[#00AEEF] text-[#06101B]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Formatted Brief
            </button>
            <button
              type="button"
              onClick={() => setViewMode('markdown')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                viewMode === 'markdown'
                  ? 'bg-[#00AEEF] text-[#06101B]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              Raw Markdown
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#00AEEF]/40 bg-[#00AEEF]/15 px-3 py-1.5 text-xs font-bold text-[#7DD3FC] transition hover:bg-[#00AEEF] hover:text-[#06101B]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied!' : 'Copy Markdown'}
          </button>

          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C4163] bg-[#162238] px-3 py-1.5 text-xs font-bold text-slate-100 transition hover:border-[#00AEEF] hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Download .md
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C4163] bg-[#0B111C] px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-white hover:text-white"
          >
            <Printer className="h-3.5 w-3.5" />
            Print View
          </button>
        </div>
      </section>

      {viewMode === 'markdown' ? (
        <section className="rounded-xl border border-[#1F2E46] bg-[#0B111C] p-5">
          <pre
            data-testid="raw-markdown-preview"
            className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200"
          >
            {markdown}
          </pre>
        </section>
      ) : (
        <article
          data-testid="formatted-brief-preview"
          className="print-sheet mx-auto max-w-4xl space-y-6 rounded-xl border border-[#1F2E46] bg-[#111A2B] p-6 sm:p-8"
        >
          {/* Brief Header */}
          <header className="border-b border-[#1F2E46] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-[#00AEEF]">
                FEARLESSDESK // STAGE COACH BRIEF
              </span>
              <span className="print-muted font-mono text-xs text-slate-400">
                {format.toUpperCase()} · Game {activeGame} ·{' '}
                {dataSource === 'grid_local' ? 'Live GRID Cache' : 'Demo Data (Synthetic)'}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white">
              {blueTeam.name} (Blue) vs {redTeam.name} (Red)
            </h1>
            <p className="print-muted mt-1 font-mono text-xs text-slate-300 tabular-nums">
              Projected Draft Win-Rate: {blueTeam.tag} {evaluation.win_probability.blue_pct.toFixed(1)}%
              {' '}—{' '}
              {redTeam.tag} {evaluation.win_probability.red_pct.toFixed(1)}% · Fearless Locks:{' '}
              {evaluation.locked_champions.length}
            </p>
          </header>

          {/* 1. Macro Comparison Table */}
          <section className="print-card rounded-lg border border-[#1F2E46] bg-[#0B111C]/70 p-4">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#00AEEF]">
              1. Macro Scouting Snapshot
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F2E46] font-mono text-[11px] uppercase text-slate-400">
                    <th className="py-2 pr-4">Metric</th>
                    <th className="py-2 pr-4 text-right">
                      {blueTeam.name} (n={blueTeam.games})
                    </th>
                    <th className="py-2 text-right">
                      {redTeam.name} (n={redTeam.games})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2E46]/60 font-mono tabular-nums">
                  <tr>
                    <td className="py-2 pr-4 font-sans font-medium text-slate-200">Overall Win Rate</td>
                    <td className="py-2 pr-4 text-right text-white">
                      {formatPct(blueTeam.wins / Math.max(1, blueTeam.games))} ({blueTeam.wins}W–
                      {blueTeam.games - blueTeam.wins}L)
                    </td>
                    <td className="py-2 text-right text-white">
                      {formatPct(redTeam.wins / Math.max(1, redTeam.games))} ({redTeam.wins}W–
                      {redTeam.games - redTeam.wins}L)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4 font-sans font-medium text-slate-200">Blue / Red Split</td>
                    <td className="py-2 pr-4 text-right text-slate-200">
                      {formatPct(blueTeam.blue_wins / Math.max(1, blueTeam.blue_games))} /{' '}
                      {formatPct(blueTeam.red_wins / Math.max(1, blueTeam.red_games))}
                    </td>
                    <td className="py-2 text-right text-slate-200">
                      {formatPct(redTeam.blue_wins / Math.max(1, redTeam.blue_games))} /{' '}
                      {formatPct(redTeam.red_wins / Math.max(1, redTeam.red_games))}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4 font-sans font-medium text-slate-200">First Kill / Voidgrubs / Dragons</td>
                    <td className="py-2 pr-4 text-right text-slate-200">
                      {formatPct(blueTeam.macro.first_kill_rate)} / {blueTeam.macro.voidgrubs_per_game.toFixed(1)} /{' '}
                      {blueTeam.macro.dragons_per_game.toFixed(1)}
                    </td>
                    <td className="py-2 text-right text-slate-200">
                      {formatPct(redTeam.macro.first_kill_rate)} / {redTeam.macro.voidgrubs_per_game.toFixed(1)} /{' '}
                      {redTeam.macro.dragons_per_game.toFixed(1)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4 font-sans font-medium text-slate-200">Avg Gold Diff / Duration</td>
                    <td className="py-2 pr-4 text-right text-slate-200">
                      {blueTeam.macro.avg_money_diff >= 0 ? '+' : ''}
                      {Math.round(blueTeam.macro.avg_money_diff)}g · {formatDuration(blueTeam.avg_duration_sec)}
                    </td>
                    <td className="py-2 text-right text-slate-200">
                      {redTeam.macro.avg_money_diff >= 0 ? '+' : ''}
                      {Math.round(redTeam.macro.avg_money_diff)}g · {formatDuration(redTeam.avg_duration_sec)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* 2. Fearless Draft State & Ban/Pick Tree */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="print-card rounded-lg border border-[#1F2E46] bg-[#0B111C]/70 p-4">
              <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#00AEEF]">
                2. Fearless Locks &amp; Game {activeGame} Board
              </h2>
              <div className="space-y-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-300">
                    Locked Prior Picks ({evaluation.locked_champions.length}):{' '}
                  </span>
                  <span className="print-muted font-mono text-rose-300">
                    {evaluation.locked_champions.length > 0
                      ? evaluation.locked_champions.join(', ')
                      : 'None (Game 1)'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#60A5FA]">Blue Bans: </span>
                  <span className="font-mono text-slate-200">
                    {currentDraft.blueBans.filter(Boolean).join(', ') || '—'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#FCA5A5]">Red Bans: </span>
                  <span className="font-mono text-slate-200">
                    {currentDraft.redBans.filter(Boolean).join(', ') || '—'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#60A5FA]">Blue Picks: </span>
                  <span className="font-mono text-slate-200">
                    {currentDraft.bluePicks.filter(Boolean).join(', ') || '—'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#FCA5A5]">Red Picks: </span>
                  <span className="font-mono text-slate-200">
                    {currentDraft.redPicks.filter(Boolean).join(', ') || '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="print-card rounded-lg border border-[#1F2E46] bg-[#0B111C]/70 p-4">
              <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#00AEEF]">
                3. Priority Ban &amp; Pick Tree
              </h2>
              <div className="space-y-2 text-xs">
                <div>
                  <div className="font-semibold text-rose-300">Top Recommended Bans</div>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-slate-200">
                    {evaluation.recommended_bans.slice(0, 3).map((b) => (
                      <li key={b.champion}>
                        <span className="font-bold">{b.champion}</span> ({b.role}) — {b.reason}{' '}
                        <span className="print-muted font-mono text-[10px] text-slate-400">
                          [n={b.sample_size}]
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="pt-1">
                  <div className="font-semibold text-emerald-300">Top Recommended Picks</div>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-slate-200">
                    {evaluation.recommended_picks.slice(0, 3).map((p) => (
                      <li key={p.champion}>
                        <span className="font-bold">{p.champion}</span> ({p.role}) — {p.reason}{' '}
                        <span className="print-muted font-mono text-[10px] text-slate-400">
                          [n={p.sample_size}]
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </section>

          {/* 4. Pool Depletion Triggers */}
          <section className="print-card rounded-lg border border-[#1F2E46] bg-[#0B111C]/70 p-4">
            <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#00AEEF]">
              4. Fearless Pool Depletion Triggers
            </h2>
            {riskyAlerts.length > 0 ? (
              <ul className="space-y-1 text-xs text-slate-200">
                {riskyAlerts.map((a) => (
                  <li key={`${a.team_id}-${a.role}`}>
                    <span className="font-mono font-bold text-amber-300">[{a.status}]</span>{' '}
                    <span className="font-semibold">
                      {a.team_name} {a.role} ({a.player_name}):
                    </span>{' '}
                    {a.detail}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="print-muted text-xs text-slate-400">
                No roles are currently below 3 comfort picks.
              </p>
            )}
          </section>

          {/* 5. How to Win & Self-Scouting Cautions */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="print-card rounded-lg border border-[#1F2E46] bg-[#0B111C]/70 p-4">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#00AEEF]">
                5. Gameplan vs {redTeam.name}
              </h2>
              <ul className="space-y-2 text-xs text-slate-200">
                {opponentInsights.slice(0, 4).map((i) => (
                  <li key={i.title}>
                    <div className="font-bold text-white">
                      [{i.action_type}] {i.title}{' '}
                      <span className="print-muted font-mono text-[10px] font-normal text-slate-400">
                        (n={i.sample_size})
                      </span>
                    </div>
                    <p className="print-muted text-slate-300">{i.summary}</p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="print-card rounded-lg border border-[#1F2E46] bg-[#0B111C]/70 p-4">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#00AEEF]">
                6. Self-Scouting Cautions ({blueTeam.name})
              </h2>
              <ul className="space-y-2 text-xs text-slate-200">
                {selfInsights.slice(0, 3).map((i) => (
                  <li key={i.title}>
                    <div className="font-bold text-white">
                      {i.title}{' '}
                      <span className="print-muted font-mono text-[10px] font-normal text-slate-400">
                        (n={i.sample_size})
                      </span>
                    </div>
                    <p className="print-muted font-mono text-[11px] text-slate-400">{i.evidence}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </article>
      )}
    </div>
  );
}
