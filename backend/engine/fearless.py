"""Fearless draft validation and an explainable, heuristic win-rate model."""

ROLES = ("TOP", "JGL", "MID", "BOT", "SUP")
BAN_ORDER = ("blue", "red", "blue", "red", "blue", "red", "red", "blue", "red", "blue")
PICK_ORDER = ("blue", "red", "red", "blue", "blue", "red", "red", "blue", "blue", "red")
WEIGHTS = {"mastery": 30, "meta": 20, "synergy": 20, "counter": 15, "squeeze": 15}


class DraftError(ValueError):
    """The current series or draft state is invalid."""


def _key(name):
    return name.strip().casefold()


def _comfort(team):
    pools = {}
    for player in team["players"]:
        role = player["primary_role"]
        if role not in (*ROLES, "FLEX"):
            continue
        pool = pools.setdefault(role, {})
        for champion in player["champions"]:
            if champion["games"] >= 2:
                pool[_key(champion["name"])] = champion["name"]
    return pools


def _alerts(team, side, pools, unavailable):
    for role in (*ROLES, "FLEX"):
        if role == "FLEX" and role not in pools:
            continue
        pool = pools.get(role, {})
        remaining = sorted((name for key, name in pool.items() if key not in unavailable), key=str.casefold)
        count = len(remaining)
        yield {
            "team_id": team["team_id"],
            "team_name": team["name"],
            "side": side,
            "role": role,
            "total": len(pool),
            "remaining": count,
            "remaining_champions": remaining,
            "severity": "critical" if count == 0 else "warning" if count <= 2 else "ok",
        }


def _next_side(order, blue, red):
    counts = {"blue": len(blue), "red": len(red)}
    for side in order:
        if not counts[side]:
            return side
        counts[side] -= 1
    return None


def _mastery(team):
    records = {}
    for player in team["players"]:
        for champion in player["champions"]:
            key = _key(champion["name"])
            if key not in records or champion["games"] > records[key]["games"]:
                records[key] = champion
    return records


def _edge(wins, games):
    return (2 * wins - games) / (games + 4)


def _pair_index(champions):
    aliases = {
        _key(alias): _key(champion["name"])
        for champion in champions for alias in (champion["name"], champion["character_id"])
    }
    pairs = {}
    for champion in champions:
        key = _key(champion["name"])
        for kind, field in (("synergies", "partner"), ("matchups", "opponent")):
            for record in champion[kind]:
                target = aliases.get(_key(record[field]))
                if target is None or not record["games"]:
                    continue
                games, wins = record["games"], record["wins"]
                pairs.setdefault((kind, target, key), (wins if kind == "synergies" else games - wins, games))
                pairs[(kind, key, target)] = (wins, games)
    return pairs


def _pair_evidence(pairs, kind, champion, targets):
    samples = []
    for target in targets:
        record = pairs.get((kind, champion, target))
        if record:
            wins, games = record
            samples.append((target, wins, games))
    edge = sum(_edge(wins, games) for _, wins, games in samples) / len(samples) if samples else 0
    evidence = ", ".join(f"{target}: {wins}W–{games - wins}L (n={games})" for target, wins, games in samples)
    return edge, evidence or "no observed pairs (n=0)", max((games for _, _, games in samples), default=0)


def _squeeze(key, pools, unavailable):
    impacted = [
        (role, sum(champion not in unavailable for champion in pool))
        for role, pool in pools.items() if key in pool
    ]
    value = max((1 / count for _, count in impacted), default=0)
    evidence = ", ".join(f"{role} {count} → {count - 1}" for role, count in impacted)
    return value, evidence or "not an available comfort option"


def _rank(kind, side, teams, picks, pools, champions, mastery, pairs, unavailable, total_games):
    if side is None:
        return []
    other = "red" if side == "blue" else "blue"
    owner, target = (other, side) if kind == "ban" else (side, other)
    owner_games = teams[owner]["games"]
    results = []
    for key, champion in champions.items():
        if key in unavailable:
            continue
        record = mastery[owner].get(key)
        games, wins = (record["games"], record["wins"]) if record else (0, 0)
        pick_rate = games / owner_games if owner_games else 0
        mastery_value = pick_rate * (1 + _edge(wins, games)) / 2
        synergy, synergy_evidence, synergy_n = _pair_evidence(pairs, "synergies", key, picks[owner])
        counter, counter_evidence, counter_n = _pair_evidence(pairs, "matchups", key, picks[target])
        squeeze, squeeze_evidence = _squeeze(key, pools[other], unavailable)
        components = {
            "mastery": WEIGHTS["mastery"] * mastery_value,
            "meta": WEIGHTS["meta"] * champion["presence_rate"],
            "synergy": WEIGHTS["synergy"] * synergy,
            "counter": WEIGHTS["counter"] * counter,
            "squeeze": WEIGHTS["squeeze"] * squeeze,
        }
        meta_evidence = (
            f"{champion['games']} picks, {champion['bans']} bans, {champion['presence_rate']:.0%} presence (n={total_games})"
            if total_games else "no meta sample (n=0)"
        )
        mastery_evidence = (
            f"{games}/{owner_games} team games ({pick_rate:.0%}), {wins}W–{games - wins}L (n={games})"
            if owner_games else "no team games (n=0)"
        )
        results.append({
            "champion": champion["name"],
            "score": round(sum(components.values()), 2),
            "reason": (
                f"{side.title()} {kind}: "
                + ", ".join(f"{component} {points:+.2f} (weight {WEIGHTS[component]})"
                            for component, points in components.items())
            ),
            "evidence": (
                f"{teams[owner]['name']} mastery: {mastery_evidence}; Meta: {meta_evidence}; "
                f"Synergy: {synergy_evidence}; Counter: {counter_evidence}; "
                f"{teams[other]['name']} pool if denied: {squeeze_evidence}"
            ),
            "sample_size": max(total_games, games, synergy_n, counter_n),
        })
    return sorted(results, key=lambda row: (-row["score"], row["champion"].casefold()))[:5]


