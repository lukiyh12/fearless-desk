import csv
import io
import json
import os
import subprocess
from datetime import datetime
from pathlib import Path

import pytest
import zstandard

from backend.etl import build_cache
from backend.etl.schema import GameMeta
from backend.etl.stream_parser import parse_feed


def _event(kind, *, games=None, full=False, actor=None, target=None):
    event = {"type": kind, "includesFullState": full}
    if games is not None:
        event["seriesState"] = {"id": "s", "games": games}
    if actor is not None:
        event["actor"] = actor
    if target is not None:
        event["target"] = target
    return event


def _envelope(seq, *events):
    return {"sequenceNumber": seq, "events": events}


def _compressed(envelopes):
    return zstandard.ZstdCompressor().compress(
        "".join(json.dumps(env) + "\n" for env in envelopes).encode()
    )


def _game_meta(identifier="one", number=1):
    return GameMeta(identifier, number, "99.1", "a", {"a": "blue", "b": "red"})


def _draft(kind, order, team, champion):
    return {
        "type": kind, "sequenceNumber": order, "drafter": {"id": team},
        "draftable": {"id": champion, "name": champion.upper()},
    }


def _pick(game_id, team, champion):
    return _event(
        "team-picked-character", games=[{"id": game_id}],
        actor={"id": team}, target={"id": champion, "state": {"name": champion.upper()}},
    )


def _objective(kind, game_id="one", actor=None):
    return _event(
        kind, games=[{"id": game_id}],
        actor=actor or {"id": "p", "state": {"teamId": "a", "game": {"id": game_id}}},
    )


def test_stream_merges_partial_by_id_and_replaces_full_state():
    game = {"id": "one", "teams": [
        {"id": "a", "firstKill": True, "players": [{"id": "p", "roles": ["jungle"]}]},
        {"id": "b"},
    ], "clock": {"currentSeconds": 900}}
    update = {"id": "one", "teams": [{"id": "a", "players": [{"id": "p", "kdaRatio": 8}]}]}
    events = [
        _envelope(1, _event("grid-started-feed")),
        _envelope(2, _event("series-started-game", games=[game, {"id": "stale"}], full=True)),
        _envelope(3, _event("snapshot", games=[game], full=True)),
        _envelope(4, _event("player-killed-player", games=[update])),
        _envelope(5, _event("test", games=[])),
    ]
    source = io.BytesIO(_compressed(events[:2]) + _compressed(events[2:]))
    [parsed] = parse_feed(source, {1: {"one": _game_meta(), "stale": _game_meta("stale", 2)}})
    blue, red = parsed.teams
    assert (parsed.duration, blue.first_kill, blue.players[0].roles, blue.players[0].kda, red.id) == (
        900, True, ("JGL",), 8, "b",
    )
    assert not source.closed


def test_stream_draft_fallback_uses_partial_state():
    first = dict(_draft("ban", 1, "b", "x"), id="draft-x")
    second = dict(_draft("pick", 2, "a", "y"), id="draft-y")
    events = [
        _envelope(1, _event("grid-started-feed")),
        _envelope(2, _event("snapshot", full=True, games=[{"id": "one", "draftActions": [first]}])),
        _envelope(3, _event("snapshot", games=[{"id": "one", "draftActions": [second]}])),
    ]
    [game] = parse_feed(io.BytesIO(_compressed(events)), {1: {"one": _game_meta()}})
    assert [(action.kind, action.order, action.character_id) for action in game.draft] == [
        ("ban", 1, "x"), ("pick", 2, "y"),
    ]


def test_stream_sessions_are_isolated_and_sequences_may_restart():
    game = {"id": "one", "teams": [{"id": "a"}, {"id": "b"}]}
    objective = _objective("player-completed-slayVoidGrub")
    events = [
        _envelope(1, _event("grid-started-feed")),
        _envelope(2, _event("series-ended-game", games=[game], full=True)),
        _envelope(3, _pick("one", "a", "x"), objective),
        _envelope(3, objective),
        _envelope(4, _event("grid-ended-feed")),
        _envelope(1, _event("grid-started-feed")),
        _envelope(2, _event("series-ended-game", games=[game], full=True), objective, objective),
        _envelope(1, _event("grid-started-feed")),
        _envelope(2, _event("series-ended-game", games=[game], full=True)),
        _envelope(3, _objective("player-destroyed-tower")),
    ]
    first, third = parse_feed(io.BytesIO(_compressed(events)), {1: {"one": _game_meta()}, 3: {"one": _game_meta()}})
    assert first.teams[0].voidgrubs == 1
    assert first.draft[0].character_id == "x"
    assert third.teams[0].towers == 1
    assert third.teams[0].voidgrubs == 0
    assert third.draft == ()


