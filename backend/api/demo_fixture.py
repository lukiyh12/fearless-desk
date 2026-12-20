"""Synthetic demo fixture. All games, players, and statistics are fictional; no GRID data."""

from collections import Counter, defaultdict
from itertools import combinations

from backend.engine.fearless import BAN_ORDER, PICK_ORDER, ROLES

EVENT = "Synthetic Coaching Showcase"
DATE = "2026-01-01T00:00:00Z"
PATCH = "26.1"
TEAMS = (("c9", "Cloud9 Kia"), ("harbor", "Harbor Nine"), ("aurora", "Aurora Circuit"))
POOLS = (
    ("Aatrox", "Gnar", "Jax", "Renekton", "K'Sante", "Ornn", "Gwen", "Camille", "Rumble", "Sion", "Gragas", "Kennen"),
    ("Sejuani", "Vi", "Viego", "Maokai", "Wukong", "Xin Zhao", "Lee Sin", "Poppy", "Skarner", "Jarvan IV", "Nocturne", "Lillia"),
    ("Ahri", "Orianna", "Azir", "Syndra", "Taliyah", "Sylas", "Hwei", "Corki", "Viktor", "LeBlanc", "Akali", "Vex"),
    ("Jinx", "Kai'Sa", "Ezreal", "Varus", "Ashe", "Aphelios", "Xayah", "Kalista", "Lucian", "Sivir", "Miss Fortune", "Jhin"),
    ("Rakan", "Nautilus", "Leona", "Rell", "Braum", "Alistar", "Thresh", "Karma", "Lulu", "Renata Glasc", "Bard", "Milio"),
)


def _id(name):
    return "".join(letter for letter in name.lower() if letter.isalnum())


def _team(index, team_id, name):
    return {
        "team_id": team_id, "name": name, "events": [EVENT], "games": 0, "wins": 0,
        "blue_games": 0, "blue_wins": 0, "red_games": 0, "red_wins": 0,
        "avg_duration_sec": 0, "macro": {}, "ban_targets": [], "own_bans": [],
        "players": [
            {
                "player_id": f"{team_id}-{role.lower()}", "name": f"Demo {index + 1}-{role}",
                "primary_role": role, "games": 0, "champions": [],
            }
            for role in ROLES
        ],
    }


def _actions(order, by_side, teams, players=False):
    used = Counter()
    result = []
    for number, side in enumerate(order, start=1):
        index = used[side]
        team = teams[side]
        action = {
            "order": number, "side": side, "team_id": team["team_id"],
            "character_name": by_side[side][index],
        }
        if players:
            action["player_name"] = team["players"][index]["name"]
        used[side] += 1
        result.append(action)
    return result


