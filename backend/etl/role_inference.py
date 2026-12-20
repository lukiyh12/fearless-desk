"""Deterministic 5-role assignment (TOP/JGL/MID/BOT/SUP) for LoL rosters.

GRID LoL event feeds often leave ``player.roles`` empty (``[]``). When that
happens, we solve an exact 1-to-1 assignment over all 5! = 120 permutations
using real in-game telemetry (lane quest rewards, jungle neutral CS, jungle
objectives, support starter items, vision score, minion CS) plus a complete
2025-2026 champion role-affinity table.
"""

from __future__ import annotations

import itertools
from typing import Iterable

ROLES: tuple[str, ...] = ("TOP", "JGL", "MID", "BOT", "SUP")

_ROLE_ALIASES = {
    "TOP": "TOP", "TOPLANE": "TOP",
    "JGL": "JGL", "JG": "JGL", "JUNGLE": "JGL", "JUNGLER": "JGL",
    "MID": "MID", "MIDDLE": "MID", "MIDLANE": "MID",
    "BOT": "BOT", "BOTTOM": "BOT", "ADC": "BOT", "BOTLANE": "BOT",
    "SUP": "SUP", "SUPPORT": "SUP",
}

_SUPPORT_ITEMS = {
    "world atlas",
    "runic compass",
    "bounty of worlds",
    "bloodsong",
    "celestial opposition",
    "dream maker",
    "solstice sleigh",
    "zaz'zak's realmspike",
    "locket of the iron solari",
    "knight's vow",
    "redemption",
    "mikael's blessing",
    "shurelya's battlesong",
    "ardent censer",
    "staff of flowing water",
    "imperial mandate",
    "echoes of helia",
    "moonstone renewer",
    "dawncore",
}

_JUNGLE_ITEMS = {
    "jungle quest reward",
    "mosstomper seedling",
    "scorchclaw pup",
    "gustwalker hatchling",
}

_JUNGLE_OBJECTIVES = {
    "slayriftscuttlertop",
    "slayriftscuttlerbot",
    "slayvoidgrub",
    "slayriftherald",
}

