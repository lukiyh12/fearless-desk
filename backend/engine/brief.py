"""Render a coach's current matchup and Fearless series state as Markdown."""

from backend.engine.scouting import build_scouting


def _text(value):
    return " ".join(str(value).split()).replace("|", r"\|")


def _record(scouting, side):
    stats = scouting["side_splits"][side]
    return (
        f"{stats['wins']}W–{stats['games'] - stats['wins']}L ({stats['win_rate']:.0%}, n={stats['games']})"
        if stats["games"] else "No games (n=0)"
    )


def build_brief(draft, blue_team, red_team, evaluation, data_source):
    blue, red = build_scouting(blue_team), build_scouting(red_team)
    lines = [
        "# Stage Coach Brief",
        "",
        f"**{'Synthetic demo — fictional data' if data_source == 'synthetic_demo' else 'Local GRID analytics'}**",
        "",
        f"## Matchup: {_text(blue['name'])} vs. {_text(red['name'])}",
        "",
        f"**{draft['format'].upper()} · Game {draft['game_number']}**",
        "",
        "| Team | Blue-side record | Red-side record |",
        "| --- | --- | --- |",
    ]
    lines.extend(
        f"| {_text(team['name'])} | {_record(team, 'blue')} | {_record(team, 'red')} |"
        for team in (blue, red)
    )
    lines.extend(["", "## Macro tendencies"])
    for team in (blue, red):
        lines.extend(["", f"### {_text(team['name'])}"])
        lines.extend(
            f"- **{_text(insight['title'])}:** {_text(insight['summary'])} "
            f"{_text(insight['evidence'])}. Confidence: {insight['confidence']}."
            for insight in team["how_to_win"]
        )
    lines.extend(["", "## Ban priority", ""])
    if evaluation["recommended_bans"]:
        lines.extend(
            f"{index}. **{_text(ban['champion'])}** ({ban['score']:.2f}) — "
            f"{_text(ban['reason'])}. {_text(ban['evidence'])}."
            for index, ban in enumerate(evaluation["recommended_bans"], start=1)
        )
    else:
        lines.append("- No legal recommendations for the current ban slots.")
    lines.extend(["", "## Fearless locks by game", ""])
    prior = draft["prior_games_picks"]
    canonical = {name.casefold(): name for name in evaluation["locked_champions"]}
    accumulated = {}
    for number in range(1, 4 if draft["format"] == "bo3" else 6):
        if number > draft["game_number"]:
            locks = "Pending results of earlier games."
        else:
            if number > 1:
                for pick in prior[number - 2]:
                    key = pick.strip().casefold()
                    accumulated[key] = canonical[key]
            locks = ", ".join(_text(name) for name in accumulated.values()) or "None recorded."
        lines.append(f"- **Game {number}:** {locks}")
    lines.extend(["", "## Champion pool depletion risks", ""])
    risks = [alert for alert in evaluation["depletion_alerts"] if alert["severity"] != "ok"]
    lines.extend(
        f"- **{_text(alert['team_name'])} · {alert['role']} — {alert['severity'].upper()}:** "
        f"{alert['remaining']}/{alert['total']} observed comfort picks available"
        + (f" ({', '.join(_text(name) for name in alert['remaining_champions'])})."
           if alert["remaining_champions"] else ".")
        for alert in risks
    )
    if not risks:
        lines.append("- No role has two or fewer observed comfort picks available.")
    return "\n".join(lines) + "\n"
