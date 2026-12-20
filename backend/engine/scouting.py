"""Coach-facing scouting metrics derived from the analytics cache."""

DURATION_BUCKETS = (
    ("under_25_min", 25 * 60),
    ("25_to_35_min", 35 * 60),
    ("35_min_or_more", float("inf")),
)
OBJECTIVES = {
    "first_kill_rate": "First kill",
    "voidgrubs_per_game": "Voidgrubs",
    "dragons_per_game": "Dragons",
    "towers_per_game": "Towers",
    "baron_power_play_rate": "Baron power plays",
}


def _duration_bucket(seconds):
    return next(name for name, upper in DURATION_BUCKETS if seconds < upper)


def _record(wins, games):
    return {"wins": wins, "games": games, "win_rate": wins / games if games else None}


def _insight(title, summary, evidence, sample_size, action_type):
    return {
        "title": title,
        "summary": summary,
        "evidence": f"{evidence} (n={sample_size})",
        "sample_size": sample_size,
        "confidence": "low" if sample_size < 3 else "medium" if sample_size < 10 else "high",
        "action_type": action_type,
    }


def _insights(team, sides, objectives, duration, bans, players):
    result = []
    blue_rate, red_rate = (sides[side]["win_rate"] for side in ("blue", "red"))
    comparable = blue_rate is not None and red_rate is not None
    for side, record in sides.items():
        games, wins, rate = record["games"], record["wins"], record["win_rate"]
        other_side = "red" if side == "blue" else "blue"
        other_rate = sides[other_side]["win_rate"]
        if not games:
            summary = f"Keep the {side}-side plan flexible until there are games to review."
        elif not comparable or rate == other_rate:
            summary = f"Review the {side}-side openings before committing your side-select plan."
        elif rate > other_rate:
            summary = f"Replay the stronger {side}-side openings and prepare a denial plan for them."
        else:
            summary = f"Rehearse pressure on {side} side, where this team has won less often."
        evidence = (
            f"{wins}W–{games - wins}L, {rate:.0%} wins on {side} side"
            if games
            else f"No {side}-side games"
        )
        result.append(_insight(f"{side.title()} side prep", summary, evidence, games, "side_select"))

    if objectives:
        evidence = "; ".join(
            f"{OBJECTIVES[key]}: {value:.0%}" if key.endswith("_rate")
            else f"{OBJECTIVES[key]}: {value:.2f}/game"
            for key, value in objectives.items()
        )
        result.append(_insight(
            "Plan the objective setup",
            "Review their first-kill setups and river trades. Per-game totals do not show first-objective timing."
            if "first_kill_rate" in objectives else
            "Review river setups before committing to an objective trade; totals do not show timing.",
            evidence, team["games"], "objective_setup",
        ))

    if bans and bans[0]["bans_against"]:
        magnet = bans[0]
        result.append(_insight(
            f"Prepare the {magnet['name']} branch",
            "Rehearse the draft both with and without the most targeted champion.",
            f"{magnet['bans_against']} bans against the team ({magnet['ban_rate']:.0%})",
            team["games"], "ban_priority",
        ))

    comfort = max(
        ((player, champion) for player in players for champion in player["champions"]),
        key=lambda pair: pair[1]["games"], default=None,
    )
    if comfort and comfort[1]["games"]:
        player, champion = comfort
        games, wins = champion["games"], champion["wins"]
        result.append(_insight(
            f"Plan around {champion['name']}",
            f"Prepare a denial or response for {player['name']}'s most-played champion.",
            f"{wins}W–{games - wins}L, {champion['win_rate']:.0%} wins",
            games, "champion_pool",
        ))

    average = duration["avg_duration_sec"]
    result.append(_insight(
        "Prepare the closing window",
        "Use the average game length to pick replay checkpoints, not to predict a game's end."
        if average is not None else "Do not set a closing window until duration data is available.",
        f"Average duration {average / 60:.1f} min" if average is not None else "No duration data",
        team["games"] if average is not None else 0, "game_tempo",
    ))
    return result


def build_scouting(team):
    sides = {
        side: _record(team[f"{side}_wins"], team[f"{side}_games"])
        for side in ("blue", "red")
    }
    objectives = {
        key: team["macro"][key] for key in OBJECTIVES
        if team["games"] and team["macro"].get(key) is not None
    }
    average = team["avg_duration_sec"] if team["games"] and team["avg_duration_sec"] else None
    duration = {
        "avg_duration_sec": average,
        "average_bucket": _duration_bucket(average) if average is not None else None,
        "buckets": [
            {"bucket": name, "games": None} for name, _ in DURATION_BUCKETS
        ],
        "note": "The cache records only an average, not counts by duration bucket.",
    }
    bans = sorted(
        team["ban_targets"],
        key=lambda ban: (-ban["bans_against"], ban["name"].casefold()),
    )
    players = [
        {
            **player,
            "champions": sorted(
                ({**champ, **_record(champ["wins"], champ["games"])} for champ in player["champions"]),
                key=lambda champ: (-champ["games"], champ["name"].casefold()),
            ),
        }
        for player in team["players"]
    ]
    return {
        **team,
        "win_rate": _record(team["wins"], team["games"])["win_rate"],
        "side_splits": sides,
        "early_objectives": objectives,
        "duration_profile": duration,
        "players": players,
        "ban_targets": bans,
        "how_to_win": _insights(team, sides, objectives, duration, bans, players),
    }
