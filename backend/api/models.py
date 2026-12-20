"""REST request models for draft evaluation and brief export."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

DraftName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
PriorGame = Annotated[list[DraftName], Field(max_length=10)]


class DraftRequest(BaseModel):
    format: Literal["bo3", "bo5"]
    game_number: int = Field(ge=1, le=5, strict=True)
    blue_team_id: DraftName
    red_team_id: DraftName
    prior_games_picks: list[PriorGame] = Field(default_factory=list, max_length=4)
    blue_bans: list[DraftName] = Field(default_factory=list, max_length=5)
    red_bans: list[DraftName] = Field(default_factory=list, max_length=5)
    blue_picks: list[DraftName] = Field(default_factory=list, max_length=5)
    red_picks: list[DraftName] = Field(default_factory=list, max_length=5)
