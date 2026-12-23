"""
game.py - Core game logic for THULLA (Pakistani Bhabhi Card Game).

All game rules, card representations, round resolution, and validation live here.
This module uses simple Python lists, dictionaries, and functions so it is easy
to read and explain.
"""

import random
import uuid
from collections import deque

# ==================== SIMPLE CIRCULAR LINKED LIST ====================
class PlayerNode:
    """One node in a circular linked list representing players at the table."""
    def __init__(self, index):
        self.index = index
        self.next = None


def build_player_ring(num_players=4):
    """Build a circular linked list: 0 -> 1 -> 2 -> 3 -> 0."""
    nodes = [PlayerNode(i) for i in range(num_players)]
    for i in range(num_players):
        nodes[i].next = nodes[(i + 1) % num_players]
    return nodes[0]


def remove_from_ring(head, target_index):
    """Remove a finished player node from the circular linked list."""
    if head is None:
        return None
    if head.next is head and head.index == target_index:
        return None
    prev = head
    curr = head.next
    while True:
        if curr.index == target_index:
            prev.next = curr.next
            return curr.next if head.index == target_index else head
        prev = curr
        curr = curr.next
        if prev is head:
            break
    return head

# Centralized house rules (easy to change later)
OPENING_ROUND_NO_THULLA = True
STARTING_SUIT = "spades"
STARTING_RANK = "A"

SUITS = ["spades", "hearts", "diamonds", "clubs"]
SUIT_SYMBOLS = {
    "spades": "♠",
    "hearts": "♥",
    "diamonds": "♦",
    "clubs": "♣",
}
SUIT_ORDER = {
    "spades": 0,
    "hearts": 1,
    "clubs": 2,
    "diamonds": 3,
}

RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]
RANK_VALUES = {
    "2": 2,
    "3": 3,
    "4": 4,
    "5": 5,
    "6": 6,
    "7": 7,
    "8": 8,
    "9": 9,
    "10": 10,
    "J": 11,
    "Q": 12,
    "K": 13,
    "A": 14,
}


def create_deck():
    """Create and return a standard 52-card deck."""
    deck = []
    for suit in SUITS:
        for rank in RANKS:
            card = {
                "suit": suit,
                "rank": rank,
                "value": RANK_VALUES[rank],
            }
            deck.append(card)
    return deck


def shuffle_deck(deck):
    """Shuffle the deck randomly in place and return it."""
    random.shuffle(deck)
    return deck


def deal_cards(deck, num_players=4):
    """
    Distribute cards equally among players using a Queue (collections.deque).
    Cards are popped from the front (top of the deck) with popleft().
    """
    hands = [[] for _ in range(num_players)]
    deck_queue = deque(deck)
    player_index = 0

    while deck_queue:
        card = deck_queue.popleft()
        hands[player_index].append(card)
        player_index = (player_index + 1) % num_players

    return hands


def sort_hand(hand, mode="suit_rank"):
    """Sort a player's hand by suit and rank (or rank only)."""
    if mode == "rank":
        return sorted(hand, key=lambda c: (c["value"], SUIT_ORDER[c["suit"]]))
    return sorted(hand, key=lambda c: (SUIT_ORDER[c["suit"]], c["value"]))


def card_matches(card, suit, rank):
    """Return True if card matches the given suit and rank."""
    return card["suit"] == suit and card["rank"] == rank


def format_card(card):
    """Return a short readable string for a card, e.g. 'K♥'."""
    return f"{card['rank']}{SUIT_SYMBOLS.get(card['suit'], '')}"


def find_starting_player(players):
    """Find the index of the player holding the Ace of Spades (A♠)."""
    for i, player in enumerate(players):
        for card in player["hand"]:
            if card["suit"] == STARTING_SUIT and card["rank"] == STARTING_RANK:
                return i
    return 0


