"""FastAPI entry point: uvicorn backend.api.main:app."""

import json
import os
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from backend.api.demo_fixture import build_demo_fixture
from backend.api.models import DraftRequest
from backend.engine.brief import build_brief
from backend.engine.fearless import DraftError, evaluate_draft
from backend.engine.scouting import build_scouting

DEFAULT_CACHE = Path(__file__).resolve().parents[2] / "data_cache" / "lol_analytics.json"
DATA_SOURCE_HEADER = "X-Data-Source"


def _load_cache():
    cache_path = Path(os.environ.get("FEARLESS_CACHE_PATH") or DEFAULT_CACHE)
    try:
        with cache_path.open(encoding="utf-8") as cache:
            return json.load(cache)
    except FileNotFoundError:
        return build_demo_fixture()


def create_app():
    data = _load_cache()
    teams = {team["team_id"]: team for team in data["teams"]}
    champions = data["champions"]
    coverage = data["coverage"]
    source = data["data_source"]
    api = FastAPI(title="FearlessDesk")
    origins = {"http://localhost:5173"}
    origins.update(origin.strip() for origin in os.getenv("ALLOWED_ORIGINS", "").split(",") if origin.strip())
    api.add_middleware(
        CORSMiddleware, allow_origins=sorted(origins), allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"], expose_headers=[DATA_SOURCE_HEADER],
    )

    @api.middleware("http")
    async def add_data_source(request: Request, call_next):
        response = await call_next(request)
        response.headers[DATA_SOURCE_HEADER] = source
        return response

    def get_team(team_id):
        try:
            return teams[team_id]
        except KeyError:
            raise HTTPException(status_code=404, detail=f"Unknown team: {team_id}") from None

    def evaluate(request):
        draft = request.model_dump()
        blue, red = get_team(request.blue_team_id), get_team(request.red_team_id)
        try:
            evaluation = evaluate_draft(draft, blue, red, champions, coverage["valid_games"])
        except DraftError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        return draft, blue, red, evaluation

    @api.get("/api/health")
    def health():
        return {"status": "ok", "data_source": source, "coverage": coverage}

    @api.get("/api/teams")
    def list_teams(event: str | None = None):
        return sorted(
            (team for team in teams.values() if event is None or event in team["events"]),
            key=lambda team: (team["name"] != "Cloud9 Kia", team["name"].casefold(), team["team_id"]),
        )

    @api.get("/api/teams/{team_id}/scouting")
    def scouting(team_id: str):
        return build_scouting(get_team(team_id))

    @api.get("/api/champions")
    def list_champions(role: str | None = None, min_games: Annotated[int, Query(ge=0)] = 0):
        return sorted(
            (champion for champion in champions
             if champion["games"] >= min_games and (role is None or role.upper() in champion["roles"])),
            key=lambda champion: (-champion["presence_rate"], champion["name"].casefold()),
        )

    @api.post("/api/draft/evaluate")
    def draft_evaluation(request: DraftRequest):
        return evaluate(request)[3]

    @api.post("/api/brief/export", response_class=PlainTextResponse)
    def brief_export(request: DraftRequest):
        draft, blue, red, evaluation = evaluate(request)
        return PlainTextResponse(
            build_brief(draft, blue, red, evaluation, source), media_type="text/markdown",
        )

    return api


app = create_app()