# Exact champion names from meta/characters.csv (title == "lol", 155 champions).
# Tuple order indicates primary -> secondary pro-play role preference.
CHAMPION_ROLES: dict[str, tuple[str, ...]] = {
    "Aatrox": ("TOP", "MID"),
    "Ahri": ("MID",),
    "Akali": ("MID", "TOP"),
    "Alistar": ("SUP",),
    "Ambessa": ("TOP", "JGL", "MID"),
    "Amumu": ("JGL", "SUP"),
    "Anivia": ("MID",),
    "Annie": ("MID", "SUP"),
    "Aphelios": ("BOT",),
    "Ashe": ("BOT", "SUP"),
    "Aurelion Sol": ("MID",),
    "Aurora": ("MID", "TOP"),
    "Azir": ("MID",),
    "Bard": ("SUP",),
    "Blitzcrank": ("SUP",),
    "Brand": ("JGL", "SUP", "MID"),
    "Braum": ("SUP",),
    "Caitlyn": ("BOT",),
    "Camille": ("TOP", "SUP"),
    "Cassiopeia": ("MID", "TOP", "BOT"),
    "Cho'Gath": ("TOP", "MID"),
    "Corki": ("BOT", "MID"),
    "Darius": ("TOP", "JGL"),
    "Diana": ("JGL", "MID"),
    "Dr. Mundo": ("TOP", "JGL"),
    "Draven": ("BOT",),
    "Ekko": ("JGL", "MID"),
    "Elise": ("JGL", "SUP"),
    "Ezreal": ("BOT",),
    "Fiddlesticks": ("JGL", "SUP"),
    "Fiora": ("TOP",),
    "Galio": ("MID", "SUP", "TOP"),
    "Gangplank": ("TOP", "MID"),
    "Garen": ("TOP", "MID"),
    "Gnar": ("TOP",),
    "Gragas": ("TOP", "JGL", "MID", "SUP"),
    "Gwen": ("TOP", "JGL"),
    "Hecarim": ("JGL",),
    "Hwei": ("MID", "BOT", "SUP"),
    "Irelia": ("TOP", "MID"),
    "Ivern": ("JGL",),
    "Janna": ("SUP",),
    "Jarvan IV": ("JGL",),
    "Jax": ("TOP", "JGL"),
    "Jayce": ("TOP", "MID", "JGL"),
    "Jhin": ("BOT",),
    "Jinx": ("BOT",),
    "K'Sante": ("TOP", "MID"),
    "Kai'Sa": ("BOT",),
    "Kalista": ("BOT", "TOP"),
    "Karma": ("SUP", "MID", "TOP"),
    "Karthus": ("JGL", "BOT"),
    "Kassadin": ("MID",),
    "Kennen": ("TOP", "MID"),
    "Kha'Zix": ("JGL",),
    "Kindred": ("JGL",),
    "Kled": ("TOP", "MID"),
    "Kog'Maw": ("BOT",),
    "LeBlanc": ("MID", "SUP"),
    "Lee Sin": ("JGL",),
    "Leona": ("SUP",),
    "Lillia": ("JGL", "TOP"),
    "Lissandra": ("MID",),
    "Locke": ("MID", "TOP"),
    "Lucian": ("BOT", "MID"),
    "Lulu": ("SUP",),
    "Lux": ("SUP", "MID"),
    "Malphite": ("TOP", "SUP", "MID"),
    "Malzahar": ("MID",),
    "Maokai": ("JGL", "SUP", "TOP"),
    "Mel": ("MID", "BOT", "SUP"),
    "Milio": ("SUP",),
    "Miss Fortune": ("BOT",),
    "Mordekaiser": ("TOP", "JGL"),
    "Morgana": ("SUP", "JGL", "MID"),
    "Naafiri": ("JGL", "MID"),
    "Nami": ("SUP",),
    "Nasus": ("TOP", "MID"),
    "Nautilus": ("SUP",),
    "Neeko": ("SUP", "MID", "TOP"),
    "Nidalee": ("JGL", "TOP"),
    "Nilah": ("BOT",),
    "Nocturne": ("JGL",),
    "Olaf": ("TOP", "JGL"),
    "Orianna": ("MID",),
    "Ornn": ("TOP",),
    "Pantheon": ("JGL", "SUP", "TOP", "MID"),
    "Poppy": ("SUP", "JGL", "TOP"),
    "Pyke": ("SUP",),
    "Qiyana": ("JGL", "MID"),
    "Quinn": ("TOP",),
    "Rakan": ("SUP",),
    "Rammus": ("JGL",),
    "Rek'Sai": ("JGL", "TOP"),
    "Rell": ("SUP", "JGL"),
    "Renata Glasc": ("SUP",),
    "Renekton": ("TOP", "MID"),
    "Riven": ("TOP",),
    "Rumble": ("TOP", "MID", "JGL"),
    "Ryze": ("MID", "TOP"),
    "Sejuani": ("JGL", "TOP"),
    "Senna": ("BOT", "SUP"),
    "Seraphine": ("SUP", "BOT", "MID"),
    "Sett": ("TOP", "SUP"),
    "Shen": ("TOP", "SUP"),
    "Shyvana": ("JGL", "TOP"),
    "Singed": ("TOP",),
    "Sion": ("TOP", "SUP"),
    "Sivir": ("BOT",),
    "Skarner": ("JGL", "TOP"),
    "Smolder": ("BOT", "MID", "TOP"),
    "Sona": ("SUP",),
    "Soraka": ("SUP",),
    "Swain": ("MID", "SUP", "BOT", "TOP"),
    "Sylas": ("MID", "TOP", "JGL"),
    "Syndra": ("MID",),
    "Tahm Kench": ("SUP", "TOP"),
    "Taliyah": ("MID", "JGL"),
    "Talon": ("JGL", "MID"),
    "Taric": ("SUP",),
    "Thresh": ("SUP",),
    "Tristana": ("BOT", "MID"),
    "Trundle": ("JGL", "TOP", "SUP"),
    "Tryndamere": ("TOP", "MID"),
    "Twisted Fate": ("MID", "TOP", "BOT"),
    "Twitch": ("BOT",),
    "Udyr": ("TOP", "JGL"),
    "Urgot": ("TOP",),
    "Varus": ("BOT", "TOP", "MID"),
    "Vayne": ("TOP", "BOT"),
    "Veigar": ("MID", "BOT"),
    "Vex": ("MID",),
    "Vi": ("JGL",),
    "Viego": ("JGL",),
    "Viktor": ("MID", "BOT"),
    "Vladimir": ("TOP", "MID"),
    "Volibear": ("JGL", "TOP"),
    "Warwick": ("JGL", "TOP"),
    "Wukong": ("JGL", "TOP"),
    "Xayah": ("BOT",),
    "Xerath": ("SUP", "MID"),
    "Xin Zhao": ("JGL",),
    "Yasuo": ("MID", "BOT", "TOP"),
    "Yone": ("MID", "TOP"),
    "Yorick": ("TOP",),
    "Yunara": ("BOT",),
    "Yuumi": ("SUP",),
    "Zaahen": ("TOP", "JGL"),
    "Zac": ("TOP", "JGL", "SUP"),
    "Zed": ("JGL", "MID"),
    "Zeri": ("BOT", "MID"),
    "Ziggs": ("BOT", "MID"),
    "Zilean": ("SUP", "MID"),
    "Zoe": ("MID", "SUP"),
    "Zyra": ("JGL", "SUP"),
}