def start_new_game(player_name="Player", difficulty="medium"):
    """Create and return a brand-new game state dictionary."""
    clean_name = (player_name or "Player").strip()[:18]
    if not clean_name:
        clean_name = "Player"

    clean_diff = (difficulty or "medium").lower()
    if clean_diff not in ("easy", "medium", "hard"):
        clean_diff = "medium"

    deck = create_deck()
    shuffle_deck(deck)
    hands = deal_cards(deck, 4)

    players = [
        {
            "name": clean_name,
            "hand": sort_hand(hands[0]),
            "is_bot": False,
            "personality": "human",
            "finished": False,
            "position": None,
            "thulla_given": 0,
            "thulla_received": 0,
        },
        {
            "name": "Ali",
            "hand": sort_hand(hands[1]),
            "is_bot": True,
            "personality": "defensive",
            "finished": False,
            "position": None,
            "thulla_given": 0,
            "thulla_received": 0,
        },
        {
            "name": "Hamza",
            "hand": sort_hand(hands[2]),
            "is_bot": True,
            "personality": "aggressive",
            "finished": False,
            "position": None,
            "thulla_given": 0,
            "thulla_received": 0,
        },
        {
            "name": "Ahmed",
            "hand": sort_hand(hands[3]),
            "is_bot": True,
            "personality": "balanced",
            "finished": False,
            "position": None,
            "thulla_given": 0,
            "thulla_received": 0,
        },
    ]

    starter = find_starting_player(players)
    starter_name = players[starter]["name"]

    if starter == 0:
        message = "Your turn – Play the Ace of Spades to begin"
    else:
        message = f"{starter_name} holds the Ace of Spades and will start"

    game = {
        "game_id": str(uuid.uuid4()),
        "version": 1,
        "difficulty": clean_diff,
        "players": players,
        "round_number": 1,
        "is_opening_round": True,
        "opening_starter": starter,
        "current_player": starter,
        "required_suit": None,
        "table_cards": [],       # list of {"player": idx, "card": card_dict, "is_thulla": bool}
        "discard_pile": [],      # Stack: last discarded card is at the top (discard_pile[-1])
        "move_history": [],      # Stack: every move pushed with append()
        "player_ring": build_player_ring(4),  # Circular linked list of active players
        "suit_counts": {         # Hash map: remaining cards per suit still in play
            "spades": 13,
            "hearts": 13,
            "diamonds": 13,
            "clubs": 13,
        },
        "played_history": [],    # public list of {"player": idx, "card": card_dict, "round": int}
        "missing_suits": {0: set(), 1: set(), 2: set(), 3: set()},
        "phase": "playing",      # playing, round_complete, paused, game_over
        "paused_from": None,
        "round_result": None,    # details for frontend animation before clearing table
        "finish_order": [],      # player indices in the order they finished
        "rankings": [],          # final ranking dicts when game_over
        "game_over": False,
        "message": message,
        "stats_recorded": False,
    }
    return game


def get_active_players(game):
    """Return a list of indices of players who have not finished yet."""
    active = []
    for i, player in enumerate(game["players"]):
        if not player["finished"]:
            active.append(i)
    return active


def get_valid_cards(game, player_index):
    """Return the list of cards the specified player is legally allowed to play."""
    player = game["players"][player_index]
    hand = player["hand"]

    if game["phase"] != "playing" or player["finished"] or not hand:
        return []

    # Opening move must be the Ace of Spades
    if game["is_opening_round"] and len(game["table_cards"]) == 0:
        for card in hand:
            if card["suit"] == STARTING_SUIT and card["rank"] == STARTING_RANK:
                return [card]

    # Leading a normal round: any card is allowed
    required_suit = game["required_suit"]
    if required_suit is None:
        return list(hand)

    # Must follow the required suit if the player has at least one card of it
    matching = [c for c in hand if c["suit"] == required_suit]
    if matching:
        return matching

    # Otherwise, any card is allowed (gives Thulla in normal rounds)
    return list(hand)


def find_highest_card(table_cards, required_suit):
    """
    Find the entry in table_cards with the highest card of required_suit.
    Off-suit cards are ignored.
    """
    highest_entry = None
    for entry in table_cards:
        card = entry["card"]
        if card["suit"] == required_suit:
            if highest_entry is None or card["value"] > highest_entry["card"]["value"]:
                highest_entry = entry
    return highest_entry


