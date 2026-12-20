# FearlessDesk — Technical Specification (v1.0)

> **One-liner:** Coach-first League of Legends Macro Scouting & Bo3/Bo5 **Fearless Draft** War Room built for Cloud9 Kia on official 2025–2026 GRID esports data (`LCK`, `LEC`, `LTA North/South`, `LCS`).

## 1. Product Goals & Judging Fit
- **Problem:** Before a match, LoL coaching staff juggle spreadsheets to track opponent champion pools, patch trends, early objective habits, and shrinking champion pools across Fearless Draft series (Games 1–5).
- **Solution:** Three crisp, zero-jargon coaching views (no chatbot box) where every claim carries transparent sample-size evidence (`n=18 games`, `12W–6L`, `70%`):
  1. **Scouting Dossier** — Opponent scouting + Cloud9 Kia self-scouting (Blue/Red side splits, early objective priority: First Kill, Voidgrubs, First Dragon, Herald/Baron, Gold/XP & Vision/min diffs, duration profile, player champion pool matrix, ban-magnet index, auto-generated `"How to Win"` bullets).
  2. **Fearless Draft War Room (Bo3 / Bo5)** — Interactive 10-ban / 10-pick draft simulator synced with prior games' **Fearless locks** (Champions picked in Games 1..k-1 are automatically locked out across subsequent games). Shows:
     - Role-level **Champion Pool Depletion** alerts (e.g., *"Opponent Jungle has only 2 high-proficiency comfort picks left"*).
     - Top-5 **Recommended Bans & Picks** with numeric rationale (`+WR delta`, `opponent pick%`, `sample_size`).
     - Transparent **Live Draft Win-Rate Impact** meter breaking down Blue/Red predicted probability into explainable components (base side rate, champion strength, player mastery, Fearless squeeze penalty, macro synergy).
  3. **Match Prep Export** — One-click printable / Markdown Stage Coach Brief (opponent tendencies, ban tree, Game 1–3 Fearless triggers, self-scouting cautions).

## 2. Tech Stack (JetBrains Dual-IDE Evidence)
- **Backend (`backend/` — PyCharm):** Python 3.13, `zstandard` (`0.25+`), `FastAPI`, `Pydantic v2`, `uvicorn`, `pytest`.
- **Frontend (`frontend/` — WebStorm):** React 19, TypeScript, Vite, Tailwind CSS, Recharts (or lightweight SVG charts), Lucide icons, Vitest.
- **Agentic Workflow (Bonus Prize):** JetBrains Air / Junie + Core Devin parallel PRs (`AI_SHOWCASE.md`).
- **Hosting Strategy:**
  - Local judge mode reads `STL_DATA_DIR` (`../stl-hackathon-2026-grid-starter`) and builds `data_cache/lol_analytics.json` (gitignored).
  - Hosted demo mode serves the frontend + API using **explicitly labeled synthetic showcase data** (`demo_fixture.py` / `demoData.ts`) — zero proprietary GRID raw files or reconstructable match dumps in Git.

## 3. Shared Data Contract (`lol_analytics.json` & REST API)