def _normalized_explicit_roles(player: dict) -> tuple[str, ...]:
    raw = player.get("roles") or []
    if isinstance(raw, str):
        raw = [raw]
    out = []
    for role in raw:
        if not isinstance(role, str):
            continue
        norm = _ROLE_ALIASES.get(role.replace("_", "").replace(" ", "").upper())
        if norm and norm not in out:
            out.append(norm)
    return tuple(out)


def _unit_kill_count(player: dict, unit_name: str) -> float:
    unit_kills = player.get("unitKills")
    if not isinstance(unit_kills, list):
        return 0.0
    for entry in unit_kills:
        if isinstance(entry, dict) and entry.get("unitName") == unit_name:
            return float(entry.get("count") or 0.0)
    return 0.0


def _item_names(player: dict) -> set[str]:
    inv = player.get("inventory")
    items: Iterable = ()
    if isinstance(inv, dict):
        items = inv.get("items") or ()
    elif isinstance(inv, list):
        items = inv
    names: set[str] = set()
    for item in items:
        if isinstance(item, dict):
            name = item.get("name")
            if isinstance(name, str) and name:
                names.add(name.strip().lower())
    return names


def _jungle_objective_count(player: dict) -> float:
    objs = player.get("objectives")
    if not isinstance(objs, list):
        return 0.0
    total = 0.0
    for entry in objs:
        if not isinstance(entry, dict):
            continue
        kind = str(entry.get("type") or "").lower()
        if kind in _JUNGLE_OBJECTIVES:
            total += float(entry.get("completionCount") or 0.0)
    return total