def check_thulla(game, card):
    """
    Return True if playing this card triggers Thulla.
    No Thulla is allowed during the opening round (when OPENING_ROUND_NO_THULLA is True).
    """
    if game["is_opening_round"] and OPENING_ROUND_NO_THULLA:
        return False
    if game["required_suit"] is None:
        return False
    return card["suit"] != game["required_suit"]


def get_next_player(game, from_index):
    """
    Return the next active (unfinished) player clockwise after from_index.
    Walks the circular linked list (player_ring) of active players.
    """
    head = game.get("player_ring")
    if head is not None:
        curr = head
        visited = 0
        while visited < 4:
            if curr.index == from_index:
                return curr.next.index
            curr = curr.next
            visited += 1

    # Fallback if from_index was already removed from the ring
    num_players = len(game["players"])
    for offset in range(1, num_players + 1):
        idx = (from_index + offset) % num_players
        if not game["players"][idx]["finished"]:
            return idx
    return from_index


def play_card(game, player_index, suit, rank):
    """
    Attempt to play a card for player_index.
    Returns (success, error_message).
    """
    if game["phase"] == "paused":
        return False, "The game is paused."
    if game["phase"] == "game_over":
        return False, "The game is already over."
    if game["phase"] == "round_complete":
        return False, "Waiting for the current round to finish."
    if player_index != game["current_player"]:
        return False, "Wait for your turn."

    player = game["players"][player_index]
    if player["finished"]:
        return False, "This player has already finished."

    # Find card in hand
    chosen_card = None
    for card in player["hand"]:
        if card_matches(card, suit, rank):
            chosen_card = card
            break

    if chosen_card is None:
        return False, "This card is not in your hand."

    # Check if card is legally playable
    valid_cards = get_valid_cards(game, player_index)
    if not any(card_matches(c, suit, rank) for c in valid_cards):
        if game["is_opening_round"] and len(game["table_cards"]) == 0:
            return False, "Play the Ace of Spades to begin."
        if game["required_suit"]:
            suit_name = game["required_suit"].capitalize()
            return False, f"Please follow {suit_name}."
        return False, "This card cannot be played."

    # Remove card from player's hand
    player["hand"].remove(chosen_card)

    # Set required suit if this is the first card of the round
    if game["required_suit"] is None:
        game["required_suit"] = chosen_card["suit"]

    # Track missing suits publicly
    if chosen_card["suit"] != game["required_suit"]:
        game["missing_suits"][player_index].add(game["required_suit"])

    is_thulla = check_thulla(game, chosen_card)

    # Place card on the table and record in public history
    game["table_cards"].append({
        "player": player_index,
        "card": chosen_card,
        "is_thulla": is_thulla,
    })
    game["move_history"].append({   # Push onto move stack
        "player": player_index,
        "card": chosen_card,
        "round": game["round_number"],
    })
    game["played_history"].append({
        "player": player_index,
        "card": chosen_card,
        "round": game["round_number"],
    })

    game["version"] += 1

    # Case 1: Thulla occurred -> round stops immediately
    if is_thulla:
        highest_entry = find_highest_card(game["table_cards"], game["required_suit"])
        receiver_idx = highest_entry["player"]
        receiver_name = game["players"][receiver_idx]["name"]
        giver_name = player["name"]
        count = len(game["table_cards"])

        game["phase"] = "round_complete"
        game["round_result"] = {
            "type": "thulla",
            "giver": player_index,
            "giver_name": giver_name,
            "receiver": receiver_idx,
            "receiver_name": receiver_name,
            "highest_card": highest_entry["card"],
            "thulla_card": chosen_card,
            "card_count": count,
            "next_starter": receiver_idx,
        }

        if receiver_idx == 0:
            game["message"] = f"You received Thulla! Collecting {count} cards."
        elif player_index == 0:
            game["message"] = f"You gave Thulla to {receiver_name}!"
        else:
            game["message"] = f"THULLA! {receiver_name} collects {count} cards."
        return True, None

    # Case 2: Check if all players who were active at round start have played
    active_count = len(get_active_players(game))
    if len(game["table_cards"]) >= active_count:
        if game["is_opening_round"]:
            starter = game["opening_starter"]
            starter_name = game["players"][starter]["name"]
            game["phase"] = "round_complete"
            game["round_result"] = {
                "type": "opening",
                "winner": starter,
                "winner_name": starter_name,
                "highest_card": game["table_cards"][0]["card"],
                "card_count": len(game["table_cards"]),
                "next_starter": starter,
            }
            game["message"] = f"Opening round complete. {starter_name} leads next."
        else:
            highest_entry = find_highest_card(game["table_cards"], game["required_suit"])
            winner_idx = highest_entry["player"]
            winner_name = game["players"][winner_idx]["name"]
            game["phase"] = "round_complete"
            game["round_result"] = {
                "type": "normal",
                "winner": winner_idx,
                "winner_name": winner_name,
                "highest_card": highest_entry["card"],
                "card_count": len(game["table_cards"]),
                "next_starter": winner_idx,
            }
            game["message"] = f"{winner_name} wins this round."
        return True, None

    # Case 3: Round continues to next active player
    next_idx = get_next_player(game, player_index)
    game["current_player"] = next_idx
    next_name = game["players"][next_idx]["name"]
    suit_sym = SUIT_SYMBOLS.get(game["required_suit"], "")
    if next_idx == 0:
        has_suit = any(c["suit"] == game["required_suit"] for c in game["players"][0]["hand"])
        if has_suit:
            game["message"] = f"Your turn – Follow {game['required_suit'].capitalize()} {suit_sym}"
        elif game["is_opening_round"]:
            game["message"] = f"No {game['required_suit'].capitalize()} – Discard any card"
        else:
            game["message"] = f"No {game['required_suit'].capitalize()}! Give Thulla!"
    else:
        game["message"] = f"{next_name}'s turn..."

    return True, None


