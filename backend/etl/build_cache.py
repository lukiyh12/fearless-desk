import argparse
import json
import os
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile

from .meta_loader import Metadata, load_metadata
from .schema import Game
from .stream_parser import parse_series

_MACRO_FIELDS = {
    "first_kill_rate": "first_kill",
    "voidgrubs_per_game": "voidgrubs",
    "dragons_per_game": "dragons",
    "towers_per_game": "towers",
    "baron_power_play_rate": "baron_power_play",
    "avg_money_diff": "money_diff",
    "avg_vision_per_min": "vision_per_min",
    "avg_dpm": "damage_per_min",
}
_PLAYER_FIELDS = {
    "avg_kda": "kda", "avg_kp": "kill_participation",
    "avg_dmg_pct": "damage_percentage", "avg_vision": "vision",
}
_REPO_ROOT = Path(__file__).resolve().parents[2]


def _rate(count: float, total: int) -> float:
    return count / total if total else 0.0


@dataclass
class _Record:
    games: int = 0
    wins: int = 0

    def add(self, won: bool) -> None:
        self.games += 1
        self.wins += won

    def json(self) -> dict:
        return {"games": self.games, "wins": self.wins}


@dataclass
class _PoolEntry(_Record):
    totals: Counter = field(default_factory=Counter)


@dataclass
class _PlayerStats:
    name: str
    games: int = 0
    roles: Counter = field(default_factory=Counter)
    champions: dict[str, _PoolEntry] = field(default_factory=lambda: defaultdict(_PoolEntry))


@dataclass
class _TeamStats(_Record):
    name: str = ""
    events: set[str] = field(default_factory=set)
    sides: dict[str, _Record] = field(default_factory=lambda: defaultdict(_Record))
    totals: Counter = field(default_factory=Counter)
    own_bans: Counter = field(default_factory=Counter)
    against: Counter = field(default_factory=Counter)
    players: dict[str, _PlayerStats] = field(default_factory=dict)


@dataclass
class _ChampionStats(_Record):
    bans: int = 0
    presence: int = 0
    roles: set[str] = field(default_factory=set)
    allies: dict[str, _Record] = field(default_factory=lambda: defaultdict(_Record))
    opponents: dict[str, _Record] = field(default_factory=lambda: defaultdict(_Record))


