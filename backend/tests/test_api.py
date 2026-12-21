import json

import pytest
from fastapi.testclient import TestClient

from backend.api.demo_fixture import POOLS, build_demo_fixture
from backend.api.main import create_app

DRAFT = {"format": "bo5", "game_number": 1, "blue_team_id": "c9", "red_team_id": "harbor"}


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("FEARLESS_CACHE_PATH", str(tmp_path / "absent.json"))
    monkeypatch.setenv("ALLOWED_ORIGINS", "https://preview.example, https://other.example ")
    with TestClient(create_app()) as test_client:
        yield test_client


def test_demo_health_teams_and_cors(client):
    response = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    assert response.status_code == 200
    assert response.json()["data_source"] == response.headers["X-Data-Source"] == "synthetic_demo"
    assert response.json()["status"] == "ok"
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "X-Data-Source" in response.headers["access-control-expose-headers"]

    preflight = client.options("/api/draft/evaluate", headers={
        "Origin": "https://preview.example", "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type",
    })
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "https://preview.example"
    assert preflight.headers["X-Data-Source"] == "synthetic_demo"

    teams = client.get("/api/teams").json()
    assert [team["name"] for team in teams] == ["Cloud9 Kia", "Aurora Circuit", "Harbor Nine"]
    assert client.get("/api/teams", params={"event": teams[0]["events"][0]}).json() == teams
    assert client.get("/api/teams", params={"event": "unknown"}).json() == []


def test_cache_overrides_fixture(monkeypatch, tmp_path):
    cache = build_demo_fixture()
    cache["data_source"] = "grid_local"
    cache["coverage"]["valid_games"] = 25
    path = tmp_path / "cache.json"
    path.write_text(json.dumps(cache), encoding="utf-8")
    monkeypatch.setenv("FEARLESS_CACHE_PATH", str(path))
    with TestClient(create_app()) as client:
        response = client.get("/api/health")
        assert response.headers["X-Data-Source"] == "grid_local"
        assert response.json()["coverage"]["valid_games"] == 25


def test_scouting_and_champion_filters(client):
    response = client.get("/api/teams/c9/scouting")
    assert response.status_code == 200
    dossier = response.json()
    assert dossier["name"] == "Cloud9 Kia"
    assert 3 <= len(dossier["how_to_win"]) <= 6
    assert dossier["side_splits"]["blue"]["games"] > 0
    champions = client.get("/api/champions", params={"role": "jgl", "min_games": 1}).json()
    assert champions
    assert all("JGL" in champion["roles"] and champion["games"] >= 1 for champion in champions)
    assert client.get("/api/champions?min_games=-1").status_code == 422


def test_draft_and_stage_brief(client):
    draft = {**DRAFT, "game_number": 5, "prior_games_picks": [["Aatrox"], ["Gnar"], ["Jax"], ["Renekton"]]}
    response = client.post("/api/draft/evaluate", json=draft)
    assert response.status_code == 200
    result = response.json()
    assert result["locked_champions"] == ["Aatrox", "Gnar", "Jax", "Renekton"]
    assert len(result["recommended_bans"]) == len(result["recommended_picks"]) == 5
    probability = result["win_probability"]
    assert sum(factor["impact_pct"] for factor in probability["factors"]) == pytest.approx(probability["blue_pct"] - 50)
    assert any(alert["role"] == "TOP" and alert["side"] == "blue" and alert["severity"] == "critical"
               for alert in result["depletion_alerts"])

    response = client.post("/api/brief/export", json=draft)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/markdown")
    brief = response.text
    assert brief.startswith("# Stage Coach Brief")
    assert "Synthetic demo" in brief
    assert "Cloud9 Kia vs. Harbor Nine" in brief
    assert "## Macro tendencies" in brief and "## Ban priority" in brief
    assert "**Game 1:** None recorded." in brief
    assert "**Game 5:** Aatrox, Gnar, Jax, Renekton" in brief
    assert "TOP — CRITICAL" in brief


def test_brief_leaves_future_locks_unknown(client):
    draft = {**DRAFT, "format": "bo3", "game_number": 2, "prior_games_picks": [["aatrox"]]}
    response = client.post("/api/brief/export", json=draft)
    assert response.status_code == 200
    assert "**Game 2:** Aatrox" in response.text
    assert "**Game 3:** Pending results of earlier games." in response.text
    assert "**Game 4:**" not in response.text