def build_demo_fixture():
    teams = [_team(index, *record) for index, record in enumerate(TEAMS)]
    roles = {name: role for role, pool in zip(ROLES, POOLS) for name in pool}
    pick_counts, pick_wins, ban_counts = Counter(), Counter(), Counter()
    player_games, player_wins, own, against, macros = (defaultdict(Counter) for _ in range(5))
    synergies, matchup = defaultdict(Counter), defaultdict(Counter)
    series = []
    for repeat in range(2):
        for home, away in combinations(range(len(teams)), 2):
            series_number = len(series) + 1
            series_games = []
            locked = set()
            for index in range(3):
                blue, red = (home, away) if (index + repeat) % 2 == 0 else (away, home)
                sides = {"blue": teams[blue], "red": teams[red]}
                win_side = "blue" if (series_number + index) % 3 else "red"
                picks = {"blue": [], "red": []}
                picked = set()
                for side, team_index in (("blue", blue), ("red", red)):
                    for role_index, pool in enumerate(POOLS):
                        name = next(
                            name for name in _pick_order(pool, team_index, index + role_index)
                            if name not in locked and name not in picked
                        )
                        picks[side].append(name)
                        picked.add(name)
                candidate_bans = [name for name in roles if name not in picked and name not in locked]
                offset = (series_number * 3 + index * 7) % len(candidate_bans)
                banned = (candidate_bans[offset:] + candidate_bans[:offset])[:10]
                bans = {"blue": banned[::2], "red": banned[1::2]}
                for side, team in sides.items():
                    other = "red" if side == "blue" else "blue"
                    won = side == win_side
                    tid = team["team_id"]
                    team["games"] += 1
                    team["wins"] += won
                    team[f"{side}_games"] += 1
                    team[f"{side}_wins"] += won
                    team["avg_duration_sec"] += 1480 + 190 * index + 40 * series_number
                    macro = macros[tid]
                    macro["first_kill_rate"] += (side == "blue") == ((index + series_number) % 2 == 0)
                    macro["voidgrubs_per_game"] += 3 + (1 if won else -1)
                    macro["dragons_per_game"] += 3 if won else 1
                    macro["towers_per_game"] += 8 if won else 3
                    macro["baron_power_play_rate"] += won
                    macro["avg_money_diff"] += 3400 if won else -3400
                    macro["avg_vision_per_min"] += 5.7 + 0.4 * index + 0.3 * won
                    macro["avg_dpm"] += 2170 + 130 * index + 420 * won
                    own[tid].update(bans[side])
                    against[tid].update(bans[other])
                    ban_counts.update(bans[side])
                    for player, name in zip(team["players"], picks[side]):
                        pid = player["player_id"]
                        pick_counts[name] += 1
                        pick_wins[name] += won
                        player["games"] += 1
                        player_games[pid][name] += 1
                        player_wins[pid][name] += won
                        for partner in picks[side]:
                            if partner != name:
                                synergies[name][partner, "games"] += 1
                                synergies[name][partner, "wins"] += won
                        for opponent in picks[other]:
                            matchup[name][opponent, "games"] += 1
                            matchup[name][opponent, "wins"] += won
                series_games.append({
                    "game_number": index + 1, "game_id": f"demo-{series_number}-{index + 1}", "patch": PATCH,
                    "blue_team_id": sides["blue"]["team_id"], "red_team_id": sides["red"]["team_id"],
                    "winner_team_id": sides[win_side]["team_id"],
                    "bans": _actions(BAN_ORDER, bans, sides), "picks": _actions(PICK_ORDER, picks, sides, players=True),
                })
                locked.update(picked)
            series.append({
                "series_id": f"demo-{series_number}", "event": EVENT,
                "scheduled_start": DATE, "games": series_games,
            })
    valid_games = sum(len(record["games"]) for record in series)
    for team in teams:
        tid, games = team["team_id"], team["games"]
        team["avg_duration_sec"] //= games
        team["macro"] = {key: round(value / games, 4) for key, value in macros[tid].items()}
        team["ban_targets"] = _ban_summary(against[tid], "bans_against", games)
        team["own_bans"] = _ban_summary(own[tid], "bans", games)
        for role_index, player in enumerate(team["players"]):
            pid = player["player_id"]
            player["champions"] = [
                {
                    "character_id": _id(name), "name": name, "games": count, "wins": player_wins[pid][name],
                    "avg_kda": round(1.8 + 2 * player_wins[pid][name] / count, 2),
                    "avg_kp": (0.55, 0.71, 0.62, 0.66, 0.74)[role_index],
                    "avg_dmg_pct": (0.20, 0.16, 0.26, 0.31, 0.07)[role_index],
                    "avg_vision": (26.0, 44.0, 31.0, 29.0, 71.0)[role_index],
                }
                for name, count in player_games[pid].items()
            ]
    champions = [
        {
            "character_id": _id(name), "name": name, "games": pick_counts[name],
            "wins": pick_wins[name], "bans": ban_counts[name], "pick_rate": pick_counts[name] / valid_games,
            "ban_rate": ban_counts[name] / valid_games,
            "presence_rate": (pick_counts[name] + ban_counts[name]) / valid_games, "roles": [role],
            "synergies": _pair_summary(synergies[name], "partner"),
            "matchups": _pair_summary(matchup[name], "opponent"),
        }
        for name, role in roles.items()
    ]
    return {
        "schema_version": "1.0", "data_source": "synthetic_demo", "generated_at": DATE,
        "coverage": {
            "series_count": len(series), "valid_games": valid_games, "dropped_invalid_games": 0,
            "patches": [PATCH], "events": [EVENT],
        },
        "teams": teams, "champions": champions, "series_drafts": series,
    }


def _pick_order(pool, team_index, offset):
    start = team_index * 3
    comfort = pool[start:start + 3]
    offset %= len(comfort)
    return comfort[offset:] + comfort[:offset] + pool[len(TEAMS) * 3:]


def _ban_summary(counts, field, games):
    return [
        {"character_id": _id(name), "name": name, field: count, "ban_rate": count / games}
        for name, count in counts.most_common()
    ]


def _pair_summary(counts, field):
    return [
        {field: _id(name), "games": count, "wins": counts[name, "wins"]}
        for (name, stat), count in counts.items() if stat == "games"
    ]
