import pytest

from backend.api.demo_fixture import build_demo_fixture
from backend.engine.fearless import DraftError, evaluate_draft
from backend.engine.scouting import build_scouting


@pytest.fixture
def cache():
    return build_demo_fixture()


def evaluate(cache, **state):
    draft = {
        "format": "bo5", "game_number": 1, "prior_games_picks": [],
        "blue_picks": [], "red_picks": [], "blue_bans": [], "red_bans": [],
        **state,
    }
    return evaluate_draft(draft, *cache["teams"][:2], cache["champions"], cache["coverage"]["valid_games"])


def test_synthetic_series_drafts_respect_fearless_locks(cache):
    assert cache["series_drafts"]
    for series in cache["series_drafts"]:
        locked = set()
        for game in series["games"]:
            bans = {action["character_name"] for action in game["bans"]}
            picks = {action["character_name"] for action in game["picks"]}
            assert len(bans) == len(picks) == 10
            assert not bans & picks
            assert not locked & (picks | bans), (series["series_id"], game["game_number"])
            locked.update(picks)


def test_scouting_side_splits_and_rankings(cache):
    team = cache["teams"][0]
    dossier = build_scouting(team)
    assert dossier["side_splits"]["blue"] == {
        "games": team["blue_games"], "wins": team["blue_wins"],
        "win_rate": team["blue_wins"] / team["blue_games"],
    }
    assert dossier["side_splits"]["red"]["win_rate"] == team["red_wins"] / team["red_games"]
    assert dossier["early_objectives"]["voidgrubs_per_game"] == team["macro"]["voidgrubs_per_game"]
    assert dossier["duration_profile"]["average_bucket"] == "25_to_35_min"
    assert all(bucket["games"] is None for bucket in dossier["duration_profile"]["buckets"])
    assert dossier["players"][0]["champions"][0]["win_rate"] is not None
    counts = [ban["bans_against"] for ban in dossier["ban_targets"]]
    assert counts == sorted(counts, reverse=True)
    assert 3 <= len(dossier["how_to_win"]) <= 6
    assert all(f"n={entry['sample_size']}" in entry["evidence"] for entry in dossier["how_to_win"])


def test_scouting_low_and_missing_samples(cache):
    team = {
        **cache["teams"][0], "games": 2, "wins": 1, "blue_games": 2, "blue_wins": 1,
        "red_games": 0, "red_wins": 0, "avg_duration_sec": 0,
        "macro": {"first_kill_rate": 0.0, "dragons_per_game": None},
        "ban_targets": [], "players": [],
    }
    dossier = build_scouting(team)
    assert dossier["early_objectives"] == {"first_kill_rate": 0.0}
    assert dossier["side_splits"]["red"]["win_rate"] is None
    assert dossier["duration_profile"]["average_bucket"] is None
    assert 3 <= len(dossier["how_to_win"]) <= 6
    assert {insight["sample_size"] for insight in dossier["how_to_win"]} == {0, 2}
    assert all(insight["confidence"] == "low" for insight in dossier["how_to_win"])


@pytest.mark.parametrize("action", ["blue_picks", "red_picks", "blue_bans", "red_bans"])
def test_locks_apply_to_both_sides(cache, action):
    with pytest.raises(DraftError, match="Aatrox is Fearless locked"):
        evaluate(cache, format="bo3", game_number=2, prior_games_picks=[["Aatrox"]], **{action: [" aATrox "]})


def test_game_three_and_five_depletion(cache):
    game3 = evaluate(cache, game_number=3, prior_games_picks=[["Aatrox", "Renekton"], ["aatrox"]])
    assert game3["locked_champions"] == ["Aatrox", "Renekton"]
    top_by_side = {alert["side"]: alert for alert in game3["depletion_alerts"] if alert["role"] == "TOP"}
    assert top_by_side["blue"]["severity"] == top_by_side["red"]["severity"] == "warning"
    assert top_by_side["blue"]["remaining_champions"] == ["Gnar", "Jax"]
    assert top_by_side["red"]["remaining"] == 2

    game5 = evaluate(cache, game_number=5, prior_games_picks=[["Aatrox"], ["Gnar"], ["Jax"], ["Renekton"]])
    top = next(alert for alert in game5["depletion_alerts"] if alert["side"] == "blue" and alert["role"] == "TOP")
    assert top["severity"] == "critical"
    assert top["remaining"] == 0


def test_single_game_picks_do_not_count_as_comfort(cache):
    pool = cache["teams"][0]["players"][0]["champions"]
    pool[0]["games"], pool[0]["wins"] = 1, 1
    result = evaluate(cache)
    top = result["depletion_alerts"][0]
    assert top["remaining"] == 2
    assert pool[0]["name"] not in top["remaining_champions"]


def test_recommendations_are_legal_ranked_and_have_pair_evidence(cache):
    result = evaluate(cache, game_number=2, prior_games_picks=[["Vi"]],
                      blue_picks=["Jax"], red_picks=["Ornn"], blue_bans=["Poppy"])
    for action in ("recommended_bans", "recommended_picks"):
        recommendations = result[action]
        assert len(recommendations) == 5
        assert not {"Vi", "Jax", "Ornn", "Poppy"}.intersection(r["champion"] for r in recommendations)
        assert [r["score"] for r in recommendations] == sorted((r["score"] for r in recommendations), reverse=True)
        for row in recommendations:
            assert row["reason"].startswith("Red")
            assert all(name in row["reason"] for name in ("mastery", "meta", "synergy", "counter", "squeeze"))
            assert f"(n={row['sample_size']})" in row["evidence"]
        assert any("Synergy: no observed pairs" not in row["evidence"] for row in recommendations)


