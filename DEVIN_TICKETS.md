# FearlessDesk — Parallel Devin Tickets

> **Dispatch command (after GitHub repo `lukiyh12/fearless-desk` is created):**
> `node "G:\내 드라이브\00-HQ\tools\devin-dispatch.mjs" create-ticket --repo lukiyh12/fearless-desk --file DEVIN_TICKETS.md --ticket <N>`
>
> All 3 tickets below have **zero overlapping files** so they can run in parallel (`maxConcurrent: 3`).

---

## Ticket #1: GRID LoL Streaming ETL Pipeline & License Compliance Guard

### Goal
Build the streaming Python ETL pipeline that reads official GRID LoL data from `STL_DATA_DIR` (default `../stl-hackathon-2026-grid-starter`), filters invalid sessions (`session_valid == "True"`), aggregates team macro stats, player champion pools, champion synergies/matchups, and ordered series drafts into gitignored `data_cache/lol_analytics.json`, plus a strict license guard script.

### Owns (Create / Edit Only These Paths)
- `backend/etl/__init__.py`
- `backend/etl/schema.py`
- `backend/etl/meta_loader.py`
- `backend/etl/stream_parser.py`
- `backend/etl/build_cache.py`
- `backend/tests/test_etl.py`
- `scripts/check-no-grid-data.mjs`

### Do Not Edit
- `backend/__init__.py`
- `backend/requirements.txt` (shared base already committed on `main`)
- `backend/tests/__init__.py`
- `backend/engine/**`
- `backend/api/**`
- `frontend/**`
- `AGENTS.md`, `SPEC.md`, `README.md`, `LICENSE`, `.gitignore`

### Requirements
1. Read `meta/*.csv` filtering `title == "lol"` and `games.csv` filtering `session_valid == "True"`.
2. Stream `.jsonl.zst` via `zstandard.ZstdDecompressor().stream_reader()` line by line (never decompress to disk, never load whole files into memory).
3. Merge `seriesState` safely (treat states as partial unless `includesFullState == true`); handle multi-session files where `sequenceNumber` resets on `grid-started-feed`.
4. Extract per game:
   - Draft actions from `team-banned-character` / `team-picked-character` (and fallback to `draftActions` from final full state if needed)
   - Team macro metrics: `firstKill`, Voidgrubs (`player-completed-slayVoidGrub`), Dragons (`player-completed-slayDragon`), Towers (`player-destroyed-tower`), `baronPowerPlays`, `moneyDifference`, `visionScorePerMinute`, `damagePerMinute`, `duration`, `side`, `won`
   - Player metrics: `player_id`, `name`, `roles`, `character`, `kdaRatio`, `killParticipation`, `damagePercentage`, `visionScore`
5. CLI: `python -m backend.etl.build_cache --data-dir ../stl-hackathon-2026-grid-starter --out data_cache/lol_analytics.json [--max-series N]` (plus `--fast-meta-only` mode for sub-second smoke runs).
6. Match the JSON contract defined in `SPEC.md` Section 3.1 exactly.
7. `scripts/check-no-grid-data.mjs`: inspect `git ls-files` and `git diff --cached --name-only`; fail exit code `1` if any `.zst`, `.jsonl`, `meta/*.csv`, `series.csv`, `data_cache/`, or `stl-hackathon-2026-grid-starter/` file is present.
8. Include pytest tests in `backend/tests/test_etl.py` using tiny **synthetic** in-memory fixtures (zero real GRID data committed!).

### Verify
- `python -m pytest backend/tests/test_etl.py -q`
- `node scripts/check-no-grid-data.mjs`
- Report exact command outputs in the PR description. Open PR against `main` ONLY (do not merge).

---

## Ticket #2: Macro Scouting Engine, Fearless Draft War Room Engine & FastAPI Server

### Goal
Build the pure Python analytics/recommendation engine and FastAPI backend matching `SPEC.md` Section 3.2, with an explicitly labeled **synthetic demo fixture** so the API runs cleanly in CI, tests, and hosted preview without proprietary GRID data.

### Owns (Create / Edit Only These Paths)
- `backend/engine/__init__.py`
- `backend/engine/scouting.py`
- `backend/engine/fearless.py`
- `backend/engine/brief.py`
- `backend/api/__init__.py`
- `backend/api/models.py`
- `backend/api/demo_fixture.py`
- `backend/api/main.py`
- `backend/tests/test_engine.py`
- `backend/tests/test_api.py`

### Do Not Edit
- `backend/etl/**`
- `backend/requirements.txt`
- `frontend/**`
- `scripts/**`
- `AGENTS.md`, `SPEC.md`, `LICENSE`, `.gitignore`

### Requirements
1. **Scouting Engine (`backend/engine/scouting.py`):**
   - Blue/Red side win-rate breakdown, early objective priority metrics, duration buckets, player champion pools, and ban-magnet ranking.
   - Generate 3–6 crisp `"how_to_win"` insights per team, each with `{ title, summary, evidence, sample_size, confidence: "high" | "medium" | "low", action_type }`. Mark `sample_size < 3` as `"low"` confidence; never fabricate missing data.
