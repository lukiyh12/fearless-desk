import type {
  BriefExportRequest,
  BriefExportResponse,
  ChampionMeta,
  DepletionAlert,
  DepletionStatus,
  DraftEvaluateRequest,
  DraftEvaluateResponse,
  DraftRecommendation,
  HealthResponse,
  Role,
  TeamAnalytics,
  TeamScoutingResponse,
} from '../types/fearless';

const DEFAULT_API_URL = 'http://localhost:8000';

const TEAM_TAGS: Array<[RegExp, string]> = [
  [/cloud9/i, 'C9'],
  [/flyquest/i, 'FLY'],
  [/team liquid/i, 'TL'],
  [/100 thieves/i, '100T'],
  [/gen\.g/i, 'GEN'],
  [/^t1$/i, 'T1'],
  [/hanwha life/i, 'HLE'],
  [/dplus kia/i, 'DK'],
  [/kt rolster/i, 'KT'],
  [/^g2\b/i, 'G2'],
  [/fnatic/i, 'FNC'],
  [/karmine corp blue/i, 'KCB'],
  [/karmine corp/i, 'KC'],
  [/^lyon$/i, 'LYON'],
  [/^loud$/i, 'LLL'],
  [/shopify rebellion/i, 'SR'],
  [/dignitas/i, 'DIG'],
  [/sentinels/i, 'SEN'],
  [/bnk fearx/i, 'BFX'],
  [/nongshim/i, 'NS'],
  [/brion/i, 'BRO'],
  [/^drx$/i, 'DRX'],
  [/dn freecs/i, 'DNF'],
  [/movistar koi/i, 'MKOI'],
  [/team vitality/i, 'VIT'],
  [/team heretics/i, 'TH'],
  [/giantx/i, 'GX'],
  [/sk gaming/i, 'SK'],
  [/natus vincere/i, 'NAVI'],
];

function deriveTeamTag(name: string): string {
  const hit = TEAM_TAGS.find(([re]) => re.test(name.trim()));
  if (hit) return hit[1];
  return name.slice(0, 3).toUpperCase();
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL as string | undefined;
  return (configured && configured.trim() ? configured.trim() : DEFAULT_API_URL).replace(/\/+$/, '');
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 1500): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeStatus(raw: unknown, remaining: number): DepletionStatus {
  if (typeof raw === 'string') {
    const upper = raw.toUpperCase();
    if (upper === 'CRITICAL' || upper === 'WARNING' || upper === 'OK') {
      return upper;
    }
  }
  if (remaining <= 0) return 'CRITICAL';
  if (remaining <= 2) return 'WARNING';
  return 'OK';
}

function normalizeEvaluateResponse(
  raw: Record<string, unknown>,
  req: DraftEvaluateRequest,
  teams: TeamAnalytics[],
  champions: ChampionMeta[],
): DraftEvaluateResponse {
  const champRoleMap = new Map<string, Role>(
    champions.map((c) => [c.name, c.roles[0] ?? 'MID']),
  );
  const teamMap = new Map(teams.map((t) => [t.team_id, t]));

  const rawAlerts = Array.isArray(raw.depletion_alerts)
    ? (raw.depletion_alerts as Record<string, unknown>[])
    : [];

  const depletion_alerts: DepletionAlert[] = rawAlerts.map((a) => {
    const teamId = String(a.team_id ?? '');
    const team = teamMap.get(teamId);
    const side: 'blue' | 'red' =
      a.side === 'blue' || a.side === 'red'
        ? a.side
        : teamId === req.red_team_id
          ? 'red'
          : 'blue';
    const remainingChamps = Array.isArray(a.remaining_champions)
      ? (a.remaining_champions as string[])
      : Array.isArray(a.remaining_picks)
        ? (a.remaining_picks as string[])
        : [];
    const remainingCount =
      typeof a.remaining_comfort_count === 'number'
        ? a.remaining_comfort_count
        : typeof a.remaining === 'number'
          ? a.remaining
          : remainingChamps.length;
    const totalCount =
      typeof a.total_comfort_count === 'number'
        ? a.total_comfort_count
        : typeof a.total === 'number'
          ? a.total
          : Math.max(remainingCount, remainingChamps.length);
    const status = normalizeStatus(a.status ?? a.severity, remainingCount);
    const role = (typeof a.role === 'string' ? a.role.toUpperCase() : 'MID') as Role;
    const rolePlayer = team?.players.find((p) => p.primary_role === role)?.name;
    const playerName = String(a.player_name ?? a.player ?? rolePlayer ?? role);

    return {
      team_id: teamId,
      team_name: String(a.team_name ?? team?.name ?? teamId),
      side,
      role,
      player_name: playerName,
      remaining_comfort_count: remainingCount,
      total_comfort_count: totalCount,
      remaining_champions: remainingChamps,
      locked_champions: Array.isArray(a.locked_champions) ? (a.locked_champions as string[]) : [],
      status,
      detail:
        typeof a.detail === 'string' && a.detail.length > 0
          ? a.detail
          : `${playerName} (${role}): ${remainingCount}/${totalCount} comfort picks left`,
    };
  });

  const normalizeRecs = (list: unknown): DraftRecommendation[] => {
    if (!Array.isArray(list)) return [];
    return (list as Record<string, unknown>[]).map((r) => {
      const champion = String(r.champion ?? '');
      const role = (
        typeof r.role === 'string' ? r.role.toUpperCase() : champRoleMap.get(champion) ?? 'MID'
      ) as Role;
      return {
        champion,
        role,
        score: typeof r.score === 'number' ? r.score : 0,
        reason: String(r.reason ?? ''),
        evidence: String(r.evidence ?? ''),
        sample_size: typeof r.sample_size === 'number' ? r.sample_size : 0,
      };
    });
  };

  return {
    locked_champions: Array.isArray(raw.locked_champions)
      ? (raw.locked_champions as string[])
      : [],
    depletion_alerts,
    recommended_bans: normalizeRecs(raw.recommended_bans),
    recommended_picks: normalizeRecs(raw.recommended_picks),
    win_probability: raw.win_probability as DraftEvaluateResponse['win_probability'],
  };
}