def _draft_factors(champs, team_mastery, picks, pairs, pools, locks):
    strength = mastery = synergy = squeeze = 0
    a_samples, m_samples, s_samples, f_samples = [], [], [], []
    for side, sign in (("blue", 1), ("red", -1)):
        for index, key in enumerate(picks[side]):
            champion = champs[key]
            games, wins = champion["games"], champion["wins"]
            if games:
                a_samples.append(f"{side} {champion['name']}: {wins}/{games} wins (n={games})")
                strength += sign * _edge(wins, games) / 5
            record = team_mastery[side].get(key)
            if record and record["games"]:
                games, wins = record["games"], record["wins"]
                m_samples.append(f"{side} {champion['name']}: {wins}/{games} wins (n={games})")
                mastery += sign * _edge(wins, games) / 5
            for partner in picks[side][:index]:
                pair = pairs.get(("synergies", key, partner))
                if pair:
                    wins, games = pair
                    name = f"{champion['name']} + {champs[partner]['name']}"
                    s_samples.append(f"{side} {name}: {wins}/{games} wins (n={games})")
                    synergy += sign * _edge(wins, games) / 10
        for role, pool in pools[side].items():
            if pool:
                lost = len(locks & pool.keys())
                f_samples.append(f"{side} {role}: {lost}/{len(pool)} comfort options locked (n={len(pool)} champions)")
                squeeze -= sign * lost / len(pool) / 6
    return (
        ("Champion strength", 12 * strength, a_samples),
        ("Player mastery", 10 * mastery, m_samples),
        ("Fearless squeeze", 8 * squeeze, f_samples),
        ("Macro synergy (historical co-pick results)", 6 * synergy, s_samples),
    )


def _win_probability(teams, champs, mastery, picks, pairs, pools, locks):
    blue, red = teams["blue"], teams["red"]
    blue_games, red_games = blue["blue_games"], red["red_games"]
    games = blue_games + red_games
    wins = blue["blue_wins"] + (red_games - red["red_wins"])
    base = round(10 * _edge(wins, games), 2)
    factors = [{
        "label": "Base side rate",
        "impact_pct": base,
        "detail": (
            f"{blue['name']} Blue: {blue['blue_wins']}/{blue_games} wins; "
            f"{red['name']} Red: {red['red_wins']}/{red_games} wins (n={games} team-side observations)"
        ),
    }]
    factors.extend(
        {"label": label, "impact_pct": round(impact, 2),
         "detail": "; ".join(samples) if samples else "No relevant observations (n=0)"}
        for label, impact, samples in _draft_factors(champs, mastery, picks, pairs, pools, locks)
    )
    delta = round(sum(factor["impact_pct"] for factor in factors[1:]), 2)
    blue_pct = round(50 + base + delta, 2)
    return {"blue_pct": blue_pct, "red_pct": round(100 - blue_pct, 2),
            "delta_from_base": delta, "factors": factors}


def evaluate_draft(draft, blue_team, red_team, champions, total_games):
    limit = {"bo3": 3, "bo5": 5}.get(draft["format"])
    if limit is None or not 1 <= draft["game_number"] <= limit:
        raise DraftError("game_number must be within the series format")
    if blue_team["team_id"] == red_team["team_id"]:
        raise DraftError("Blue and Red must be different teams")
    prior = draft["prior_games_picks"]
    if len(prior) != draft["game_number"] - 1:
        raise DraftError("prior_games_picks must contain one entry per prior game")
    teams = {"blue": blue_team, "red": red_team}
    champs = {_key(champion["name"]): champion for champion in champions}
    locked = {}
    for names in prior:
        if len(names) > 10:
            raise DraftError("A prior game can contain at most ten picks")
        for name in names:
            key = _key(name)
            if not key:
                raise DraftError("A champion name cannot be blank")
            locked.setdefault(key, champs[key]["name"] if key in champs else name.strip())

    current = set()
    picks, bans = {}, {}
    for side in teams:
        for action, actions in (("picks", picks), ("bans", bans)):
            values = draft[f"{side}_{action}"]
            if len(values) > 5:
                raise DraftError(f"{side}_{action} can contain at most five champions")
            actions[side] = []
            for name in values:
                key = _key(name)
                if key in locked:
                    raise DraftError(f"{locked[key]} is Fearless locked")
                if key not in champs:
                    raise DraftError(f"Unknown champion: {name}")
                if key in current:
                    raise DraftError(f"Duplicate champion in current draft: {champs[key]['name']}")
                current.add(key)
                actions[side].append(key)
    unavailable = locked.keys() | current
    pools = {side: _comfort(team) for side, team in teams.items()}
    mastery = {side: _mastery(team) for side, team in teams.items()}
    pairs = _pair_index(champions)
    return {
        "locked_champions": list(locked.values()),
        "depletion_alerts": [
            alert for side, team in teams.items()
            for alert in _alerts(team, side, pools[side], unavailable)
        ],
        "recommended_bans": _rank(
            "ban", _next_side(BAN_ORDER, bans["blue"], bans["red"]),
            teams, picks, pools, champs, mastery, pairs, unavailable, total_games,
        ),
        "recommended_picks": _rank(
            "pick", _next_side(PICK_ORDER, picks["blue"], picks["red"]),
            teams, picks, pools, champs, mastery, pairs, unavailable, total_games,
        ),
        "win_probability": _win_probability(teams, champs, mastery, picks, pairs, pools, locked.keys()),
    }