def test_demo_can_complete_game_five_after_four_full_drafts(client):
    lineups = list(zip(*POOLS))
    blue_bans, red_bans = lineups[8:10]
    prior = []
    for index in range(0, 8, 2):
        blue_picks, red_picks = lineups[index:index + 2]
        response = client.post("/api/draft/evaluate", json={
            **DRAFT, "game_number": len(prior) + 1, "prior_games_picks": prior,
            "blue_bans": blue_bans, "red_bans": red_bans,
            "blue_picks": blue_picks, "red_picks": red_picks,
        })
        assert response.status_code == 200
        prior.append([*blue_picks, *red_picks])

    game_five = {
        **DRAFT, "game_number": 5, "prior_games_picks": prior,
        "blue_bans": blue_bans, "red_bans": red_bans,
    }
    response = client.post("/api/draft/evaluate", json=game_five)
    assert response.status_code == 200
    result = response.json()
    assert len(result["locked_champions"]) == 40
    assert result["recommended_picks"]
    blue_picks, red_picks = lineups[10:12]
    available = {*blue_picks, *red_picks}
    assert all(item["champion"] in available for item in result["recommended_picks"])
    assert client.post("/api/draft/evaluate", json={
        **game_five, "blue_picks": blue_picks, "red_picks": red_picks,
    }).status_code == 200


def test_missing_teams(client):
    assert client.get("/api/teams/missing/scouting").status_code == 404
    for path in ("/api/draft/evaluate", "/api/brief/export"):
        response = client.post(path, json={**DRAFT, "red_team_id": "missing"})
        assert response.status_code == 404
        assert response.headers["X-Data-Source"] == "synthetic_demo"


@pytest.mark.parametrize("changes", [
    {"format": "bo7"},
    {"format": "bo3", "game_number": 4, "prior_games_picks": [[], [], []]},
    {"game_number": 2},
    {"game_number": 2, "prior_games_picks": [["Aatrox"]], "red_bans": ["aatrox"]},
    {"blue_picks": ["Aatrox"], "red_bans": ["aatrox"]},
    {"red_picks": ["unknown"]},
    {"red_picks": ["  "]},
    {"red_bans": ["Aatrox"] * 6},
    {"red_team_id": "c9"},
])
def test_invalid_draft_state(client, changes):
    response = client.post("/api/draft/evaluate", json={**DRAFT, **changes})
    assert response.status_code == 422
    assert response.headers["X-Data-Source"] == "synthetic_demo"


@pytest.mark.parametrize("path", ["/api/draft/evaluate", "/api/brief/export"])
def test_draft_error_response_shapes(client, path):
    duplicate = client.post(path, json={**DRAFT, "blue_bans": ["Aatrox"], "red_bans": ["aatrox"]})
    assert duplicate.status_code == 422
    assert duplicate.json() == {"detail": "Duplicate champion in current draft: Aatrox"}

    invalid_field = client.post(path, json={**DRAFT, "game_number": "1"})
    assert invalid_field.status_code == 422
    [error] = invalid_field.json()["detail"]
    assert error["loc"] == ["body", "game_number"]
    assert error["type"] == "int_type"

    unknown_team = client.post(path, json={**DRAFT, "blue_team_id": "missing"})
    assert unknown_team.status_code == 404
    assert unknown_team.json() == {"detail": "Unknown team: missing"}
    for response in (duplicate, invalid_field, unknown_team):
        assert response.headers["X-Data-Source"] == "synthetic_demo"
        assert response.headers["content-type"].startswith("application/json")


def test_swapping_team_sides_keeps_fearless_locks(client):
    draft = {**DRAFT, "format": "bo3", "game_number": 2, "prior_games_picks": [["Aatrox"]]}
    for blue, red in (("c9", "harbor"), ("harbor", "c9")):
        response = client.post("/api/draft/evaluate", json={**draft, "blue_team_id": blue, "red_team_id": red})
        assert response.status_code == 200
        result = response.json()
        assert result["locked_champions"] == ["Aatrox"]
        assert {(alert["side"], alert["team_id"]) for alert in result["depletion_alerts"]} == {
            ("blue", blue), ("red", red),
        }
        blue_name, red_name = ("Cloud9 Kia", "Harbor Nine") if blue == "c9" else ("Harbor Nine", "Cloud9 Kia")
        base = result["win_probability"]["factors"][0]
        assert base["detail"].startswith(f"{blue_name} Blue:")
        assert f"{red_name} Red:" in base["detail"]
