import csv
from collections import Counter, defaultdict
from dataclasses import dataclass
from itertools import islice
from pathlib import Path
from typing import Iterator

from .schema import GameMeta, Series


@dataclass
class Metadata:
    series: list[Series]
    games: dict[str, dict[int, dict[str, GameMeta]]]
    invalid_games: Counter[str]
    teams: dict[str, str]
    players: dict[str, str]
    characters: dict[str, str]


def csv_rows(path: Path) -> Iterator[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as source:
        yield from csv.DictReader(source)


def lol_rows(path: Path) -> Iterator[dict[str, str]]:
    yield from (row for row in csv_rows(path) if row["title"] == "lol")


def load_metadata(data_dir: Path, max_series: int | None = None) -> Metadata:
    meta = data_dir / "meta"
    lol = data_dir / "lol"
    with_index = csv_rows(lol / "series.csv")
    try:
        series = [
            Series(row["series_id"], row["event"], row["scheduled_start"], row["file"])
            for row in islice(with_index, max_series)
        ]
    finally:
        with_index.close()
    selected = {record.id for record in series}

    games = defaultdict(lambda: defaultdict(dict))
    invalid = Counter()
    for row in lol_rows(meta / "games.csv"):
        series_id = row["series_id"]
        if series_id not in selected:
            continue
        if row["session_valid"] != "True":
            invalid[series_id] += 1
            continue
        game_id = row["game_id"]
        games[series_id][int(row["session"])][game_id] = GameMeta(
            game_id,
            int(row["game_number"]),
            row["patch"],
            row["winner_team_id"],
            {row[f"team{i}_id"]: row[f"team{i}_side"].lower() for i in (1, 2)},
        )

    def names(table: str, key: str) -> dict[str, str]:
        return {row[key]: row["name"] for row in lol_rows(meta / f"{table}.csv")}

    return Metadata(
        series,
        games,
        invalid,
        names("teams", "team_id"),
        names("players", "player_id"),
        names("characters", "character_id"),
    )