def _build_rankings(game):
    """Build the final rankings list when the game ends."""
    rankings = []
    for pos, idx in enumerate(game["finish_order"], start=1):
        p = game["players"][idx]
        p["position"] = pos
        rankings.append({
            "position": pos,
            "player_index": idx,
            "name": p["name"],
            "is_bot": p["is_bot"],
            "personality": p["personality"],
            "card_count": len(p["hand"]),
            "thulla_given": p["thulla_given"],
            "thulla_received": p["thulla_received"],
            "is_bhabhi": pos == 4,
        })
    return rankings


def check_winner(game):
    """
    Check if only one active player remains (or all finished simultaneously).
    Updates game_over, phase, and rankings if the game has ended.
    House-rule fallback: if all remaining players finish in the same round,
    final-card play order determines positions (last player is Bhabhi).
    """
    active = get_active_players(game)

    if len(active) == 1:
        last_idx = active[0]
        if last_idx not in game["finish_order"]:
            game["finish_order"].append(last_idx)
        game["players"][last_idx]["position"] = len(game["finish_order"])
        game["game_over"] = True
        game["phase"] = "game_over"
        game["rankings"] = _build_rankings(game)
        bhabhi_name = game["players"][last_idx]["name"]
        game["message"] = f"Game Over! {bhabhi_name} is the Bhabhi!"
        return True

    if len(active) == 0:
        game["game_over"] = True
        game["phase"] = "game_over"
        game["rankings"] = _build_rankings(game)
        last_idx = game["finish_order"][-1] if game["finish_order"] else 0
        bhabhi_name = game["players"][last_idx]["name"]
        game["message"] = f"Game Over! {bhabhi_name} is the Bhabhi!"
        return True

    return False