class _Analytics:
    def __init__(self, metadata: Metadata) -> None:
        self.teams: dict[str, _TeamStats] = {}
        self.champions: dict[str, _ChampionStats] = defaultdict(_ChampionStats)
        self.character_names = dict(metadata.characters)
        self.metadata = metadata

    def _character(self, identifier: str) -> dict:
        return {"character_id": identifier, "name": self.character_names.get(identifier, identifier)}

    def add_game(self, game: Game, event: str) -> dict:
        teams = {team.id: team for team in game.teams}
        sides = {**game.meta.sides, **{t.id: t.side for t in game.teams if t.side}}
        picks = {team_id: {} for team_id in sides}
        for team in game.teams:
            stats = self.teams.setdefault(
                team.id, _TeamStats(name=self.metadata.teams.get(team.id) or team.name or team.id)
            )
            stats.add(team.won)
            stats.sides[team.side].add(team.won)
            if event:
                stats.events.add(event)
            stats.totals["duration"] += game.duration
            for field_name, metric in _MACRO_FIELDS.items():
                stats.totals[field_name] += getattr(team, metric)
            for player in team.players:
                name = self.metadata.players.get(player.id) or player.name or player.id
                player_stats = stats.players.setdefault(player.id, _PlayerStats(name))
                player_stats.games += 1
                player_stats.roles.update(player.roles)
                champion_id = player.character_id
                if not champion_id:
                    continue
                if player.character_name:
                    self.character_names.setdefault(champion_id, player.character_name)
                picks[team.id][champion_id] = name
                self.champions[champion_id].roles.update(player.roles)
                entry = player_stats.champions[champion_id]
                entry.add(team.won)
                for field_name, metric in _PLAYER_FIELDS.items():
                    entry.totals[field_name] += getattr(player, metric)

        winner = next((team.id for team in game.teams if team.won), game.meta.winner)
        bans_by_team = defaultdict(set)
        bans, ordered_picks = [], []
        for action in game.draft:
            character_id = action.character_id
            if action.character_name:
                self.character_names.setdefault(character_id, action.character_name)
            item = {
                "order": action.order, "side": sides.get(action.team_id, ""),
                "team_id": action.team_id, "character_name": self._character(character_id)["name"],
            }
            if action.kind == "pick":
                item["player_name"] = picks.setdefault(action.team_id, {}).setdefault(character_id, "")
                ordered_picks.append(item)
            else:
                bans_by_team[action.team_id].add(character_id)
                bans.append(item)

        banned = set().union(*bans_by_team.values())
        present = banned.union(*(set(lineup) for lineup in picks.values()))
        for character in present:
            self.champions[character].presence += 1
        for character in banned:
            self.champions[character].bans += 1
        for team_id, lineup in picks.items():
            opponents = set().union(*(set(ids) for tid, ids in picks.items() if tid != team_id))
            won = team_id == winner
            if team_id in teams:
                team_stats = self.teams[team_id]
                team_stats.own_bans.update(bans_by_team[team_id])
                team_stats.against.update(
                    set().union(*(ids for tid, ids in bans_by_team.items() if tid != team_id))
                )
            for character in lineup:
                stats = self.champions[character]
                stats.add(won)
                for ally in lineup.keys() - {character}:
                    stats.allies[ally].add(won)
                for opponent in opponents:
                    stats.opponents[opponent].add(won)

        return {
            "game_number": game.meta.number, "game_id": game.meta.id, "patch": game.meta.patch,
            "blue_team_id": next((tid for tid, side in sides.items() if side == "blue"), ""),
            "red_team_id": next((tid for tid, side in sides.items() if side == "red"), ""),
            "winner_team_id": winner, "bans": bans, "picks": ordered_picks,
        }

    def _player_json(self, identifier: str, player: _PlayerStats) -> dict:
        primary = "FLEX"
        if player.roles:
            common = player.roles.most_common(2)
            if len(common) == 1 or common[0][1] > common[1][1]:
                primary = common[0][0]
        return {
            "player_id": identifier, "name": player.name, "primary_role": primary,
            "games": player.games,
            "champions": [
                {**self._character(cid), **entry.json(),
                 **{key: _rate(entry.totals[key], entry.games) for key in _PLAYER_FIELDS}}
                for cid, entry in sorted(player.champions.items())
            ],
        }

    def _bans_json(self, bans: Counter, label: str, games: int) -> list[dict]:
        return [
            {**self._character(cid), label: count, "ban_rate": _rate(count, games)}
            for cid, count in sorted(bans.items(), key=lambda item: (-item[1], item[0]))
        ]

    def team_rows(self) -> list[dict]:
        return [
            {
                "team_id": tid, "name": stats.name, "events": sorted(stats.events),
                **stats.json(),
                "blue_games": stats.sides["blue"].games, "blue_wins": stats.sides["blue"].wins,
                "red_games": stats.sides["red"].games, "red_wins": stats.sides["red"].wins,
                "avg_duration_sec": _rate(stats.totals["duration"], stats.games),
                "macro": {key: _rate(stats.totals[key], stats.games) for key in _MACRO_FIELDS},
                "ban_targets": self._bans_json(stats.against, "bans_against", stats.games),
                "own_bans": self._bans_json(stats.own_bans, "bans", stats.games),
                "players": [self._player_json(pid, stats.players[pid]) for pid in sorted(stats.players)],
            }
            for tid, stats in sorted(self.teams.items())
        ]

    def champion_rows(self, valid_games: int) -> list[dict]:
        return [
            {
                **self._character(cid), **stats.json(), "bans": stats.bans,
                "pick_rate": _rate(stats.games, valid_games),
                "ban_rate": _rate(stats.bans, valid_games),
                "presence_rate": _rate(stats.presence, valid_games), "roles": sorted(stats.roles),
                "synergies": [{"partner": tid, **record.json()} for tid, record in sorted(stats.allies.items())],
                "matchups": [{"opponent": tid, **record.json()} for tid, record in sorted(stats.opponents.items())],
            }
            for cid, stats in sorted(self.champions.items())
        ]


