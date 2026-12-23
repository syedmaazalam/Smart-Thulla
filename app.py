"""
app.py - Flask web server and REST API for THULLA card game.

Each browser session gets its own independent game stored in memory.
Note: In-memory games reset if the Python server is restarted.
For production deployment, use a persistent shared store like Redis.
"""

import os
import threading
import uuid

from flask import Flask, jsonify, render_template, request, session

from bots import choose_bot_card
from game import (
    build_public_state,
    finish_round,
    get_valid_cards,
    play_card,
    start_new_game,
)

app = Flask(__name__)
app.secret_key = os.environ.get("THULLA_SECRET_KEY", "thulla-local-dev-secret-key")

# In-memory store: { session_id: game_dict }
GAMES = {}
GAMES_LOCK = threading.Lock()


def get_session_id():
    """Return the browser's unique session ID, creating one if needed."""
    if "player_session_id" not in session:
        session["player_session_id"] = str(uuid.uuid4())
    return session["player_session_id"]


def get_current_game():
    """Return the active game dictionary for this browser session, or None."""
    sid = get_session_id()
    return GAMES.get(sid)


def check_game_and_version(game, data):
    """Validate that the request matches the current game_id and version."""
    if game is None:
        return "Your game session has expired. Please start a new game."
    req_game_id = data.get("game_id")
    if req_game_id and req_game_id != game["game_id"]:
        return "Game has changed. Please refresh the board."
    req_version = data.get("version")
    if req_version is not None and req_version != game["version"]:
        return "This action is outdated. Ignoring duplicate request."
    return None


@app.route("/")
def index():
    """Serve the main HTML page."""
    return render_template("index.html")


@app.route("/api/new-game", methods=["POST"])
def api_new_game():
    """Start a brand-new game for the current browser session."""
    data = request.get_json(silent=True) or {}
    player_name = data.get("player_name", "Player")
    difficulty = data.get("difficulty", "medium")

    sid = get_session_id()
    with GAMES_LOCK:
        game = start_new_game(player_name=player_name, difficulty=difficulty)
        GAMES[sid] = game
        return jsonify({"ok": True, "state": build_public_state(game)})


@app.route("/api/game-state", methods=["GET"])
def api_game_state():
    """Return the current public game state, or null if no active game exists."""
    with GAMES_LOCK:
        game = get_current_game()
        if game is None:
            return jsonify({"ok": True, "state": None})
        return jsonify({"ok": True, "state": build_public_state(game)})


@app.route("/api/play-card", methods=["POST"])
def api_play_card():
    """Validate and apply a card played by the human player."""
    data = request.get_json(silent=True) or {}
    suit = data.get("suit")
    rank = data.get("rank")

    with GAMES_LOCK:
        game = get_current_game()
        error = check_game_and_version(game, data)
        if error:
            return jsonify({"ok": False, "error": error, "state": build_public_state(game) if game else None}), 409

        if not suit or not rank:
            return jsonify({"ok": False, "error": "Please select a valid card."}), 400

        success, msg = play_card(game, 0, suit, rank)
        if not success:
            return jsonify({"ok": False, "error": msg, "state": build_public_state(game)}), 400

        return jsonify({"ok": True, "state": build_public_state(game)})


@app.route("/api/bot-move", methods=["POST"])
def api_bot_move():
    """Perform exactly one computer player's move."""
    data = request.get_json(silent=True) or {}

    with GAMES_LOCK:
        game = get_current_game()
        error = check_game_and_version(game, data)
        if error:
            return jsonify({"ok": False, "error": error, "state": build_public_state(game) if game else None}), 409

        if game["phase"] != "playing":
            return jsonify({"ok": False, "error": "Cannot make a bot move right now.", "state": build_public_state(game)}), 400

        current = game["current_player"]
        if current == 0 or not game["players"][current]["is_bot"]:
            return jsonify({"ok": False, "error": "It is not a bot's turn.", "state": build_public_state(game)}), 400

        valid_cards = get_valid_cards(game, current)
        chosen = choose_bot_card(game, current, valid_cards)
        if chosen is None:
            return jsonify({"ok": False, "error": "Bot has no valid cards."}), 500

        success, msg = play_card(game, current, chosen["suit"], chosen["rank"])
        if not success:
            return jsonify({"ok": False, "error": msg}), 500

        return jsonify({"ok": True, "state": build_public_state(game)})


@app.route("/api/finish-round", methods=["POST"])
def api_finish_round():
    """Resolve a completed round after the frontend shows the result animation."""
    data = request.get_json(silent=True) or {}

    with GAMES_LOCK:
        game = get_current_game()
        error = check_game_and_version(game, data)
        if error:
            return jsonify({"ok": False, "error": error, "state": build_public_state(game) if game else None}), 409

        success, msg = finish_round(game)
        if not success:
            return jsonify({"ok": False, "error": msg, "state": build_public_state(game)}), 400

        return jsonify({"ok": True, "state": build_public_state(game)})


@app.route("/api/restart", methods=["POST"])
def api_restart():
    """Restart the game with the existing player name and difficulty."""
    sid = get_session_id()
    with GAMES_LOCK:
        old_game = GAMES.get(sid)
        name = old_game["players"][0]["name"] if old_game else "Player"
        difficulty = old_game["difficulty"] if old_game else "medium"
        game = start_new_game(player_name=name, difficulty=difficulty)
        GAMES[sid] = game
        return jsonify({"ok": True, "state": build_public_state(game)})


@app.route("/api/pause", methods=["POST"])
def api_pause():
    """Pause the current active game."""
    with GAMES_LOCK:
        game = get_current_game()
        if game is None:
            return jsonify({"ok": False, "error": "No active game."}), 404
        if game["phase"] in ("playing", "round_complete"):
            game["paused_from"] = game["phase"]
            game["phase"] = "paused"
            game["version"] += 1
        return jsonify({"ok": True, "state": build_public_state(game)})


@app.route("/api/resume", methods=["POST"])
def api_resume():
    """Resume a paused game."""
    with GAMES_LOCK:
        game = get_current_game()
        if game is None:
            return jsonify({"ok": False, "error": "No active game."}), 404
        if game["phase"] == "paused":
            game["phase"] = game["paused_from"] or "playing"
            game["paused_from"] = None
            game["version"] += 1
        return jsonify({"ok": True, "state": build_public_state(game)})


@app.route("/api/mark-stats-recorded", methods=["POST"])
def api_mark_stats_recorded():
    """Mark the current finished game as recorded so refreshes don't duplicate stats."""
    with GAMES_LOCK:
        game = get_current_game()
        if game is not None and game["game_over"]:
            game["stats_recorded"] = True
        return jsonify({"ok": True})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
