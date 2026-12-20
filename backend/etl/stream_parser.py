import io
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import BinaryIO, Iterator

import zstandard

from .schema import DraftAction, Game, GameMeta, Player, Team

_ROLE_NAMES = {
    "TOP": "TOP", "TOPLANE": "TOP",
    "JGL": "JGL", "JG": "JGL", "JUNGLE": "JGL", "JUNGLER": "JGL",
    "MID": "MID", "MIDDLE": "MID", "MIDLANE": "MID",
    "BOT": "BOT", "BOTTOM": "BOT", "ADC": "BOT", "BOTLANE": "BOT",
    "SUP": "SUP", "SUPPORT": "SUP", "FLEX": "FLEX",
}
_DRAFT_EVENTS = {"team-banned-character": "ban", "team-picked-character": "pick"}
_OBJECTIVE_EVENTS = {
    "player-completed-slayVoidGrub": "voidgrubs",
    "player-completed-slayDragon": "dragons",
    "player-destroyed-tower": "towers",
}
_LEGACY_DRAGONS = {
    f"player-completed-slay{kind}"
    for kind in ("AirDrake", "CloudDrake", "ChemtechDrake", "ElderDragon",
                 "FireDrake", "HextechDrake", "InfernalDrake", "MountainDrake",
                 "OceanDrake", "EarthDrake", "WaterDrake")
}
_DURATION = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?")


def _merge_partial(base: dict, patch: dict) -> None:
    for key, field in patch.items():
        current = base.get(key)
        if isinstance(field, dict) and isinstance(current, dict):
            _merge_partial(current, field)
        elif isinstance(field, list) and isinstance(current, list) and all(
            isinstance(item, dict) and "id" in item for item in field
        ) and all(isinstance(item, dict) and "id" in item for item in current):
            by_id = {item["id"]: item for item in current}
            for item in field:
                if item["id"] in by_id:
                    _merge_partial(by_id[item["id"]], item)
                else:
                    current.append(item)
                    by_id[item["id"]] = item
        else:
            base[key] = field


def _duration(game: dict) -> float:
    value = game.get("duration")
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str) and (match := _DURATION.fullmatch(value)):
        hours, minutes, seconds = (float(part or 0) for part in match.groups())
        return hours * 3600 + minutes * 60 + seconds
    return float((game.get("clock") or {}).get("currentSeconds") or 0)


def _roles(player: dict) -> tuple[str, ...]:
    roles = player.get("roles") or []
    if isinstance(roles, str):
        roles = [roles]
    normalized = (
        _ROLE_NAMES.get(role.replace("_", "").replace(" ", "").upper())
        for role in roles if isinstance(role, str)
    )
    return tuple(dict.fromkeys(role for role in normalized if role))


def _player(player: dict, team_kills: float) -> Player:
    champion = player.get("character") or {}
    kp = player.get("killParticipation")
    if kp is None and team_kills:
        kp = 100 * ((player.get("kills") or 0) + (player.get("killAssistsGiven") or 0)) / team_kills
    return Player(
        str(player["id"]), player.get("name") or "", _roles(player),
        str(champion.get("id") or ""), champion.get("name") or "",
        float(player.get("kdaRatio") or 0), float(kp or 0),
        float(player.get("damagePercentage") or 0), float(player.get("visionScore") or 0),
    )


def _team(team: dict, game: GameMeta, duration: float, counts: Counter) -> Team:
    team_id = str(team["id"])
    vision = team.get("visionScorePerMinute")
    if vision is None and duration:
        vision = (team.get("visionScore") or 0) * 60 / duration
    return Team(
        team_id, team.get("name") or "",
        (team.get("side") or game.sides.get(team_id, "")).lower(),
        team.get("won", team_id == game.winner) is True,
        tuple(_player(player, team.get("kills") or 0) for player in team.get("players", [])),
        team.get("firstKill") is True, counts["voidgrubs"],
        counts["dragons"] or counts["legacy_dragons"], counts["towers"],
        bool(team.get("baronPowerPlays")),
        float(team.get("moneyDifference") or 0), float(vision or 0),
        float(team.get("damagePerMinute") or 0),
    )


def _draft_actions(game: dict) -> Iterator[DraftAction]:
    for index, action in enumerate(game.get("draftActions", []), 1):
        kind, drafter, character = action["type"], action["drafter"], action["draftable"]
        if kind in ("ban", "pick"):
            yield DraftAction(
                kind, action.get("sequenceNumber", index), str(drafter["id"]),
                str(character["id"]), character.get("name") or "",
            )


def _draft_key(action: DraftAction) -> tuple[str, str, str]:
    return action.kind, action.team_id, action.character_id