def _parse_series_task(args: tuple[str, dict]) -> list[Game]:
    feed_path, sessions = args
    return list(parse_series(Path(feed_path), sessions))


def build_cache(
    data_dir: Path,
    max_series: int | None = None,
    fast_meta_only: bool = False,
    workers: int = 1,
) -> dict:
    metadata = load_metadata(data_dir, max_series)
    analytics = _Analytics(metadata)
    valid_games = 0
    patches = set()
    drafts = []
    if fast_meta_only:
        for series in metadata.series:
            sessions = metadata.games.get(series.id, {})
            for session in sessions.values():
                valid_games += len(session)
                patches.update(game.patch for game in session.values() if game.patch)
    else:
        work = [
            (series, str(data_dir / series.file), metadata.games[series.id])
            for series in metadata.series
            if metadata.games.get(series.id)
        ]
        if workers > 1 and len(work) > 1:
            with ProcessPoolExecutor(max_workers=workers) as pool:
                parsed_list = list(pool.map(_parse_series_task, [(p, s) for _, p, s in work]))
        else:
            parsed_list = [list(parse_series(Path(p), s)) for _, p, s in work]
        for (series, _, _), parsed_games in zip(work, parsed_list):
            games = []
            for game in parsed_games:
                valid_games += 1
                if game.meta.patch:
                    patches.add(game.meta.patch)
                games.append(analytics.add_game(game, series.event))
            if games:
                drafts.append({
                    "series_id": series.id, "event": series.event, "scheduled_start": series.scheduled_start,
                    "games": sorted(games, key=lambda game: game["game_number"]),
                })

    return {
        "schema_version": "1.0",
        "data_source": "grid_local",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "coverage": {
            "series_count": len(metadata.series), "valid_games": valid_games,
            "dropped_invalid_games": sum(metadata.invalid_games.values()), "patches": sorted(patches),
            "events": sorted({series.event for series in metadata.series if series.event}),
        },
        "teams": analytics.team_rows(),
        "champions": analytics.champion_rows(valid_games),
        "series_drafts": drafts,
    }


def _write_cache(path: Path, cache: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False)
    try:
        with temporary as destination:
            json.dump(cache, destination, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            destination.write("\n")
        os.replace(temporary.name, path)
    finally:
        Path(temporary.name).unlink(missing_ok=True)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Build the local GRID LoL analytics cache.")
    parser.add_argument("--data-dir", type=Path,
                        default=Path(os.environ.get("STL_DATA_DIR") or "../stl-hackathon-2026-grid-starter"))
    parser.add_argument("--out", type=Path, default=Path("data_cache/lol_analytics.json"))
    parser.add_argument("--max-series", type=int)
    parser.add_argument("--workers", type=int, default=1, help="Parallel worker processes for feed parsing.")
    parser.add_argument("--fast-meta-only", action="store_true",
                        help="Report CSV coverage without opening feeds or writing an analytics cache.")
    args = parser.parse_args(argv)
    if args.max_series is not None and args.max_series < 0:
        parser.error("--max-series must be non-negative")
    if args.workers < 1:
        parser.error("--workers must be at least 1")
    if args.data_dir.resolve().is_relative_to(_REPO_ROOT):
        parser.error("--data-dir must be outside the repository")
    if not args.fast_meta_only and not args.out.resolve().is_relative_to(_REPO_ROOT / "data_cache"):
        parser.error("--out must be inside the repository's gitignored data_cache directory")
    try:
        cache = build_cache(args.data_dir, args.max_series, args.fast_meta_only, args.workers)
        if args.fast_meta_only:
            print(json.dumps(cache["coverage"]))
        else:
            _write_cache(args.out, cache)
            print(f"Wrote {args.out} ({cache['coverage']['valid_games']} valid games)")
    except (OSError, ValueError) as exc:
        parser.exit(1, f"{parser.prog}: {exc}\n")


if __name__ == "__main__":
    main()