def finish_round(game):
    """
    Resolve the completed round:
    - Thulla: receiver collects all table cards and leads next.
    - Normal/Opening: all table cards are discarded.
    - Players with 0 cards after resolution are marked finished in play order.
    """
    if game["phase"] != "round_complete" or not game["round_result"]:
        return False, "Round is not ready to finish."

    result = game["round_result"]
    table_cards = game["table_cards"]
    played_order = [entry["player"] for entry in table_cards]

    if result["type"] == "thulla":
        receiver_idx = result["receiver"]
        giver_idx = result["giver"]
        receiver = game["players"][receiver_idx]
        giver = game["players"][giver_idx]

        # Track stats
        receiver["thulla_received"] += 1
        giver["thulla_given"] += 1

        # Receiver collects every card currently on the table
        collected_cards = [entry["card"] for entry in table_cards]
        receiver["hand"].extend(collected_cards)
        receiver["hand"] = sort_hand(receiver["hand"])

        # Receiver now has cards of these suits again, so clear missing knowledge
        for card in collected_cards:
            if card["suit"] in game["missing_suits"][receiver_idx]:
                game["missing_suits"][receiver_idx].remove(card["suit"])

        next_starter = receiver_idx
    else:
        # Normal or opening round: push discarded cards onto discard_pile stack
        # and decrement suit_counts hash map (remaining cards in play per suit)
        for entry in table_cards:
            card = entry["card"]
            game["discard_pile"].append(card)
            game["suit_counts"][card["suit"]] -= 1
        next_starter = result["next_starter"]

    # Mark players with empty hands as finished (in the order they played their final card)
    # and remove them from the circular linked list (player_ring)
    for idx in played_order:
        player = game["players"][idx]
        if not player["finished"] and len(player["hand"]) == 0:
            player["finished"] = True
            game["finish_order"].append(idx)
            player["position"] = len(game["finish_order"])
            game["player_ring"] = remove_from_ring(game["player_ring"], idx)

    # Clear table for next round
    game["table_cards"] = []
    game["required_suit"] = None
    game["round_result"] = None
    game["is_opening_round"] = False
    game["round_number"] += 1
    game["version"] += 1

    # Check if the game has ended
    if check_winner(game):
        return True, None

    # Determine next active starter
    if game["players"][next_starter]["finished"]:
        next_starter = get_next_player(game, next_starter)

    game["current_player"] = next_starter
    game["phase"] = "playing"

    if next_starter == 0:
        game["message"] = "Your turn – Play any card"
    else:
        game["message"] = f"{game['players'][next_starter]['name']} leads the next round"

    return True, None


def build_public_state(game):
    """
    Build a JSON-safe snapshot of the game for the frontend.
    Never exposes any computer player's hidden hand.
    """
    players_public = []
    for i, p in enumerate(game["players"]):
        players_public.append({
            "index": i,
            "name": p["name"],
            "is_bot": p["is_bot"],
            "personality": p["personality"],
            "card_count": len(p["hand"]),
            "finished": p["finished"],
            "position": p["position"],
            "thulla_given": p["thulla_given"],
            "thulla_received": p["thulla_received"],
        })

    human_hand = list(game["players"][0]["hand"])
    valid_cards = []
    if game["phase"] == "playing" and game["current_player"] == 0:
        valid_cards = get_valid_cards(game, 0)

    highest_card = None
    if game["required_suit"] and game["table_cards"]:
        highest_entry = find_highest_card(game["table_cards"], game["required_suit"])
        if highest_entry:
            highest_card = highest_entry["card"]

    return {
        "game_id": game["game_id"],
        "version": game["version"],
        "difficulty": game["difficulty"],
        "round_number": game["round_number"],
        "is_opening_round": game["is_opening_round"],
        "current_player": game["current_player"],
        "required_suit": game["required_suit"],
        "highest_card": highest_card,
        "phase": game["phase"],
        "human_hand": human_hand,
        "valid_cards": valid_cards,
        "table_cards": game["table_cards"],
        "discard_count": len(game["discard_pile"]),
        "players": players_public,
        "round_result": game["round_result"],
        "message": game["message"],
        "game_over": game["game_over"],
        "rankings": game["rankings"],
        "stats_recorded": game["stats_recorded"],
    }
