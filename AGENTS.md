# FearlessDesk — Agent & Contributor Guide

**Cloud9 x JetBrains: Sky's The Limit Hackathon 2026**
- **Category:** Category 2 (LoL) — Macro Scouting & Draft Management System
- **Bonus Prize:** Best AI-Powered Workflow Story (`AI_SHOWCASE.md` + short workflow clip)
- **Required Tooling:** JetBrains IDEs (**PyCharm** for `backend/`, **WebStorm** for `frontend/`) + **JetBrains Air / Junie** (keep `.idea/`, `.junie/`, `.air/` project configs committed; ignore volatile `.idea/workspace.xml` and `.idea/shelf/`).

## Critical Data License Rule (NEVER VIOLATE)
- The official GRID dataset (`stl-hackathon-2026-grid-starter`) is **proprietary — NO redistribution**.
- **NEVER** commit, copy, upload, or mirror `.zst`, `.jsonl`, `meta/*.csv`, `lol/series.csv`, raw event streams, or reconstructable dumps inside this repository.
- Always read GRID data from outside this repo via environment variable `STL_DATA_DIR` (default: `../stl-hackathon-2026-grid-starter`).
- Write generated ETL caches strictly to gitignored `data_cache/`.
- Before any commit or PR, run: `node scripts/check-no-grid-data.mjs`.

## Repository Layout & Ownership Boundaries
- `backend/etl/` — Streaming GRID LoL ETL parser (`zstandard` + `meta/*.csv` -> `data_cache/lol_analytics.json`) & compliance tests.
- `backend/engine/` — Macro Scouting, Fearless Draft (Bo3/Bo5) state machine, Ban/Pick recommendation & explainable Win-Rate Impact model.
- `backend/api/` — FastAPI HTTP server reading `data_cache/lol_analytics.json` (with safe synthetic demo fixture fallback when `STL_DATA_DIR` is absent in CI/hosted preview).
- `frontend/` — React + TypeScript + Vite + Tailwind Coaching War Room UI (zero chatbot gimmicks — coach-first visual workspace).
- `scripts/` — `check-no-grid-data.mjs` compliance guard & helper scripts.

## Verified GRID LoL Schema Facts (`2025–2026`)
- `lol/series.csv`: 745 series (`Cloud9 Kia`: 53 series), cols `series_id, event, stage, scheduled_start, teams, file`.
- `meta/*.csv` (filter `title == "lol"`):
  - `teams.csv`: 45 LoL teams
  - `players.csv`: 282 LoL players
  - `characters.csv`: 155 LoL champions
  - `tournaments.csv`: 45 tournaments/stages (`LCK`, `LEC`, `LTA North/South`, `LCS`)
  - `games.csv`: 1,741 games (**filter `session_valid == "True"` -> 1,697 valid games**)
  - `rosters.csv`: 17,427 rows
- Streaming `.jsonl.zst` (`events_{seriesId}_grid.jsonl.zst`):
  - Draft events: `team-banned-character`, `team-picked-character`, and `seriesState.games[].draftActions`
  - Objectives: `player-completed-slayDragon`, `player-completed-slayVoidGrub`, `player-completed-destroyTurretPlate*`, `player-destroyed-tower`, `baronPowerPlays`, `objectives`
  - Macro metrics on `game.team`: `money`, `moneyDifference`, `moneyPerMinute`, `totalMoneyEarned`, `netWorth`, `experiencePoints`, `visionScore`, `visionScorePerMinute`, `damagePerMinute`, `firstKill`, `forwardPercentage`, `structuresDestroyed`, `side`, `won`
  - Player metrics on `game.team.player`: `roles`, `character`, `kdaRatio`, `killParticipation`, `damagePercentage`, `moneyPercentage`, `visionScore`, `unitKills`, `objectives`
- Always treat `seriesState` as partial unless `includesFullState == true`.

## Verification Commands
- Backend tests: `python -m pytest backend/tests -q`
- Frontend typecheck & build: `npm --prefix frontend run typecheck && npm --prefix frontend run build`
- Frontend unit tests: `npm --prefix frontend test`
- Data license guard: `node scripts/check-no-grid-data.mjs`

## Git & PR Rules
- Open Pull Requests against `main` only. Never merge directly to `main`, never deploy, and never commit secrets or GRID data.
