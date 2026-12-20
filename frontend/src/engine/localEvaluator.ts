import { ROLES } from '../data/demoData';
import type {
  BriefExportRequest,
  BriefExportResponse,
  ChampionMeta,
  Confidence,
  DepletionAlert,
  DepletionStatus,
  DraftEvaluateRequest,
  DraftEvaluateResponse,
  DraftRecommendation,
  HowToWinInsight,
  Role,
  TeamAnalytics,
  TeamScoutingResponse,
  WinRateFactor,
} from '../types/fearless';

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function confidenceFromSample(n: number): Confidence {
  if (n >= 10) return 'high';
  if (n >= 3) return 'medium';
  return 'low';
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatPct(ratio: number, digits = 0): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function computeTeamScoutingLocally(team: TeamAnalytics): TeamScoutingResponse {
  const blueWr = team.blue_games > 0 ? team.blue_wins / team.blue_games : 0.5;
  const redWr = team.red_games > 0 ? team.red_wins / team.red_games : 0.5;
  const sideDelta = blueWr - redWr;

  const insights: HowToWinInsight[] = [];

  if (team.ban_targets.length > 0) {
    const topBan = team.ban_targets[0];
    const secondBan = team.ban_targets[1];
    insights.push({
      title: `Pinch Phase-1 comfort: ${topBan.name}${secondBan ? ` & ${secondBan.name}` : ''}`,
      summary: `Opponents ban ${topBan.name} in ${formatPct(topBan.ban_rate)} of games against ${team.name}. Removing primary engage/tempo anchors forces lower-proficiency flex drafts by Game 2.`,
      evidence: `${topBan.bans_against}/${team.games} games banned (${formatPct(topBan.ban_rate)})`,
      sample_size: team.games,
      confidence: confidenceFromSample(team.games),
      action_type: 'BAN',
    });
  }

  if (Math.abs(sideDelta) >= 0.08) {
    const strongerSide = sideDelta > 0 ? 'Blue' : 'Red';
    const weakerSide = sideDelta > 0 ? 'Red' : 'Blue';
    const weakerGames = sideDelta > 0 ? team.red_games : team.blue_games;
    const weakerWins = sideDelta > 0 ? team.red_wins : team.blue_wins;
    insights.push({
      title: `Force ${team.name} onto ${weakerSide} Side for counter-pick leverage`,
      summary: `${team.name} wins ${formatPct(Math.max(blueWr, redWr))} on ${strongerSide} vs ${formatPct(Math.min(blueWr, redWr))} on ${weakerSide}. Prioritizing ${strongerSide} side selection directly strips their ${round1(Math.abs(sideDelta) * 100)}pp side-rate edge.`,
      evidence: `${weakerSide}: ${weakerWins}W–${weakerGames - weakerWins}L (${formatPct(Math.min(blueWr, redWr))})`,
      sample_size: weakerGames,
      confidence: confidenceFromSample(weakerGames),
      action_type: 'SIDE',
    });
  }

  if (team.macro.voidgrubs_per_game >= 3.6) {
    insights.push({
      title: 'Contest 6:00 & 10:00 Voidgrub timers with top-mid priority',
      summary: `${team.name} averages ${team.macro.voidgrubs_per_game.toFixed(1)} Voidgrubs/game and converts into ${team.macro.towers_per_game.toFixed(1)} towers/game. Matching level-6 top/jungle skirmish power disrupts their mid-game plate snowball.`,
      evidence: `${team.macro.voidgrubs_per_game.toFixed(1)} Grubs/g · ${team.macro.towers_per_game.toFixed(1)} Towers/g`,
      sample_size: team.games,
      confidence: confidenceFromSample(team.games),
      action_type: 'OBJECTIVE',
    });
  } else {
    insights.push({
      title: 'Punish low Voidgrub priority via herald-side turret trades',
      summary: `${team.name} prioritizes Dragons (${team.macro.dragons_per_game.toFixed(1)}/g) over Voidgrubs (${team.macro.voidgrubs_per_game.toFixed(1)}/g). Conceding first drake for 3–6 Grubs accelerates outer tower plates before 14:00.`,
      evidence: `${team.macro.dragons_per_game.toFixed(1)} Drakes/g vs ${team.macro.voidgrubs_per_game.toFixed(1)} Grubs/g`,
      sample_size: team.games,
      confidence: confidenceFromSample(team.games),
      action_type: 'OBJECTIVE',
    });
  }

  insights.push({
    title:
      team.macro.first_kill_rate >= 0.58
        ? 'Neutralize level 3–5 jungle invade / First Blood setups'
        : 'Attack early river vision to claim First Blood tempo',
    summary:
      team.macro.first_kill_rate >= 0.58
        ? `${team.name} secures First Blood in ${formatPct(team.macro.first_kill_rate)} of games with ${team.macro.avg_money_diff >= 0 ? '+' : ''}${Math.round(team.macro.avg_money_diff)}g avg gold diff. Defensive raptor/tri-brush wards before 2:45 prevent early snowball.`
        : `${team.name} only takes First Blood in ${formatPct(team.macro.first_kill_rate)} of games and prefers slower ${formatDuration(team.avg_duration_sec)} setups. High-tempo skirmish junglers punish their passive first clear.`,
    evidence: `First Kill ${formatPct(team.macro.first_kill_rate)} · Avg ${formatDuration(team.avg_duration_sec)}`,
    sample_size: team.games,
    confidence: confidenceFromSample(team.games),
    action_type: 'EARLY',
  });

  // Identify tightest Fearless champion pool role
  const tightestPlayer = [...team.players].sort((a, b) => {
    const aComfort = a.champions.filter((c) => c.games >= 3).length;
    const bComfort = b.champions.filter((c) => c.games >= 3).length;
    return aComfort - bComfort;
  })[0];

  if (tightestPlayer) {
    const comfortCount = tightestPlayer.champions.filter((c) => c.games >= 3).length;
    const topChamps = tightestPlayer.champions.slice(0, 3).map((c) => c.name).join(', ');
    insights.push({
      title: `Fearless squeeze target: ${tightestPlayer.name} (${tightestPlayer.primary_role})`,
      summary: `${tightestPlayer.name} relies heavily on ${comfortCount} proven picks (${topChamps}). Handshaking or pinching ${tightestPlayer.primary_role} in Games 1–2 creates a critical pool cliff by Game 3.`,
      evidence: `${comfortCount} picks with >=3g · Top 3: ${topChamps}`,
      sample_size: tightestPlayer.games,
      confidence: confidenceFromSample(tightestPlayer.games),
      action_type: 'FEARLESS',
    });
  }

  return { team, how_to_win: insights };
}

export function evaluateDraftLocally(
  req: DraftEvaluateRequest,
  teams: TeamAnalytics[],
  champions: ChampionMeta[],
): DraftEvaluateResponse {
  const blueTeam = teams.find((t) => t.team_id === req.blue_team_id) ?? teams[0];
  const redTeam = teams.find((t) => t.team_id === req.red_team_id) ?? teams[1] ?? teams[0];

  const lockedSet = new Set<string>();
  const locked_champions: string[] = [];
  for (const gamePicks of req.prior_games_picks) {
    for (const champ of gamePicks) {
      if (champ && !lockedSet.has(champ)) {
        lockedSet.add(champ);
        locked_champions.push(champ);
      }
    }
  }

  const currentUsed = new Set<string>([
    ...locked_champions,
    ...req.blue_bans,
    ...req.red_bans,
    ...req.blue_picks,
    ...req.red_picks,
  ]);

  // 1. Depletion alerts per team per role
  const depletion_alerts: DepletionAlert[] = [];
  const evalTeams: Array<{ team: TeamAnalytics; side: 'blue' | 'red' }> = [
    { team: blueTeam, side: 'blue' },
    { team: redTeam, side: 'red' },
  ];

  for (const { team, side } of evalTeams) {
    for (const role of ROLES) {
      const player = team.players.find((p) => p.primary_role === role);
      if (!player) continue;
      const comfortPool = player.champions.filter((c) => c.games >= 2);
      const lockedInPool = comfortPool.filter((c) => lockedSet.has(c.name) || req.blue_bans.includes(c.name) || req.red_bans.includes(c.name));
      const remaining = comfortPool.filter(
        (c) => !lockedSet.has(c.name) && !req.blue_bans.includes(c.name) && !req.red_bans.includes(c.name),
      );

      let status: DepletionStatus = 'OK';
      if (remaining.length === 0) status = 'CRITICAL';
      else if (remaining.length <= 2) status = 'WARNING';

      depletion_alerts.push({
        team_id: team.team_id,
        team_name: team.name,
        side,
        role,
        player_name: player.name,
        remaining_comfort_count: remaining.length,
        total_comfort_count: comfortPool.length,
        remaining_champions: remaining.map((c) => c.name),
        locked_champions: lockedInPool.map((c) => c.name),
        status,
        detail:
          status === 'CRITICAL'
            ? `${player.name} (${role}) has 0 comfort picks left`
            : status === 'WARNING'
              ? `${player.name} (${role}) down to ${remaining.length} comfort pick${remaining.length === 1 ? '' : 's'}: ${remaining.map((c) => c.name).join(', ')}`
              : `${remaining.length}/${comfortPool.length} comfort picks available`,
      });
    }
  }

  // Determine which side is next to ban vs next to pick independently
  const blueBansNext = req.blue_bans.length <= req.red_bans.length;
  const banOpponentTeam = blueBansNext ? redTeam : blueTeam;

  const bluePicksNext = req.blue_picks.length <= req.red_picks.length;
  const actingTeam = bluePicksNext ? blueTeam : redTeam;
  const actingPicks = bluePicksNext ? req.blue_picks : req.red_picks;
  const opponentPicks = bluePicksNext ? req.red_picks : req.blue_picks;

  const champMap = new Map(champions.map((c) => [c.name, c]));

  // 2. Recommended Bans (top 5 targeting the opponent of the side banning next)
  const banCandidates: DraftRecommendation[] = [];
  for (const champ of champions) {
    if (currentUsed.has(champ.name)) continue;

    let oppGames = 0;
    let oppWins = 0;
    let oppPlayerName = '';
    let oppRole: Role = champ.roles[0] ?? 'MID';

    for (const player of banOpponentTeam.players) {
      const stat = player.champions.find((c) => c.name === champ.name);
      if (stat) {
        oppGames = stat.games;
        oppWins = stat.wins;
        oppPlayerName = player.name;
        if (player.primary_role !== 'FLEX') oppRole = player.primary_role;
        break;
      }
    }

    const oppWr = oppGames > 0 ? oppWins / oppGames : champ.games > 0 ? champ.wins / champ.games : 0.5;
    const roleDepletion = depletion_alerts.find(
      (a) => a.team_id === banOpponentTeam.team_id && a.role === oppRole,
    );
    const squeezeBonus =
      roleDepletion && oppGames >= 2 && roleDepletion.remaining_comfort_count <= 2 ? 18 : oppGames >= 2 ? 8 : 0;

    const banTargetEntry = banOpponentTeam.ban_targets.find((b) => b.name === champ.name);
    const banMagnetBonus = banTargetEntry ? banTargetEntry.ban_rate * 25 : 0;

    const score = round1(
      oppGames * 4.2 + oppWr * 22 + champ.presence_rate * 48 + squeezeBonus + banMagnetBonus,
    );

    const reason =
      oppGames >= 3
        ? `Denies ${oppPlayerName} (${oppRole}) comfort anchor${squeezeBonus >= 18 ? ' — triggers pool cliff' : ''}`
        : `High meta presence (${formatPct(champ.presence_rate)}) & Flex threat`;

    const evidence =
      oppGames > 0
        ? `${banOpponentTeam.tag} ${oppWins}W–${oppGames - oppWins}L (${formatPct(oppWr)}) · Meta ${formatPct(champ.presence_rate)} pres.`
        : `Meta ${champ.wins}W–${champ.games - champ.wins}L · ${formatPct(champ.ban_rate)} ban rate`;

    banCandidates.push({
      champion: champ.name,
      role: oppRole,
      score,
      reason,
      evidence,
      sample_size: oppGames > 0 ? oppGames : champ.games,
    });
  }

  const recommended_bans = banCandidates.sort((a, b) => b.score - a.score).slice(0, 5);

  // 3. Recommended Picks (top 5 targeting acting team mastery + synergy + counter matchup)
  const pickCandidates: DraftRecommendation[] = [];
  for (const champ of champions) {
    if (currentUsed.has(champ.name)) continue;

    let ownGames = 0;
    let ownWins = 0;
    let ownPlayerName = '';
    let ownRole: Role = champ.roles[0] ?? 'MID';

    for (const player of actingTeam.players) {
      const stat = player.champions.find((c) => c.name === champ.name);
      if (stat) {
        ownGames = stat.games;
        ownWins = stat.wins;
        ownPlayerName = player.name;
        if (player.primary_role !== 'FLEX') ownRole = player.primary_role;
        break;
      }
    }

    let synergyBonus = 0;
    let bestSynergyText = '';
    for (const syn of champ.synergies) {
      if (actingPicks.includes(syn.partner) && syn.games >= 3) {
        const synWr = syn.wins / syn.games;
        if (synWr > 0.55) {
          synergyBonus += (synWr - 0.5) * 45;
          bestSynergyText = `+${syn.partner} (${syn.wins}W–${syn.games - syn.wins}L)`;
        }
      }
    }

    let matchupBonus = 0;
    let bestMatchupText = '';
    for (const mu of champ.matchups) {
      if (opponentPicks.includes(mu.opponent) && mu.games >= 3) {
        const muWr = mu.wins / mu.games;
        if (muWr > 0.53) {
          matchupBonus += (muWr - 0.5) * 40;
          bestMatchupText = `vs ${mu.opponent} (${formatPct(muWr)})`;
        }
      }
    }

    const ownWr = ownGames > 0 ? ownWins / ownGames : champ.games > 0 ? champ.wins / champ.games : 0.5;
    const score = round1(
      ownGames * 4.5 + ownWr * 26 + champ.presence_rate * 35 + synergyBonus + matchupBonus,
    );

    const reasonParts: string[] = [];
    if (ownGames >= 3) reasonParts.push(`${ownPlayerName} mastery (${ownWins}W–${ownGames - ownWins}L)`);
    if (bestSynergyText) reasonParts.push(`Synergy ${bestSynergyText}`);
    if (bestMatchupText) reasonParts.push(`Counter ${bestMatchupText}`);
    if (reasonParts.length === 0) reasonParts.push(`High meta WR (${formatPct(champ.wins / Math.max(1, champ.games))})`);

    const evidence =
      ownGames > 0
        ? `${actingTeam.tag} ${ownWins}W–${ownGames - ownWins}L · Meta ${formatPct(champ.presence_rate)} pres.`
        : `Meta ${champ.wins}W–${champ.games - champ.wins}L (${formatPct(champ.wins / Math.max(1, champ.games))})`;

    pickCandidates.push({
      champion: champ.name,
      role: ownRole,
      score,
      reason: reasonParts.join(' · '),
      evidence,
      sample_size: ownGames > 0 ? ownGames : champ.games,
    });
  }

  const recommended_picks = pickCandidates.sort((a, b) => b.score - a.score).slice(0, 5);

  // 4. Explainable Live Win-Rate Impact (reconciles cleanly with blue_pct - 50.0)
  const blueSideWr = blueTeam.blue_games > 0 ? blueTeam.blue_wins / blueTeam.blue_games : 0.52;
  const redSideWr = redTeam.red_games > 0 ? redTeam.red_wins / redTeam.red_games : 0.48;
  const baseSideImpact = round1(((blueSideWr - redSideWr) * 0.35) * 100);

  const avgMetaWr = (picks: string[]) => {
    if (picks.length === 0) return 0.5;
    const total = picks.reduce((acc, name) => {
      const c = champMap.get(name);
      return acc + (c && c.games > 0 ? c.wins / c.games : 0.5);
    }, 0);
    return total / picks.length;
  };
  const metaImpact = round1((avgMetaWr(req.blue_picks) - avgMetaWr(req.red_picks)) * 28);

  const teamMasteryScore = (team: TeamAnalytics, picks: string[]) => {
    let sum = 0;
    for (const pick of picks) {
      for (const player of team.players) {
        const stat = player.champions.find((c) => c.name === pick);
        if (stat && stat.games >= 2) {
          sum += (stat.wins / stat.games - 0.5) * Math.min(stat.games, 8) * 1.4;
          break;
        }
      }
    }
    return sum;
  };
  const masteryImpact = round1(
    teamMasteryScore(blueTeam, req.blue_picks) - teamMasteryScore(redTeam, req.red_picks),
  );

  // Fearless squeeze penalty
  const blueDepletionPenalty = depletion_alerts
    .filter((a) => a.side === 'blue')
    .reduce((acc, a) => acc + (a.status === 'CRITICAL' ? 3.0 : a.status === 'WARNING' ? 1.2 : 0), 0);
  const redDepletionPenalty = depletion_alerts
    .filter((a) => a.side === 'red')
    .reduce((acc, a) => acc + (a.status === 'CRITICAL' ? 3.0 : a.status === 'WARNING' ? 1.2 : 0), 0);
  const squeezeImpact = round1(redDepletionPenalty - blueDepletionPenalty);

  // Synergy & macro edge
  const synergyScore = (picks: string[]) => {
    let bonus = 0;
    for (const pick of picks) {
      const c = champMap.get(pick);
      if (!c) continue;
      for (const syn of c.synergies) {
        if (picks.includes(syn.partner) && syn.games >= 3) {
          bonus += (syn.wins / syn.games - 0.5) * 6;
        }
      }
    }
    return bonus;
  };
  const macroDiff = ((blueTeam.macro.avg_money_diff - redTeam.macro.avg_money_diff) / 4000) * 1.8;
  const synergyMacroImpact = round1(synergyScore(req.blue_picks) - synergyScore(req.red_picks) + macroDiff);

  const factors: WinRateFactor[] = [
    {
      label: 'Base Side Win Rate',
      impact_pct: baseSideImpact,
      detail: `${blueTeam.tag} Blue ${formatPct(blueSideWr)} (n=${blueTeam.blue_games}) vs ${redTeam.tag} Red ${formatPct(redSideWr)} (n=${redTeam.red_games})`,
    },
    {
      label: 'Champion Meta Strength',
      impact_pct: metaImpact,
      detail:
        req.blue_picks.length + req.red_picks.length > 0
          ? `Drafted picks avg WR: Blue ${formatPct(avgMetaWr(req.blue_picks))} vs Red ${formatPct(avgMetaWr(req.red_picks))}`
          : 'No picks locked yet for current game',
    },
    {
      label: 'Player Comfort & Mastery',
      impact_pct: masteryImpact,
      detail: `Weighted player win rate on locked picks (${req.blue_picks.length} Blue / ${req.red_picks.length} Red)`,
    },
    {
      label: 'Fearless Pool Squeeze',
      impact_pct: squeezeImpact,
      detail: `${locked_champions.length} champs locked from prior games · Blue alerts: ${depletion_alerts.filter((a) => a.side === 'blue' && a.status !== 'OK').length}, Red alerts: ${depletion_alerts.filter((a) => a.side === 'red' && a.status !== 'OK').length}`,
    },
    {
      label: 'Macro & Comp Synergy',
      impact_pct: synergyMacroImpact,
      detail: `Paired champion synergies + gold diff edge (${blueTeam.tag} ${blueTeam.macro.avg_money_diff >= 0 ? '+' : ''}${blueTeam.macro.avg_money_diff}g vs ${redTeam.tag} ${redTeam.macro.avg_money_diff >= 0 ? '+' : ''}${redTeam.macro.avg_money_diff}g)`,
    },
  ];

  const rawDelta = round1(factors.reduce((sum, f) => sum + f.impact_pct, 0));
  const clampedBlue = round1(Math.max(15, Math.min(85, 50 + rawDelta)));
  const clampedRed = round1(100 - clampedBlue);

  return {
    locked_champions,
    depletion_alerts,
    recommended_bans,
    recommended_picks,
    win_probability: {
      blue_pct: clampedBlue,
      red_pct: clampedRed,
      delta_from_base: round1(clampedBlue - 50),
      factors,
    },
  };
}

export function generateBriefLocally(
  req: BriefExportRequest,
  teams: TeamAnalytics[],
  champions: ChampionMeta[],
): BriefExportResponse {
  const blueTeam = teams.find((t) => t.team_id === req.blue_team_id) ?? teams[0];
  const redTeam = teams.find((t) => t.team_id === req.red_team_id) ?? teams[1] ?? teams[0];
  const scouting = computeTeamScoutingLocally(redTeam);
  const selfScouting = computeTeamScoutingLocally(blueTeam);
  const evalRes = evaluateDraftLocally(req, teams, champions);

  const lines: string[] = [
    `# FearlessDesk Stage Coach Brief — ${blueTeam.name} (Blue) vs ${redTeam.name} (Red)`,
    ``,
    `- **Format:** ${req.format.toUpperCase()} — Active Game **G${req.game_number}**`,
    `- **Data Mode:** Demo Data (Synthetic)`,
    `- **Projected Draft Win-Rate:** **${blueTeam.name} ${evalRes.win_probability.blue_pct.toFixed(1)}%** vs **${redTeam.name} ${evalRes.win_probability.red_pct.toFixed(1)}%**`,
    ``,
    `## 1. Macro Scouting Comparison`,
    `| Metric | ${blueTeam.name} (n=${blueTeam.games}) | ${redTeam.name} (n=${redTeam.games}) |`,
    `| --- | ---: | ---: |`,
    `| Overall Win Rate | ${formatPct(blueTeam.wins / Math.max(1, blueTeam.games))} (${blueTeam.wins}W–${blueTeam.games - blueTeam.wins}L) | ${formatPct(redTeam.wins / Math.max(1, redTeam.games))} (${redTeam.wins}W–${redTeam.games - redTeam.wins}L) |`,
    `| Blue / Red Split | ${formatPct(blueTeam.blue_wins / Math.max(1, blueTeam.blue_games))} / ${formatPct(blueTeam.red_wins / Math.max(1, blueTeam.red_games))} | ${formatPct(redTeam.blue_wins / Math.max(1, redTeam.blue_games))} / ${formatPct(redTeam.red_wins / Math.max(1, redTeam.red_games))} |`,
    `| First Kill Rate | ${formatPct(blueTeam.macro.first_kill_rate)} | ${formatPct(redTeam.macro.first_kill_rate)} |`,
    `| Voidgrubs / Game | ${blueTeam.macro.voidgrubs_per_game.toFixed(1)} | ${redTeam.macro.voidgrubs_per_game.toFixed(1)} |`,
    `| Dragons / Game | ${blueTeam.macro.dragons_per_game.toFixed(1)} | ${redTeam.macro.dragons_per_game.toFixed(1)} |`,
    `| Avg Gold Diff | ${blueTeam.macro.avg_money_diff >= 0 ? '+' : ''}${Math.round(blueTeam.macro.avg_money_diff)}g | ${redTeam.macro.avg_money_diff >= 0 ? '+' : ''}${Math.round(redTeam.macro.avg_money_diff)}g |`,
    `| Avg Game Duration | ${formatDuration(blueTeam.avg_duration_sec)} | ${formatDuration(redTeam.avg_duration_sec)} |`,
    ``,
    `## 2. How to Beat ${redTeam.name}`,
    ...scouting.how_to_win.map(
      (i) => `- **[${i.action_type} · ${i.confidence.toUpperCase()} · n=${i.sample_size}] ${i.title}:** ${i.summary} *(${i.evidence})*`,
    ),
    ``,
    `## 3. Fearless Draft State (Game ${req.game_number})`,
    `- **Fearless Locked Champions (${evalRes.locked_champions.length}):** ${evalRes.locked_champions.length > 0 ? evalRes.locked_champions.join(', ') : 'None (Game 1)'}`,
    `- **Current Blue Bans:** ${req.blue_bans.length > 0 ? req.blue_bans.join(', ') : '—'}`,
    `- **Current Red Bans:** ${req.red_bans.length > 0 ? req.red_bans.join(', ') : '—'}`,
    `- **Current Blue Picks:** ${req.blue_picks.length > 0 ? req.blue_picks.join(', ') : '—'}`,
    `- **Current Red Picks:** ${req.red_picks.length > 0 ? req.red_picks.join(', ') : '—'}`,
    ``,
    `## 4. Top-5 Ban & Pick Priorities`,
    `### Recommended Bans`,
    ...evalRes.recommended_bans.map(
      (r, idx) => `${idx + 1}. **${r.champion}** (${r.role}) — ${r.reason} *(Evidence: ${r.evidence}, n=${r.sample_size})*`,
    ),
    ``,
    `### Recommended Picks`,
    ...evalRes.recommended_picks.map(
      (r, idx) => `${idx + 1}. **${r.champion}** (${r.role}) — ${r.reason} *(Evidence: ${r.evidence}, n=${r.sample_size})*`,
    ),
    ``,
    `## 5. Pool Depletion Alerts`,
    ...evalRes.depletion_alerts
      .filter((a) => a.status !== 'OK')
      .map((a) => `- **[${a.status}] ${a.team_name} ${a.role} (${a.player_name}):** ${a.detail}`),
  ];

  if (evalRes.depletion_alerts.every((a) => a.status === 'OK')) {
    lines.push(`- All roles currently hold 3+ comfort picks available.`);
  }

  lines.push(
    ``,
    `## 6. Self-Scouting Cautions (${blueTeam.name})`,
    ...selfScouting.how_to_win.slice(0, 3).map(
      (i) => `- **Watch Out (${i.action_type} · n=${i.sample_size}):** ${i.title} — ${i.evidence}`,
    ),
  );

  return {
    markdown: lines.join('\n'),
    generated_at: new Date().toISOString(),
    data_source: 'synthetic_demo',
  };
}