2. **Fearless Draft Engine (`backend/engine/fearless.py`):**
   - Enforce Bo3/Bo5 Fearless Draft lock rules: champions picked in prior games are locked out for BOTH teams in subsequent games.
   - Compute per-team, per-role **Champion Pool Depletion Alerts** (warning when `<= 2` comfort picks with `games >= 2` remain, critical when `0`).
   - Recommend top 5 next-turn bans and picks with transparent weighted scoring (`opponent mastery`, `meta presence`, `synergy`, `counter matchup`, `Fearless squeeze impact`) and exact `evidence` + `sample_size`.
   - Compute explainable **Live Draft Win-Rate Impact** (`blue_pct`, `red_pct`, `delta_from_base`, `factors[]`). Sum of factor impacts must reconcile cleanly with `blue_pct - 50.0` (within rounding tolerance).
3. **Stage Brief Export (`backend/engine/brief.py`):**
   - Produce clean, coach-ready Markdown summarizing matchup overview, macro tendencies, ban priority, Game 1–5 Fearless locks, and depletion risks.
4. **FastAPI Server (`backend/api/main.py`):**
   - Load `data_cache/lol_analytics.json` when present (configurable via `FEARLESS_CACHE_PATH`), otherwise fall back cleanly to `demo_fixture.py` (with `"data_source": "synthetic_demo"` clearly exposed in `/api/health` and UI headers).
   - Enable CORS for `localhost:5173` and configurable `ALLOWED_ORIGINS`.
   - Implement all endpoints in `SPEC.md` Section 3.2:
     - `GET /api/health`
     - `GET /api/teams` (`Cloud9 Kia` pinned first)
     - `GET /api/teams/{team_id}/scouting`
     - `GET /api/champions`
     - `POST /api/draft/evaluate`
     - `POST /api/brief/export`
5. Write thorough unit & API tests (`TestClient`) covering Fearless lock enforcement, Game 3/5 depletion alerts, win-rate factor reconciliation, low-sample labeling, and 404/422 validation.

### Verify
- `python -m pytest backend/tests/test_engine.py backend/tests/test_api.py -q`
- Open PR against `main` ONLY (do not merge).

---

## Ticket #3: FearlessDesk Coaching War Room Frontend (React + TypeScript + Tailwind)

### Goal
Build the coach-first, responsive **FearlessDesk** web app in `frontend/` using Vite + React + TypeScript + Tailwind CSS. Must look like a sharp pro-esports coaching war room (Cloud9 cyan `#00AEEF`, deep slate `#0B111C`, Blue `#3B82F6` vs Red `#EF4444` draft sides, crisp tabular numerals) with ZERO chatbot gimmicks.

### Owns (Create / Edit Only These Paths)
- `frontend/**`

### Do Not Edit
- `backend/**`
- `scripts/**`
- `AGENTS.md`, `SPEC.md`, `LICENSE`, `.gitignore`

### Requirements
1. **API Client + Synthetic Demo Fallback (`frontend/src/api/`):**
   - Typed client targeting `VITE_API_URL` (default `http://localhost:8000`).
   - Clear badge in top bar showing data mode: `Live GRID Cache` vs `Demo Data (Synthetic)`.
   - Graceful offline/demo fallback using a clearly labeled synthetic fixture so `npm run build` works as a standalone static preview (Vercel/GitHub Pages ready for judges!) even without the Python backend running.
2. **Three Crisp Views (Top Nav Tabs):**
   - **Scouting Dossier:** Team selector (`Cloud9 Kia` preset + Opponent switcher), side toggle (`All` / `Blue` / `Red`), Macro Stat cards & comparison chart, Early Objective Priority bars, Player Champion Pool Matrix (click champion to inspect win rate/KDA/sample size), `"How to Win"` insight cards with confidence & `n=` evidence pills.
   - **Fearless Draft War Room (Bo3 / Bo5):**
     - Series Format switch (`Bo3` / `Bo5`) + Game selector (`G1`–`G5`) + live **Fearless Locked Champions** strip showing champions consumed in prior games.
     - Interactive 10-ban / 10-pick Blue vs Red draft board (click slot -> pick from searchable champion drawer; locked champs visually crossed out and disabled).
     - Real-time **Pool Depletion Alerts** per role (`OK` / `WARNING` / `CRITICAL`).
     - Top-5 **Recommended Bans & Picks** with 1-click "Apply to slot" button and transparent evidence tooltips.
     - Prominent **Live Win-Rate Impact** tug-of-war bar + expandable factor breakdown waterfall.
   - **Match Prep Export:** Formatted Stage Coach Brief preview with 1-click **Copy Markdown**, **Download `.md`**, and **Print View** (`@media print` styling).
3. **Testing & Quality:**
   - Vitest + React Testing Library tests covering Fearless lock disabling, game switching, recommendation apply-to-slot, and brief export formatting.
   - Clean accessible contrast, keyboard-friendly navigation, desktop (`1440px`) + tablet (`768px`) layout checks.

### Verify
- `npm --prefix frontend install`
- `npm --prefix frontend run typecheck`
- `npm --prefix frontend test`
- `npm --prefix frontend run build`
- Report exact outputs in the PR description. Open PR against `main` ONLY (do not merge).
