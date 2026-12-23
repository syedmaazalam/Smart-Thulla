# THULLA – Beginner Code Explanation & Viva Guide

## 1. How the Project Works

- **Flask (`app.py`)** runs a local web server and sends `index.html` to the browser.
- **JavaScript (`static/js/script.js`)** draws the table, cards, and animations, and sends player actions to Flask using `fetch()`.
- **Python (`game.py`)** is the single source of truth for all rules: dealing cards, checking valid moves, detecting Thulla, and finding the winner.
- **Bots (`bots.py`)** pick valid cards using simple `if/else` rules without ever peeking at other players' hidden hands.
- **Sessions**: Each browser gets a unique `player_session_id` cookie mapped to its own game dictionary inside `GAMES` in `app.py`.

## 2. Core Data Structures

- **Card**: `{"suit": "hearts", "rank": "K", "value": 13}`
- **Player**: `{"name": "Ali", "hand": [], "is_bot": True, "finished": False, "position": None, ...}`
- **Game State**: A dictionary storing `players`, `table_cards`, `discard_pile`, `required_suit`, `round_number`, `phase`, `version`, and `missing_suits`.

## 3. Dry Run: Normal Round

1. Round starts with `required_suit = None`.
2. Human plays `7♥` → `required_suit` becomes `"hearts"`.
3. Ali plays `J♥`, Hamza plays `K♥`, Ahmed plays `4♥`.
4. All 4 active players followed Hearts → `finish_round()` discards all 4 cards and Hamza (`K♥`) leads the next round.

## 4. Dry Run: Thulla Round

1. Human plays `7♥` → `required_suit = "hearts"`.
2. Ali plays `J♥`, Hamza plays `K♥`.
3. Ahmed has **no Hearts**, so he plays `4♠`.
4. `check_thulla()` returns `True`. The round stops immediately.
5. `find_highest_card()` checks only `"hearts"` cards and finds `K♥` (Hamza).
6. Hamza collects all 4 cards (`7♥, J♥, K♥, 4♠`) and leads the next round.

## 5. 20 Important Viva Questions & Answers

1. **What is Flask?** A lightweight Python web framework used to serve HTML and JSON API endpoints.
2. **Why keep game logic in Python instead of JavaScript?** So rules cannot be tampered with and bot cards stay hidden on the server.
3. **How do bots avoid cheating?** `choose_bot_card()` receives only the bot's own hand and public table info (card counts, missing suits, table cards).
4. **How are cards represented?** As simple Python dictionaries with `suit`, `rank`, and numeric `value` (2–14).
5. **How is the deck shuffled?** Using Python's built-in `random.shuffle(deck)`.
6. **How is the starting player chosen?** `find_starting_player()` loops over all hands to find the player holding `A♠`.
7. **What happens during Round 1?** Players must follow Spades if available, and `OPENING_ROUND_NO_THULLA = True` prevents Thulla.
8. **How is Thulla detected?** In `check_thulla()`, if it is not the opening round and `card["suit"] != required_suit`, it returns `True`.
9. **Can an off-suit Ace win a round?** No. `find_highest_card()` only compares cards matching `required_suit`.
10. **What happens when a player plays their last card and gets Thulla?** They collect the table cards in `finish_round()` before the empty-hand check runs, so they stay in the game.
11. **How are simultaneous finishes ordered?** By the order players played their final card in `table_cards`.
12. **How does Hard bot beat Easy bot?** Easy picks randomly; Hard tracks `missing_suits` of opponents to avoid leading risky suits and ducks under the current highest card.
13. **What are the three bot personalities?** Ali (Defensive), Hamza (Aggressive), Ahmed (Balanced).
14. **Why use `setTimeout` instead of `time.sleep`?** `time.sleep` would block the Flask server; `setTimeout` keeps the server responsive and makes thinking animations smooth.
15. **How are duplicate clicks prevented?** Every state-changing request sends `game_id` and `version`, and the server checks them inside `GAMES_LOCK`.
16. **How are two browser tabs/users isolated?** Flask stores a unique `player_session_id` cookie per browser session and indexes `GAMES[sid]`.
17. **Where are statistics saved?** In the browser's `localStorage` under `thulla_stats_v1`.
18. **How are sound effects generated offline?** Using the browser's built-in Web Audio API (`AudioContext` oscillators).
19. **What is the 52-card invariant?** Cards in all hands + `table_cards` + `discard_pile` always equals 52.
20. **What happens if the server restarts?** Since `GAMES` is in memory, active games reset. Production apps would store state in Redis or a database.