### 3.1 Core JSON Schema (produced by `backend/etl/`, consumed by `backend/engine/` & `backend/api/`)
```json
{
  "schema_version": "1.0",
  "data_source": "grid_local | synthetic_demo",
  "generated_at": "ISO-8601",
  "coverage": {
    "series_count": 745,
    "valid_games": 1697,
    "dropped_invalid_games": 44,
    "patches": ["15.1", "..."],
    "events": ["LCK - LCK Cup 2025", "..."]
  },
  "teams": [
    {
      "team_id": "string",
      "name": "Cloud9 Kia",
      "events": ["..."],
      "games": 0,
      "wins": 0,
      "blue_games": 0,
      "blue_wins": 0,
      "red_games": 0,
      "red_wins": 0,
      "avg_duration_sec": 0,
      "macro": {
        "first_kill_rate": 0.0,
        "voidgrubs_per_game": 0.0,
        "dragons_per_game": 0.0,
        "towers_per_game": 0.0,
        "baron_power_play_rate": 0.0,
        "avg_money_diff": 0.0,
        "avg_vision_per_min": 0.0,
        "avg_dpm": 0.0
      },
      "ban_targets": [
        { "character_id": "string", "name": "string", "bans_against": 0, "ban_rate": 0.0 }
      ],
      "own_bans": [
        { "character_id": "string", "name": "string", "bans": 0, "ban_rate": 0.0 }
      ],
      "players": [
        {
          "player_id": "string",
          "name": "string",
          "primary_role": "TOP|JGL|MID|BOT|SUP|FLEX",
          "games": 0,
          "champions": [
            {
              "character_id": "string",
              "name": "string",
              "games": 0,
              "wins": 0,
              "avg_kda": 0.0,
              "avg_kp": 0.0,
              "avg_dmg_pct": 0.0,
              "avg_vision": 0.0
            }
          ]
        }
      ]
    }
  ],
  "champions": [
    {
      "character_id": "string",
      "name": "string",
      "games": 0,
      "wins": 0,
      "bans": 0,
      "pick_rate": 0.0,
      "ban_rate": 0.0,
      "presence_rate": 0.0,
      "roles": ["TOP"],
      "synergies": [{ "partner": "string", "games": 0, "wins": 0 }],
      "matchups": [{ "opponent": "string", "games": 0, "wins": 0 }]
    }
  ],
  "series_drafts": [
    {
      "series_id": "string",
      "event": "string",
      "scheduled_start": "ISO-8601",
      "games": [
        {
          "game_number": 1,
          "game_id": "string",
          "patch": "string",
          "blue_team_id": "string",
          "red_team_id": "string",
          "winner_team_id": "string",
          "bans": [{ "order": 1, "side": "blue|red", "team_id": "string", "character_name": "string" }],
          "picks": [{ "order": 1, "side": "blue|red", "team_id": "string", "character_name": "string", "player_name": "string" }]
        }
      ]
    }
  ]
}
```

### 3.2 REST API Endpoints (`backend/api/`)
- `GET /api/health` -> `{ status, data_source, coverage }`
- `GET /api/teams` -> List of teams sorted with `Cloud9 Kia` pinned first (optional `?event=` filter)
- `GET /api/teams/{team_id}/scouting` -> Full macro scouting dossier + `"how_to_win"` insights (each carrying `evidence`, `sample_size`, `confidence`: `high|medium|low`)
- `GET /api/champions` -> Champion meta summary (`?role=`, `?min_games=`)
- `POST /api/draft/evaluate` -> Body:
  ```json
  {
    "format": "bo5",
    "game_number": 3,
    "blue_team_id": "string",
    "red_team_id": "string",
    "prior_games_picks": [["Aatrox", "Sejuani", "..."], ["..."]],
    "blue_bans": ["..."],
    "red_bans": ["..."],
    "blue_picks": ["..."],
    "red_picks": ["..."]
  }
  ```
  Returns:
  - `locked_champions`: deduplicated Fearless locks from prior games
  - `depletion_alerts`: per-team, per-role remaining comfort picks (`<= 2` -> warning, `0` -> critical)
  - `recommended_bans`: top 5 next-turn bans with `{ champion, score, reason, evidence, sample_size }`
  - `recommended_picks`: top 5 next-turn picks with `{ champion, score, reason, evidence, sample_size }`
  - `win_probability`: `{ blue_pct, red_pct, delta_from_base, factors: [{ label, impact_pct, detail }] }`
- `POST /api/brief/export` -> Returns ready-to-print Markdown Stage Coach Brief for the current scouting + Fearless draft state.

## 4. Non-Functional Requirements
- **Transparency over black boxes:** Every win-rate factor and scouting bullet shows exact sample size (`n=...`). Never invent statistics when `n < 3` (label `low` confidence).
- **Performance:** ETL supports `--max-series N` for fast iteration and full 745-series run; API responses `< 150ms` from loaded JSON cache.
- **Compliance:** `scripts/check-no-grid-data.mjs` exits non-zero if any `.zst`, `.jsonl`, `meta/*.csv`, or `series.csv` file exists tracked/staged in Git.
- **UI Quality:** Crisp esports coaching dark palette (Cloud9 cyan `#00AEEF` accent, deep slate canvas `#0B111C`, Blue `#3B82F6` vs Red `#EF4444` draft sides, tabular monospace numbers, responsive desktop + tablet).
