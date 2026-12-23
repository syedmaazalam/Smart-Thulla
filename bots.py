"""
bots.py - Rule-based intelligent computer players for THULLA.

Bots NEVER cheat: they only inspect their own hand and public table information
(table cards, played history, known missing suits, card counts, required suit).
"""

import heapq
import random


def _choose_easy_card(valid_cards):
    """Easy bot: pick any valid card at random."""
    return random.choice(valid_cards)


def _group_by_suit(cards):
    """Group a list of cards into a dictionary keyed by suit."""
    groups = {}
    for card in cards:
        suit = card["suit"]
        if suit not in groups:
            groups[suit] = []
        groups[suit].append(card)
    return groups


def _highest_value_on_table(table_cards, required_suit):
    """Return the highest card value of required_suit currently on the table, or 0."""
    highest = 0
    for entry in table_cards:
        card = entry["card"]
        if card["suit"] == required_suit and card["value"] > highest:
            highest = card["value"]
    return highest


def _choose_thulla_card(valid_cards, personality):
    """
    When unable to follow suit, pick a card to give Thulla.
    Uses a Max-Heap (via heapq with negated values) to quickly pick the
    highest-value dangerous card (Ace, King, Queen) without full sorting.
    """
    max_heap = []
    for idx, card in enumerate(valid_cards):
        heapq.heappush(max_heap, (-card["value"], idx, card))

    if personality == "defensive" and len(valid_cards) >= 2:
        # Defensive bot sometimes picks the highest from its shortest suit
        groups = _group_by_suit(valid_cards)
        shortest_suit = min(groups.keys(), key=lambda s: len(groups[s]))
        return max(groups[shortest_suit], key=lambda c: c["value"])

    return heapq.heappop(max_heap)[2]


def _choose_medium_card(valid_cards, table_cards, required_suit, personality):
    """
    Medium bot:
    - When leading, prefer a safe low card (or from a longer suit).
    - When following suit, try to play the highest card still BELOW the current highest.
    - If forced to go higher, play the lowest card to save bigger ones (or highest if aggressive).
    - When giving Thulla, discard high cards.
    """
    if required_suit is None:
        # Leading a new round
        sorted_low = sorted(valid_cards, key=lambda c: c["value"])
        if personality == "aggressive" and len(sorted_low) > 2:
            # Aggressive bot occasionally leads a mid card to force high cards out
            return sorted_low[min(2, len(sorted_low) - 1)]
        return sorted_low[0]

    # Check if we are giving Thulla (cannot follow required_suit)
    following = [c for c in valid_cards if c["suit"] == required_suit]
    if not following:
        return _choose_thulla_card(valid_cards, personality)

    # Following the required suit
    current_high = _highest_value_on_table(table_cards, required_suit)
    safe_cards = [c for c in following if c["value"] < current_high]

    if safe_cards:
        # Play the highest card that is still safely below the current highest
        return max(safe_cards, key=lambda c: c["value"])

    # Every card we have is higher than the current highest
    sorted_asc = sorted(following, key=lambda c: c["value"])
    if personality == "aggressive" and len(sorted_asc) > 1 and random.random() < 0.35:
        return sorted_asc[-1]
    return sorted_asc[0]


def _estimate_suit_risk(suit, other_players, missing_suits):
    """
    Estimate how risky it is to lead a given suit.
    Higher number means more opponents are known to be missing that suit.
    """
    risk = 0
    for idx in other_players:
        if suit in missing_suits.get(idx, set()):
            risk += 3
    return risk


def _choose_hard_card(
    valid_cards,
    table_cards,
    required_suit,
    personality,
    player_index,
    missing_suits,
    opponent_counts,
    suit_counts=None,
):
    """
    Hard bot:
    - Remembers missing suits of opponents to avoid leading risky suits.
    - Uses a Min-Heap (heapq) and suit_counts hash map to pick the safest suit.
    - Adapts between early, mid, and late game based on card counts.
    - Carefully avoids taking Thulla when holding a winning card.
    - Discards high cards from short suits when giving Thulla.
    """
    other_players = [idx for idx in opponent_counts.keys() if idx != player_index]
    min_opponent_cards = min(opponent_counts.values()) if opponent_counts else 13
    is_endgame = min_opponent_cards <= 4 or len(valid_cards) <= 4

    # Leading a new round
    if required_suit is None:
        groups = _group_by_suit(valid_cards)
        suit_heap = []  # Min-Heap storing (risk_score, suit)
        for suit, cards in groups.items():
            risk = _estimate_suit_risk(suit, other_players, missing_suits)
            remaining = suit_counts.get(suit, 13) if suit_counts else 13
            # Lower risk, more cards in our hand, and more cards remaining in play = safer
            score = risk * 10 - len(cards) - (remaining * 0.2)
            heapq.heappush(suit_heap, (score, suit))

        best_score, safest_suit = heapq.heappop(suit_heap)
        candidates = sorted(groups[safest_suit], key=lambda c: c["value"])

        # If nobody is known to be missing this suit and we are aggressive/endgame, dump mid-high
        if best_score <= 0 and personality == "aggressive" and len(candidates) >= 2:
            return candidates[-2]

        # Otherwise lead the lowest safe card in the safest suit
        if is_endgame and len(candidates) > 1 and best_score <= 0:
            return candidates[0]

        # Slight randomness between the two lowest cards to avoid predictability
        if len(candidates) >= 2 and random.random() < 0.25:
            return candidates[1]
        return candidates[0]

    # Giving Thulla (cannot follow required_suit)
    following = [c for c in valid_cards if c["suit"] == required_suit]
    if not following:
        return _choose_thulla_card(valid_cards, personality)

    # Following the required suit
    current_high = _highest_value_on_table(table_cards, required_suit)
    safe_cards = [c for c in following if c["value"] < current_high]

    if safe_cards:
        # Always duck under the current highest card using our highest safe card
        return max(safe_cards, key=lambda c: c["value"])

    # If we must play higher, check if remaining opponents are missing this suit
    remaining_players = [
        idx for idx in other_players
        if not any(entry["player"] == idx for entry in table_cards)
    ]
    risk = _estimate_suit_risk(required_suit, remaining_players, missing_suits)
    sorted_asc = sorted(following, key=lambda c: c["value"])

    if risk > 0 or personality == "defensive":
        # High chance of Thulla: play the smallest card we can
        return sorted_asc[0]

    if is_endgame:
        return sorted_asc[-1]

    return sorted_asc[0]


def choose_bot_card(game, bot_index, valid_cards):
    """
    Main entry point for selecting a computer player's card.
    Passes only public game information so bots cannot cheat.
    """
    if not valid_cards:
        return None
    if len(valid_cards) == 1:
        return valid_cards[0]

    bot = game["players"][bot_index]
    personality = bot["personality"]
    difficulty = game["difficulty"]
    table_cards = game["table_cards"]
    required_suit = game["required_suit"]

    # Public card counts of active opponents
    opponent_counts = {}
    for i, p in enumerate(game["players"]):
        if i != bot_index and not p["finished"]:
            opponent_counts[i] = len(p["hand"])

    if difficulty == "easy":
        return _choose_easy_card(valid_cards)

    if difficulty == "medium":
        return _choose_medium_card(valid_cards, table_cards, required_suit, personality)

    return _choose_hard_card(
        valid_cards=valid_cards,
        table_cards=table_cards,
        required_suit=required_suit,
        personality=personality,
        player_index=bot_index,
        missing_suits=game["missing_suits"],
        opponent_counts=opponent_counts,
        suit_counts=game.get("suit_counts"),
    )
