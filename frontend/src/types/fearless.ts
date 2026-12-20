export type Role = 'TOP' | 'JGL' | 'MID' | 'BOT' | 'SUP';
export type PlayerRole = Role | 'FLEX';
export type SideFilter = 'all' | 'blue' | 'red';
export type SeriesFormat = 'bo3' | 'bo5';
export type Confidence = 'high' | 'medium' | 'low';
export type DepletionStatus = 'OK' | 'WARNING' | 'CRITICAL';
export type DataSource = 'grid_local' | 'synthetic_demo';

export interface CoverageInfo {
  series_count: number;
  valid_games: number;
  dropped_invalid_games: number;
  patches: string[];
  events: string[];
}

export interface HealthResponse {
  status: string;
  data_source: DataSource;
  coverage: CoverageInfo;
}

export interface MacroStats {
  first_kill_rate: number;
  voidgrubs_per_game: number;
  dragons_per_game: number;
  towers_per_game: number;
  baron_power_play_rate: number;
  avg_money_diff: number;
  avg_vision_per_min: number;
  avg_dpm: number;
}

export interface BanTarget {
  character_id: string;
  name: string;
  bans_against: number;
  ban_rate: number;
}

export interface OwnBan {
  character_id: string;
  name: string;
  bans: number;
  ban_rate: number;
}

export interface PlayerChampionStat {
  character_id: string;
  name: string;
  games: number;
  wins: number;
  avg_kda: number;
  avg_kp: number;
  avg_dmg_pct: number;
  avg_vision: number;
}

export interface PlayerProfile {
  player_id: string;
  name: string;
  primary_role: PlayerRole;
  games: number;
  champions: PlayerChampionStat[];
}

export interface TeamAnalytics {
  team_id: string;
  name: string;
  tag: string;
  region: string;
  events: string[];
  games: number;
  wins: number;
  blue_games: number;
  blue_wins: number;
  red_games: number;
  red_wins: number;
  avg_duration_sec: number;
  macro: MacroStats;
  blue_macro?: MacroStats;
  red_macro?: MacroStats;
  ban_targets: BanTarget[];
  own_bans: OwnBan[];
  players: PlayerProfile[];
}

export interface HowToWinInsight {
  title: string;
  summary: string;
  evidence: string;
  sample_size: number;
  confidence: Confidence;
  action_type: 'BAN' | 'OBJECTIVE' | 'EARLY' | 'MACRO' | 'FEARLESS' | 'SIDE';
}

export interface TeamScoutingResponse {
  team: TeamAnalytics;
  how_to_win: HowToWinInsight[];
}

export interface ChampionSynergy {
  partner: string;
  games: number;
  wins: number;
}

export interface ChampionMatchup {
  opponent: string;
  games: number;
  wins: number;
}

export interface ChampionMeta {
  character_id: string;
  name: string;
  games: number;
  wins: number;
  bans: number;
  pick_rate: number;
  ban_rate: number;
  presence_rate: number;
  roles: Role[];
  synergies: ChampionSynergy[];
  matchups: ChampionMatchup[];
}

export interface DraftEvaluateRequest {
  format: SeriesFormat;
  game_number: number;
  blue_team_id: string;
  red_team_id: string;
  prior_games_picks: string[][];
  blue_bans: string[];
  red_bans: string[];
  blue_picks: string[];
  red_picks: string[];
}

export interface DepletionAlert {
  team_id: string;
  team_name: string;
  side: 'blue' | 'red';
  role: Role;
  player_name: string;
  remaining_comfort_count: number;
  total_comfort_count: number;
  remaining_champions: string[];
  locked_champions: string[];
  status: DepletionStatus;
  detail: string;
}

export interface DraftRecommendation {
  champion: string;
  role: Role;
  score: number;
  reason: string;
  evidence: string;
  sample_size: number;
}

export interface WinRateFactor {
  label: string;
  impact_pct: number;
  detail: string;
}

export interface WinProbability {
  blue_pct: number;
  red_pct: number;
  delta_from_base: number;
  factors: WinRateFactor[];
}

export interface DraftEvaluateResponse {
  locked_champions: string[];
  depletion_alerts: DepletionAlert[];
  recommended_bans: DraftRecommendation[];
  recommended_picks: DraftRecommendation[];
  win_probability: WinProbability;
}

export interface GameDraftState {
  blueBans: (string | null)[];
  redBans: (string | null)[];
  bluePicks: (string | null)[];
  redPicks: (string | null)[];
}

export interface BriefExportRequest {
  format: SeriesFormat;
  game_number: number;
  blue_team_id: string;
  red_team_id: string;
  prior_games_picks: string[][];
  blue_bans: string[];
  red_bans: string[];
  blue_picks: string[];
  red_picks: string[];
}

export interface BriefExportResponse {
  markdown: string;
  generated_at: string;
  data_source: DataSource;
}
