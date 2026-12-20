# FearlessDesk

> **LoL Macro Scouting & Bo3/Bo5 Fearless Draft War Room for Cloud9 Kia**  
> **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** — Category 2 (LoL) & Bonus Prize ([AI_SHOWCASE.md](AI_SHOWCASE.md)).  
> **Live Demo (Synthetic Showcase Data):** https://fearless-desk.vercel.app

## What It Does
FearlessDesk eliminates spreadsheet chaos before pro League of Legends matches with three coach-first visual views:
1. **Scouting Dossier** — Blue/Red side splits, early objective priority (First Kill, Voidgrubs, Dragons, Towers, Baron power plays), gold/vision/total-DPM profiles, player champion pools, ban-magnet scores, and evidence-backed `"How to Win"` bullets (`n=` sample sizes).
2. **Fearless Draft War Room (Bo3 / Bo5)** — Tracks prior-game Fearless champion locks across Games 1–5, surfaces role-level Champion Pool Depletion alerts, recommends top-5 bans/picks with numeric rationale, and displays an explainable Live Draft Win-Rate Impact breakdown.
3. **Match Prep Export** — One-click printable / Markdown Stage Coach Brief.

## Verified 745-Series Local GRID Benchmarks
Running `python -m backend.etl.build_cache --data-dir ../stl-hackathon-2026-grid-starter --out data_cache/lol_analytics.json --workers 4` processes **745 series / 1,697 valid games** (`44` invalid sessions dropped) in **`165s`** (`6.2 MB` gitignored cache):

| Team | Games | W–L (WR) | Blue / Red | Voidgrubs | Dragons | Towers | Baron PP |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Cloud9 Kia** | 142 | 90–52 (63.4%) | 72% / 55% | 1.64 | 2.74 | 6.85 | 62% |
| **FlyQuest** | 113 | 75–38 (66.4%) | 69% / 64% | 1.90 | 2.62 | 6.88 | 53% |
| **Gen.G Esports** | 115 | 86–29 (74.8%) | — | 2.48 | 2.63 | 7.37 | — |
| **T1** | 108 | 69–39 (63.9%) | — | 1.81 | 2.29 | 6.73 | — |

Exact 1-to-1 `5! = 120` role inference (`backend/etl/role_inference.py`) recovers Cloud9 Kia's full roster accurately: `Thanatos (TOP)`, `Blaber (JGL)`, `Loki / APA (MID)`, `Zven / Tactical (BOT)`, `Vulcan (SUP)`.

## Data License Notice (No GRID Data Stored Here)
This repository contains **zero** official GRID esports data files (`.jsonl.zst`, `.jsonl`, `meta/*.csv`, `series.csv`, or reconstructable dumps). Per the proprietary GRID Hackathon Data License, clone the official data repository **outside** this directory:

```bash
git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
cd ../stl-hackathon-2026-grid-starter
git sparse-checkout set lol meta
```

Run the compliance check before every commit:

```bash
node scripts/check-no-grid-data.mjs
```

When `STL_DATA_DIR` is absent (for CI or hosted preview), the API and UI run on an explicitly labeled **synthetic demo dataset**.

## Planned Structure & JetBrains Tooling
- `backend/` (**PyCharm**): Streaming Python 3.13 + `zstandard` ETL, Macro Scouting & Fearless Draft engines, FastAPI server.
- `frontend/` (**WebStorm**): React 19 + TypeScript + Vite + Tailwind Coaching War Room UI.
- `AI_SHOWCASE.md` (**JetBrains Air / Junie**): Workflow write-up for the Bonus Prize.

## Quick Start
```bash
# Backend
pip install -r backend/requirements.txt
python -m backend.etl.build_cache --data-dir ../stl-hackathon-2026-grid-starter --out data_cache/lol_analytics.json --workers 4
uvicorn backend.api.main:app --reload

# Frontend
cd frontend
npm ci
npm run dev
```

## Verification
- Backend tests: `python -m pytest backend/tests -q` (`35 passed`)
- Frontend checks: `npm run typecheck && npm test && npm run build` (`7 passed`)
- JetBrains static inspection: PyCharm Community `2025.2.6.1` `inspect.bat` (`exit 0`, `0 errors`)
- License guard: `node scripts/check-no-grid-data.mjs` (`0 forbidden paths`)

## License
MIT License — see [LICENSE](LICENSE).
