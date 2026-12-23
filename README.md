# THULLA – Intelligent Multiplayer Card Game

A complete, browser-based Pakistani **Thulla (Bhabhi)** card game built with **Python (Flask)** on the backend and **HTML5, CSS3, and Vanilla JavaScript** on the frontend.

Play against 3 intelligent, rule-based computer bots (**Ali**, **Hamza**, and **Ahmed**) with distinct personalities and 3 difficulty levels (**Easy**, **Medium**, **Hard**).

## Installation & Running

```bash
pip install -r requirements.txt
python app.py
```

Open your browser at:

```
http://127.0.0.1:5000
```

Works completely offline after installation.

## Project Structure

```text
thulla-game/
├── app.py                  # Flask server, API endpoints, session management
├── game.py                 # Core rules, deck, validation, Thulla & round logic
├── bots.py                 # Easy/Medium/Hard bots & personalities
├── requirements.txt        # Flask dependency
├── README.md               # This file
├── CODE_EXPLANATION.md     # Beginner guide, dry runs, & 20 viva questions
├── templates/
│   └── index.html          # Home screen, game table, and modals
└── static/
    ├── css/style.css       # Emerald felt theme, cards, responsive layout
    └── js/script.js        # Fetch API, animations, sounds, local stats
```

## Key Rules

- **Deck**: 52 unique cards, no jokers, 13 cards per player.
- **Opening Round**: Player holding `A♠` starts. Everyone follows Spades if possible. **No Thulla** in Round 1.
- **Normal Round**: First card sets the required suit. Players must follow suit if they have it.
- **Thulla**: If a player has no card of the required suit, they play any other suit. The round stops immediately and the player with the **highest card of the original suit** collects all cards on the table and starts the next round.
- **Winning / Bhabhi**: Get rid of all cards first. The last active player left with cards is the **Bhabhi**.
- **House-rule fallback**: If all remaining players finish in the same normal round, final-card play order assigns the remaining positions (last player is 4th / Bhabhi).

## Modifying Rules or Bot Difficulty

- **House rules**: Edit `OPENING_ROUND_NO_THULLA`, `STARTING_SUIT`, and `STARTING_RANK` at the top of `game.py`.
- **Bot strategies**: Edit `_choose_easy_card()`, `_choose_medium_card()`, and `_choose_hard_card()` in `bots.py`.

## Limitations

- Active games are stored in server memory (`GAMES` dictionary in `app.py`), so restarting `python app.py` resets ongoing games.
- Automated tests (`test_game.py`) were intentionally omitted per request.