def _score_matrix(players: list[dict]) -> dict[str, dict[str, float]]:
    minions = {str(p["id"]): _unit_kill_count(p, "minion") for p in players}
    neutrals = {str(p["id"]): _unit_kill_count(p, "neutralMinion") for p in players}
    visions = {str(p["id"]): float(p.get("visionScore") or 0.0) for p in players}
    jg_objs = {str(p["id"]): _jungle_objective_count(p) for p in players}

    max_vision = max(visions.values(), default=0.0)
    max_neutral = max(neutrals.values(), default=0.0)
    max_minion = max(minions.values(), default=0.0)
    min_minion = min(minions.values(), default=0.0)
    has_cs_data = max_minion > 0 or max_neutral > 0

    scores: dict[str, dict[str, float]] = {}
    for player in players:
        pid = str(player["id"])
        items = _item_names(player)
        champ = ((player.get("character") or {}).get("name") or "").strip()
        explicit = _normalized_explicit_roles(player)
        affinities = CHAMPION_ROLES.get(champ, ())

        row: dict[str, float] = {}
        for role in ROLES:
            score = 0.0
            if explicit and role == explicit[0]:
                score += 50.0
            elif role in explicit:
                score += 20.0

            if role in affinities:
                idx = affinities.index(role)
                score += 3.5 if idx == 0 else max(1.0, 2.2 - 0.5 * idx)

            # Strong 2026 GRID lane quest reward signals
            if role == "TOP" and any("top lane quest reward" in n for n in items):
                score += 18.0
            if role == "MID" and any("mid lane quest reward" in n for n in items):
                score += 18.0
            if role == "BOT" and any("bot lane quest reward" in n or "bottom lane quest reward" in n for n in items):
                score += 18.0
            if role == "JGL" and any(n in items for n in _JUNGLE_ITEMS):
                score += 18.0
            if role == "SUP" and any(n in items for n in _SUPPORT_ITEMS):
                score += 12.0 if (
                    "world atlas" in items
                    or "runic compass" in items
                    or "bounty of worlds" in items
                    or "bloodsong" in items
                    or "celestial opposition" in items
                    or "dream maker" in items
                    or "solstice sleigh" in items
                    or "zaz'zak's realmspike" in items
                    or "support quest reward" in items
                ) else 3.0

            # Universal telemetry cues (works on 2025 & 2026 patches)
            if has_cs_data:
                if role == "JGL":
                    if max_neutral > 0 and neutrals[pid] >= 0.55 * max_neutral:
                        score += 10.0
                    elif neutrals[pid] >= 60:
                        score += 8.0
                    elif neutrals[pid] < 25:
                        score -= 6.0
                    if jg_objs[pid] >= 1:
                        score += min(6.0, 1.5 * jg_objs[pid])
                    if minions[pid] >= 0.65 * max_minion and max_minion > 120:
                        score -= 4.0
                elif role == "SUP":
                    if max_minion > 80:
                        if minions[pid] <= 0.35 * max_minion:
                            score += 9.0
                        elif minions[pid] == min_minion:
                            score += 5.0
                        elif minions[pid] >= 0.65 * max_minion:
                            score -= 7.0
                    if max_vision > 30 and visions[pid] >= 0.85 * max_vision:
                        score += 6.0
                else:
                    # Laners (TOP/MID/BOT) farm minions, not heavy neutral monsters
                    if max_minion > 80 and minions[pid] <= 0.30 * max_minion:
                        score -= 8.0
                    if max_neutral > 60 and neutrals[pid] >= 0.60 * max_neutral:
                        score -= 8.0

            row[role] = score
        scores[pid] = row
    return scores


def assign_team_roles(players: list[dict]) -> dict[str, tuple[str, ...]]:
    """Assign each player a normalized role tuple.

    For standard 5-player lineups where at least one player lacks an explicit
    role, runs exact maximum-weight bipartite matching over all 5! permutations
    so the team receives distinct ``TOP/JGL/MID/BOT/SUP`` roles.
    """
    assigned: dict[str, tuple[str, ...]] = {}
    if not players:
        return assigned

    # Keep explicit roles untouched when every player already has one.
    explicit_map = {str(p["id"]): _normalized_explicit_roles(p) for p in players}
    if all(explicit_map.values()):
        return explicit_map

    if len(players) != 5:
        for player in players:
            pid = str(player["id"])
            if explicit_map[pid]:
                assigned[pid] = explicit_map[pid]
            else:
                champ = ((player.get("character") or {}).get("name") or "").strip()
                affinities = CHAMPION_ROLES.get(champ, ())
                assigned[pid] = (affinities[0],) if affinities else ()
        return assigned

    scores = _score_matrix(players)
    pids = [str(p["id"]) for p in players]
    best_perm: tuple[str, ...] = ROLES
    best_score = float("-inf")
    for perm in itertools.permutations(ROLES):
        total = sum(scores[pid][role] for pid, role in zip(pids, perm))
        if total > best_score:
            best_score = total
            best_perm = perm

    for pid, role in zip(pids, best_perm):
        assigned[pid] = (role,)
    return assigned