def _write_table(path, *rows):
    with path.open("w", newline="", encoding="utf-8") as output:
        writer = csv.DictWriter(output, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


@pytest.fixture
def dataset(tmp_path):
    (tmp_path / "lol").mkdir()
    (tmp_path / "meta").mkdir()
    series = {
        "series_id": "s", "event": "Synthetic Cup", "scheduled_start": "2099-01-01T00:00:00Z",
        "file": "lol/events_s_grid.jsonl.zst",
    }
    _write_table(tmp_path / "lol" / "series.csv", series,
                 dict(series, series_id="unselected", event="Not Selected", file="lol/missing.zst"))
    game = {
        "title": "lol", "series_id": "s", "game_id": "one", "game_number": 1,
        "patch": "99.1", "session": 1, "session_valid": "True", "winner_team_id": "a",
        "team1_id": "a", "team1_side": "blue", "team2_id": "b", "team2_side": "red",
    }
    _write_table(
        tmp_path / "meta" / "games.csv", game,
        dict(game, game_id="one", session=2, session_valid="False", patch="invalid"),
        dict(game, game_id="other", title="val", patch="wrong title"),
        dict(game, series_id="unselected", patch="not selected"),
    )
    for table, key, records in (
        ("teams", "team_id", {"a": "Synthetic A", "b": "Synthetic B"}),
        ("players", "player_id", {"p": "Synthetic P", "q": "Synthetic Q", "r": "Synthetic R"}),
        ("characters", "character_id", {"x": "X", "y": "Y", "z": "Z", "v": "V", "w": "W"}),
    ):
        _write_table(tmp_path / "meta" / f"{table}.csv",
                     *[{"title": "lol", key: cid, "name": name} for cid, name in records.items()],
                     {"title": "val", key: next(iter(records)), "name": "Wrong title"})
    return tmp_path


def test_aggregate_exact_cache_contract(dataset, monkeypatch, capsys):
    blue = {
        "id": "a", "won": True, "firstKill": True, "moneyDifference": 1200,
        "visionScorePerMinute": 4, "damagePerMinute": 250, "baronPowerPlays": [{}],
        "players": [
            {"id": "p", "roles": ["Top"], "character": {"id": "x"}, "kdaRatio": 4,
             "killParticipation": 75, "damagePercentage": 30, "visionScore": 21},
            {"id": "q", "roles": ["support"], "character": {"id": "y"}},
        ],
    }
    red = {"id": "b", "won": False, "visionScore": 30, "players": [
        {"id": "r", "character": {"id": "z"}},
    ]}
    game = {"id": "one", "duration": "PT30M", "teams": [blue, red], "draftActions": [
        _draft("pick", 5, "a", "y"), _draft("ban", 2, "b", "w"),
        _draft("pick", 4, "b", "z"), _draft("ban", 1, "a", "v"),
        _draft("pick", 3, "a", "x"),
    ]}
    (dataset / "lol" / "events_s_grid.jsonl.zst").write_bytes(_compressed([
        _envelope(1, _event("grid-started-feed")),
        _envelope(2, _pick("one", "a", "x"),
                  _objective("player-completed-slayVoidGrub"),
                  _objective("player-completed-slayDragon"),
                  _objective("player-completed-slayCloudDrake"),
                  _objective("player-destroyed-tower")),
        _envelope(3, _event("series-ended-game", full=True, games=[game])),
        _envelope(1, _event("grid-started-feed")),
        _envelope(2, _event("series-ended-game", full=True, games=[{"id": "one", "teams": [blue]}])),
    ]))
    repo = dataset / "repo"
    repo.mkdir()
    monkeypatch.setattr(build_cache, "_REPO_ROOT", repo)
    out = repo / "data_cache" / "lol_analytics.json"
    build_cache.main(["--data-dir", str(dataset), "--max-series", "1", "--out", str(out)])
    assert capsys.readouterr().out == f"Wrote {out} (1 valid games)\n"
    cache = json.loads(out.read_text(encoding="utf-8"))
    assert set(cache) == {"schema_version", "data_source", "generated_at", "coverage", "teams", "champions", "series_drafts"}
    assert cache["schema_version"] == "1.0"
    assert cache["data_source"] == "grid_local"
    assert datetime.fromisoformat(cache["generated_at"]).utcoffset().total_seconds() == 0
    assert cache["coverage"] == {
        "series_count": 1, "valid_games": 1, "dropped_invalid_games": 1,
        "patches": ["99.1"], "events": ["Synthetic Cup"],
    }
    a, b = cache["teams"]
    assert set(a) == {
        "team_id", "name", "events", "games", "wins", "blue_games", "blue_wins",
        "red_games", "red_wins", "avg_duration_sec", "macro", "ban_targets", "own_bans", "players",
    }
    assert (a["name"], a["wins"], a["blue_games"], a["blue_wins"], a["avg_duration_sec"]) == (
        "Synthetic A", 1, 1, 1, 1800,
    )
    assert (b["games"], b["red_games"], b["red_wins"], b["macro"]["avg_vision_per_min"]) == (1, 1, 0, 1)
    assert a["macro"] == {
        "first_kill_rate": 1, "voidgrubs_per_game": 1, "dragons_per_game": 1, "towers_per_game": 1,
        "baron_power_play_rate": 1, "avg_money_diff": 1200, "avg_vision_per_min": 4, "avg_dpm": 250,
    }
    assert a["ban_targets"] == [{"character_id": "w", "name": "W", "bans_against": 1, "ban_rate": 1}]
    assert a["own_bans"] == [{"character_id": "v", "name": "V", "bans": 1, "ban_rate": 1}]
    assert a["players"][0] == {
        "player_id": "p", "name": "Synthetic P", "primary_role": "TOP", "games": 1,
        "champions": [{"character_id": "x", "name": "X", "games": 1, "wins": 1,
                       "avg_kda": 4, "avg_kp": 75, "avg_dmg_pct": 30, "avg_vision": 21}],
    }
    assert b["players"][0]["primary_role"] == "FLEX"
    assert {c["character_id"]: c for c in cache["champions"]}["x"] == {
        "character_id": "x", "name": "X", "games": 1, "wins": 1, "bans": 0, "pick_rate": 1,
        "ban_rate": 0, "presence_rate": 1, "roles": ["TOP"],
        "synergies": [{"partner": "y", "games": 1, "wins": 1}],
        "matchups": [{"opponent": "z", "games": 1, "wins": 1}],
    }
    assert cache["series_drafts"] == [{
        "series_id": "s", "event": "Synthetic Cup", "scheduled_start": "2099-01-01T00:00:00Z",
        "games": [{
            "game_number": 1, "game_id": "one", "patch": "99.1",
            "blue_team_id": "a", "red_team_id": "b", "winner_team_id": "a",
            "bans": [{"order": 1, "side": "blue", "team_id": "a", "character_name": "V"},
                     {"order": 2, "side": "red", "team_id": "b", "character_name": "W"}],
            "picks": [
                {"order": 3, "side": "blue", "team_id": "a", "character_name": "X", "player_name": "Synthetic P"},
                {"order": 4, "side": "red", "team_id": "b", "character_name": "Z", "player_name": "Synthetic R"},
                {"order": 5, "side": "blue", "team_id": "a", "character_name": "Y", "player_name": "Synthetic Q"},
            ],
        }],
    }]


def test_fast_meta_only_uses_env_and_never_opens_feeds_or_writes(dataset, monkeypatch, capsys):
    monkeypatch.setenv("STL_DATA_DIR", str(dataset))
    out = dataset / "no-output.json"
    build_cache.main(["--fast-meta-only", "--max-series", "1", "--out", str(out)])
    assert json.loads(capsys.readouterr().out) == {
        "series_count": 1, "valid_games": 1, "dropped_invalid_games": 1,
        "patches": ["99.1"], "events": ["Synthetic Cup"],
    }
    assert not out.exists()


def test_invalid_cache_serialization_preserves_previous_cache(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    destination = repo / "data_cache" / "lol_analytics.json"
    destination.parent.mkdir(parents=True)
    original = '{"coverage":{"valid_games":1}}\n'
    destination.write_text(original, encoding="utf-8")
    monkeypatch.setattr(build_cache, "_REPO_ROOT", repo)
    monkeypatch.setattr(build_cache, "build_cache", lambda *_: {"unsupported": float("nan")})

    with pytest.raises(SystemExit) as error:
        build_cache.main(["--data-dir", str(tmp_path), "--out", str(destination)])

    assert error.value.code == 1
    assert destination.read_text(encoding="utf-8") == original
    assert list(destination.parent.iterdir()) == [destination]


def test_license_guard_rejects_tracked_and_staged_paths(tmp_path):
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    script = scripts / "check-no-grid-data.mjs"
    script.write_bytes((Path(__file__).resolve().parents[2] / "scripts" / script.name).read_bytes())
    subprocess.run(["git", "init", "-q"], cwd=tmp_path, check=True)
    blocked = [
        "a.zst", "b.jsonl",
        "nested/meta/c.csv" if os.name == "nt" else "nested/meta/c\n.csv",
        "series.csv", "lol/series.csv",
        "data_cache/cache.json", "stl-hackathon-2026-grid-starter/README.md",
    ]
    for name in blocked + ["safe.py"]:
        path = tmp_path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch()
    result = subprocess.run(["node", script], cwd=scripts, capture_output=True, text=True)
    assert result.returncode == 0
    subprocess.run(["git", "add", "--", *blocked, "safe.py"], cwd=tmp_path, check=True)
    result = subprocess.run(["node", script], cwd=scripts, capture_output=True, text=True)
    assert result.returncode == 1
    assert all(json.dumps(name) in result.stderr for name in blocked)
    assert "safe.py" not in result.stderr


def test_team_objectives_and_role_inference_from_real_grid_shape():
    from backend.etl.role_inference import assign_team_roles

    players = [
        {
            "id": "p1", "name": "TopPlayer", "roles": [], "character": {"name": "K'Sante"},
            "unitKills": [{"unitName": "minion", "count": 240}], "visionScore": 30.0,
            "inventory": {"items": [{"name": "Unleashed Teleport (Top Lane Quest Reward)"}]},
            "objectives": [],
        },
        {
            "id": "p2", "name": "JgPlayer", "roles": [], "character": {"name": "Sejuani"},
            "unitKills": [{"unitName": "neutralMinion", "count": 195}, {"unitName": "minion", "count": 22}],
            "visionScore": 62.0,
            "inventory": {"items": [{"name": "Jungle Quest Reward"}]},
            "objectives": [{"type": "slayRiftScuttlerTop", "completionCount": 5}, {"type": "slayVoidGrub", "completionCount": 3}],
        },
        {
            "id": "p3", "name": "MidPlayer", "roles": [], "character": {"name": "Azir"},
            "unitKills": [{"unitName": "minion", "count": 275}], "visionScore": 44.0,
            "inventory": {"items": [{"name": "Mid Lane Quest Reward"}]},
            "objectives": [],
        },
        {
            "id": "p4", "name": "BotPlayer", "roles": [], "character": {"name": "Varus"},
            "unitKills": [{"unitName": "minion", "count": 305}], "visionScore": 36.0,
            "inventory": {"items": [{"name": "Infinity Edge"}]},
            "objectives": [],
        },
        {
            "id": "p5", "name": "SupPlayer", "roles": [], "character": {"name": "Rell"},
            "unitKills": [{"unitName": "minion", "count": 28}], "visionScore": 124.0,
            "inventory": {"items": [{"name": "Celestial Opposition"}]},
            "objectives": [],
        },
    ]
    roles = assign_team_roles(players)
    assert roles == {"p1": ("TOP",), "p2": ("JGL",), "p3": ("MID",), "p4": ("BOT",), "p5": ("SUP",)}

    game = {
        "id": "one", "duration": "PT30M",
        "teams": [
            {
                "id": "a", "won": True, "players": players,
                "objectives": [
                    {"type": "slayVoidGrub", "completionCount": 3},
                    {"type": "slayDragon", "completionCount": 2},
                    {"type": "slayOceanDrake", "completionCount": 1},
                    {"type": "slayInfernalDrake", "completionCount": 1},
                    {"type": "slayElderDragon", "completionCount": 1},
                    {"type": "destroyTower", "completionCount": 8},
                ],
            },
            {"id": "b", "won": False, "players": []},
        ],
    }
    # Simulate real GRID quirk where actor.state.game.id is a player ID ("p2"), not a game UUID.
    events = [
        _envelope(1, _event("grid-started-feed")),
        _envelope(2, _event(
            "player-completed-slayDragon",
            games=[{"id": "one"}],
            actor={"id": "p2", "state": {"teamId": "a", "game": {"id": "p2"}}},
        )),
        _envelope(3, _event("series-ended-game", full=True, games=[game])),
    ]
    [parsed] = parse_feed(io.BytesIO(_compressed(events)), {1: {"one": _game_meta()}})
    blue = parsed.teams[0]
    assert (blue.voidgrubs, blue.dragons, blue.towers) == (3, 3, 8)
    assert {p.name: p.roles for p in blue.players} == {
        "TopPlayer": ("TOP",), "JgPlayer": ("JGL",), "MidPlayer": ("MID",),
        "BotPlayer": ("BOT",), "SupPlayer": ("SUP",),
    }