class _Session:
    def __init__(self, valid_games: dict[str, GameMeta]) -> None:
        self.valid_games = valid_games
        self.state: dict = {}
        self.full_drafts: dict[str, tuple[DraftAction, ...]] = {}
        self.drafts: dict[str, dict[tuple[str, str, str], DraftAction]] = defaultdict(dict)
        self.objectives: dict[str, dict[str, Counter]] = defaultdict(lambda: defaultdict(Counter))
        self.sequence = -1

    def apply(self, event: dict) -> None:
        kind = event["type"]
        update = event.get("seriesState")
        if update is not None and event.get("includesFullState") is True:
            self.state = update
            self.full_drafts = {
                game["id"]: tuple(_draft_actions(game)) for game in update.get("games", [])
                if game["id"] in self.valid_games
            }
        actor = event.get("actor") or {}
        actor_state = actor.get("state") or {}
        target = event.get("target") or {}
        if kind == "series-!started-game":
            game_id = str(target.get("id", ""))
            self.state["games"] = [g for g in self.state.get("games", []) if g["id"] != game_id]
            self.full_drafts.pop(game_id, None)
            self.drafts.pop(game_id, None)
            self.objectives.pop(game_id, None)
            return

        objective_kind = _OBJECTIVE_EVENTS.get(kind)
        if kind in _LEGACY_DRAGONS:
            objective_kind = "legacy_dragons"
        draft_kind = _DRAFT_EVENTS.get(kind)
        if objective_kind or draft_kind:
            games = (update or {}).get("games", [])
            actor_game = (actor_state.get("game") or {}).get("id")
            game_id = str(actor_game or (games[0]["id"] if len(games) == 1 else ""))
            if game_id in self.valid_games:
                if objective_kind:
                    team_id = str(actor_state.get("teamId") or "")
                    if not team_id:
                        team_id = self._player_team(game_id, str(actor.get("id", "")), games)
                    if team_id:
                        self.objectives[game_id][team_id][objective_kind] += 1
                if draft_kind and actor.get("id") and target.get("id"):
                    draft = self.drafts[game_id]
                    key = draft_kind, str(actor["id"]), str(target["id"])
                    snapshot = next(
                        (action for game in games if game["id"] == game_id
                         for action in _draft_actions(game) if _draft_key(action) == key),
                        None,
                    )
                    draft[key] = snapshot or DraftAction(
                        draft_kind, len(draft) + 1, key[1], key[2],
                        (target.get("state") or {}).get("name") or "",
                    )
        if update is not None and event.get("includesFullState") is not True:
            _merge_partial(self.state, update)

    def _player_team(self, game_id: str, player_id: str, updates: list[dict]) -> str:
        for games in (updates, self.state.get("games", [])):
            for game in games:
                if game["id"] == game_id:
                    for team in game.get("teams", []):
                        if any(player["id"] == player_id for player in team.get("players", [])):
                            return str(team["id"])
        return ""

    def games(self) -> Iterator[Game]:
        for game in self.state.get("games", []):
            game_id = str(game["id"])
            if game_id not in self.valid_games:
                continue
            meta = self.valid_games[game_id]
            duration = _duration(game)
            draft = dict(self.drafts.get(game_id, {}))
            for action in self.full_drafts.get(game_id, ()):
                draft[_draft_key(action)] = action
            yield Game(
                meta, duration,
                tuple(_team(team, meta, duration, self.objectives[game_id][str(team["id"])])
                      for team in game.get("teams", [])),
                tuple(sorted(draft.values(), key=lambda action: action.order)),
            )


def parse_feed(
    source: BinaryIO, games_by_session: dict[int, dict[str, GameMeta]],
) -> Iterator[Game]:
    session_number = 0
    session = None
    with zstandard.ZstdDecompressor().stream_reader(source, closefd=False, read_across_frames=True) as reader:
        with io.TextIOWrapper(reader, encoding="utf-8") as lines:
            for line in lines:
                envelope = json.loads(line)
                events = envelope["events"]
                if session_number == 0 or any(event["type"] == "grid-started-feed" for event in events):
                    if session is not None:
                        yield from session.games()
                    session_number += 1
                    valid_games = games_by_session.get(session_number)
                    session = _Session(valid_games) if valid_games else None
                if session is None or envelope["sequenceNumber"] <= session.sequence:
                    continue
                session.sequence = envelope["sequenceNumber"]
                for event in events:
                    session.apply(event)
    if session is not None:
        yield from session.games()


def parse_series(path: Path, games_by_session: dict[int, dict[str, GameMeta]]) -> Iterator[Game]:
    with path.open("rb") as source:
        yield from parse_feed(source, games_by_session)
