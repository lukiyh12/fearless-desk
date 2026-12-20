# FearlessDesk

> **LoL Macro Scouting & Bo3/Bo5 Fearless Draft War Room for Cloud9 Kia**  
> Built for **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** — Category 2 (LoL) & Bonus Prize (Best AI-Powered Workflow Story).

## What It Does
FearlessDesk eliminates spreadsheet chaos before pro League of Legends matches with three coach-first visual views:
1. **Scouting Dossier** — Blue/Red side splits, early objective priority (First Kill, Voidgrubs, Dragons, Towers, Baron power plays), gold/vision/DPM profiles, player champion pools, ban-magnet scores, and evidence-backed `"How to Win"` bullets (`n=` sample sizes).
2. **Fearless Draft War Room (Bo3 / Bo5)** — Tracks prior-game Fearless champion locks across Games 1–5, surfaces role-level Champion Pool Depletion alerts, recommends top-5 bans/picks with numeric rationale, and displays an explainable Live Draft Win-Rate Impact breakdown.
3. **Match Prep Export** — One-click printable / Markdown Stage Coach Brief.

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

## Quick Start (Once PRs #1–#3 Are Merged)
```bash
# Backend
pip install -r backend/requirements.txt
python -m backend.etl.build_cache --data-dir ../stl-hackathon-2026-grid-starter --out data_cache/lol_analytics.json
uvicorn backend.api.main:app --reload

# Frontend
npm --prefix frontend install
npm --prefix frontend run dev
```

## License
MIT License — see [LICENSE](LICENSE).
