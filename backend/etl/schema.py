from dataclasses import dataclass


@dataclass(frozen=True)
class Series:
    id: str
    event: str
    scheduled_start: str
    file: str


@dataclass(frozen=True)
class GameMeta:
    id: str
    number: int
    patch: str
    winner: str
    sides: dict[str, str]


@dataclass(frozen=True)
class DraftAction:
    kind: str
    order: int
    team_id: str
    character_id: str
    character_name: str


@dataclass(frozen=True)
class Player:
    id: str
    name: str
    roles: tuple[str, ...]
    character_id: str
    character_name: str
    kda: float
    kill_participation: float
    damage_percentage: float
    vision: float


@dataclass(frozen=True)
class Team:
    id: str
    name: str
    side: str
    won: bool
    players: tuple[Player, ...]
    first_kill: bool
    voidgrubs: int
    dragons: int
    towers: int
    baron_power_play: bool
    money_diff: float
    vision_per_min: float
    damage_per_min: float


@dataclass(frozen=True)
class Game:
    meta: GameMeta
    duration: float
    teams: tuple[Team, ...]
    draft: tuple[DraftAction, ...]