export interface FearlessApiClient {
  getHealth: () => Promise<HealthResponse>;
  getTeams: () => Promise<TeamAnalytics[]>;
  getTeamScouting: (teamId: string) => Promise<TeamScoutingResponse>;
  getChampions: () => Promise<ChampionMeta[]>;
  evaluateDraft: (req: DraftEvaluateRequest) => Promise<DraftEvaluateResponse>;
  exportBrief: (req: BriefExportRequest) => Promise<BriefExportResponse>;
}

export function createApiClient(baseUrl = getApiBaseUrl()): FearlessApiClient {
  let cachedTeams: TeamAnalytics[] = [];
  let cachedChampions: ChampionMeta[] = [];

  return {
    getHealth: () => fetchJsonWithTimeout<HealthResponse>(`${baseUrl}/api/health`, undefined, 1200),

    async getTeams(): Promise<TeamAnalytics[]> {
      const raw = await fetchJsonWithTimeout<TeamAnalytics[] | { teams: TeamAnalytics[] }>(
        `${baseUrl}/api/teams`,
      );
      const list = Array.isArray(raw) ? raw : raw.teams;
      cachedTeams = list.map((t) => ({
        ...t,
        tag: t.tag ?? deriveTeamTag(t.name),
        region: t.region ?? (t.events?.[0]?.split(' ')[0] || 'PRO'),
      }));
      return cachedTeams;
    },

    async getTeamScouting(teamId: string): Promise<TeamScoutingResponse> {
      const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
        `${baseUrl}/api/teams/${encodeURIComponent(teamId)}/scouting`,
      );
      if (!raw || !Array.isArray(raw.how_to_win)) throw new Error('Invalid scouting response');
      const actionMap: Record<string, TeamScoutingResponse['how_to_win'][number]['action_type']> = {
        side_select: 'SIDE',
        objective_setup: 'OBJECTIVE',
        ban_priority: 'BAN',
        champion_pool: 'FEARLESS',
        game_tempo: 'MACRO',
        BAN: 'BAN',
        OBJECTIVE: 'OBJECTIVE',
        EARLY: 'EARLY',
        MACRO: 'MACRO',
        FEARLESS: 'FEARLESS',
        SIDE: 'SIDE',
      };
      const rawTeam = (
        raw.team && typeof raw.team === 'object' ? raw.team : raw
      ) as Partial<TeamAnalytics>;
      const name = String(rawTeam.name ?? teamId);
      const normalizedTeam: TeamAnalytics = {
        ...(rawTeam as TeamAnalytics),
        tag: rawTeam.tag ?? deriveTeamTag(name),
        region: rawTeam.region ?? (rawTeam.events?.[0]?.split(' ')[0] || 'PRO'),
      };
      const insights = (raw.how_to_win as Array<Record<string, unknown>>).map((ins) => {
        const rawAction = String(ins.action_type ?? 'MACRO');
        const conf = String(ins.confidence ?? 'medium').toLowerCase();
        return {
          title: String(ins.title ?? ''),
          summary: String(ins.summary ?? ''),
          evidence: String(ins.evidence ?? ''),
          sample_size: typeof ins.sample_size === 'number' ? ins.sample_size : 0,
          confidence: (conf === 'high' || conf === 'low' ? conf : 'medium') as 'high' | 'medium' | 'low',
          action_type: actionMap[rawAction] ?? 'MACRO',
        };
      });
      return { team: normalizedTeam, how_to_win: insights };
    },

    async getChampions(): Promise<ChampionMeta[]> {
      const raw = await fetchJsonWithTimeout<ChampionMeta[] | { champions: ChampionMeta[] }>(
        `${baseUrl}/api/champions`,
      );
      const list = Array.isArray(raw) ? raw : raw.champions;
      if (!Array.isArray(list)) throw new Error('Invalid champions response');
      cachedChampions = list;
      return cachedChampions;
    },

    async evaluateDraft(req: DraftEvaluateRequest): Promise<DraftEvaluateResponse> {
      const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
        `${baseUrl}/api/draft/evaluate`,
        { method: 'POST', body: JSON.stringify(req) },
      );
      if (!raw?.win_probability) throw new Error('Invalid draft evaluation response');
      return normalizeEvaluateResponse(raw, req, cachedTeams, cachedChampions);
    },

    async exportBrief(req: BriefExportRequest): Promise<BriefExportResponse> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      try {
        const res = await fetch(`${baseUrl}/api/brief/export`, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(req),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        const contentType = res.headers.get('content-type') ?? '';
        const rawText = await res.text();
        const parsed = contentType.includes('application/json')
          ? JSON.parse(rawText) as Partial<BriefExportResponse>
          : { markdown: rawText };
        if (!parsed?.markdown?.trim()) throw new Error('Invalid brief response');
        return {
          markdown: parsed.markdown,
          generated_at: parsed.generated_at ?? new Date().toISOString(),
          data_source: parsed.data_source ?? 'grid_local',
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export const apiClient = createApiClient();