def test_win_rate_factors_reconcile(cache):
    result = evaluate(cache, game_number=3, prior_games_picks=[["Gnar"], ["Jax"]],
                      blue_picks=["Aatrox", "Vi", "Azir"], red_picks=["Renekton"])
    probability = result["win_probability"]
    factors = probability["factors"]
    assert len(factors) == 5
    assert all("n=" in factor["detail"] for factor in factors)
    assert abs(factors[3]["impact_pct"]) > 0
    assert any(factor["impact_pct"] for factor in factors[1:])
    assert probability["blue_pct"] + probability["red_pct"] == pytest.approx(100)
    assert sum(factor["impact_pct"] for factor in factors) == pytest.approx(probability["blue_pct"] - 50)
    assert probability["delta_from_base"] == pytest.approx(probability["blue_pct"] - 50 - factors[0]["impact_pct"])


@pytest.mark.parametrize(("series_format", "last_game"), [("bo3", 3), ("bo5", 5)])
def test_only_earlier_picks_lock_across_series(cache, series_format, last_game):
    earlier_picks = ["Aatrox", "Gnar", "Jax", "Renekton"][:last_game - 1]
    for game_number in range(1, last_game + 1):
        expected_locks = earlier_picks[:game_number - 1]
        state = {
            "format": series_format,
            "game_number": game_number,
            "prior_games_picks": [[champion] for champion in expected_locks],
        }
        result = evaluate(cache, **state, blue_bans=["Vi"])
        assert result["locked_champions"] == expected_locks
        for action in ("recommended_bans", "recommended_picks"):
            assert not {*expected_locks, "Vi"}.intersection(row["champion"] for row in result[action])
        if expected_locks:
            with pytest.raises(DraftError, match=f"{expected_locks[-1]} is Fearless locked"):
                evaluate(cache, **state, red_picks=[expected_locks[-1]])


@pytest.mark.parametrize(("action", "turns"), [
    ("bans", "BRBRBRRBRB"),
    ("picks", "BRRBBRRBBR"),
])
def test_next_side_through_every_draft_turn(cache, action, turns):
    slots = {f"{side}_{action}": [] for side in ("blue", "red")}
    names = [champion["name"] for champion in cache["champions"][:10]]
    for turn, champion in zip(turns, names, strict=True):
        side = "blue" if turn == "B" else "red"
        recommendations = evaluate(cache, **slots)[f"recommended_{action}"]
        assert recommendations
        assert all(row["reason"].startswith(f"{side.title()} ") for row in recommendations)
        slots[f"{side}_{action}"].append(champion)

    assert evaluate(cache, **slots)[f"recommended_{action}"] == []


@pytest.mark.parametrize("state", [
    {"blue_bans": ["Aatrox", " aatrox "]},
    {"red_picks": ["Aatrox", " aatrox "]},
    {"blue_picks": ["Aatrox"], "red_picks": [" aatrox "]},
    {"blue_bans": ["Aatrox"], "red_bans": [" aatrox "]},
    {"blue_bans": ["Aatrox"], "red_picks": [" aatrox "]},
])
def test_duplicate_champion_is_rejected_across_slots(cache, state):
    with pytest.raises(DraftError, match="^Duplicate champion in current draft: Aatrox$"):
        evaluate(cache, **state)


def test_scouting_no_team_history(cache):
    team = {
        **cache["teams"][0],
        **dict.fromkeys(("games", "wins", "blue_games", "blue_wins", "red_games", "red_wins"), 0),
        "ban_targets": [],
        "players": [],
    }
    dossier = build_scouting(team)
    assert dossier["win_rate"] is None
    for side in ("blue", "red"):
        assert dossier["side_splits"][side] == {"games": 0, "wins": 0, "win_rate": None}
    assert dossier["early_objectives"] == {}
    assert dossier["duration_profile"]["avg_duration_sec"] is None
    assert [entry["action_type"] for entry in dossier["how_to_win"]] == ["side_select", "side_select", "game_tempo"]
    assert all(entry["sample_size"] == 0 and entry["confidence"] == "low" for entry in dossier["how_to_win"])


def test_scouting_empty_champion_pool_keeps_player(cache):
    team = cache["teams"][0]
    player = {**team["players"][0], "champions": []}
    dossier = build_scouting({**team, "players": [player]})
    assert dossier["players"] == [player]
    assert not any(entry["action_type"] == "champion_pool" for entry in dossier["how_to_win"])


def test_scouting_breaks_equal_counts_by_champion_name(cache):
    team = cache["teams"][0]
    bans = [{"name": name, "bans_against": 4, "ban_rate": 0.25} for name in ("Zed", "aatrox")]
    champions = [{"name": name, "games": 4, "wins": wins} for name, wins in (("Zed", 4), ("aatrox", 1))]
    dossier = build_scouting({
        **team,
        "ban_targets": bans,
        "players": [{**team["players"][0], "champions": champions}],
    })
    assert [ban["name"] for ban in dossier["ban_targets"]] == ["aatrox", "Zed"]
    assert [champion["name"] for champion in dossier["players"][0]["champions"]] == ["aatrox", "Zed"]
    assert {
        entry["action_type"]: entry["title"]
        for entry in dossier["how_to_win"]
        if entry["action_type"] in {"ban_priority", "champion_pool"}
    } == {"ban_priority": "Prepare the aatrox branch", "champion_pool": "Plan around aatrox"}
