# Kaboo: Rules

Kaboo is a memory-and-reflex card game for **2 to 8 players** with a standard deck. You are dealt four face-down cards you can barely look at, and the goal is to finish the round with the **lowest total** by remembering what you hold, swapping in better cards, and slapping the discard pile faster than everyone else.

This file explains how to play. For developer and agent documentation, see [`AGENTS.md`](./AGENTS.md), which is the source of truth for the implementation.

## Quick start

```bash
bun install
bun run dev        # http://127.0.0.1:8787 — needs Rust (wasm32 target) and worker-build; see AGENTS.md §3
```

One player creates a room and shares the **room code**. Everyone else opens the site on their own phone or computer, enters a name and the code, and the host starts the game. No accounts.

The game runs on Cloudflare Workers: a Rust engine in one Durable Object per room, and a Vue app in front. Deploying needs a free Cloudflare account (`wrangler login`, then `wrangler secret put ROOM_SECRET` and `bun run deploy`).

---

## The goal

Have the **lowest card total** at the end of the round. That wins you the round and **1 point**. The player with the most round wins takes the game.

## Card values

| Card | Points |
|---|---|
| Ace | 1 |
| 2 to 10 | face value |
| Jack, Queen, King | 10 |
| **Red King** (hearts, diamonds) | **-1** |
| Joker *(optional, off by default)* | 0 |

## Setup

- Each player gets **4 cards face down** in a **row**, side by side. The rest of the deck is the **draw pile**, with the top card turned over to start the **discard pile**.
- The cards never move around. If a card leaves the table, its spot stays empty, because **where** your cards are is part of what you have to remember. If you collect extra cards, the row scrolls sideways.
- Each player picks **any 2 of their 4 cards** to look at, **once each**, and then memorizes them. Press **Ready** when you are done.
- The player after the dealer goes first. The dealer rotates each round.

## On your turn

You have two choices.

**Draw** the top card of the draw pile, then do one of:

- **Swap:** replace one of your own cards with it. The replaced card goes face up on the discard pile, and you may **not** look at it first.
- **Discard:** put the drawn card on the discard pile. If it is a power card, its effect triggers.

On your **first turn** you may **not** swap either of the 2 cards you looked at, not even with a Jack, Queen or King. From your second turn you may.

**Or add** the top card of the discard pile to your hand. You now hold one more card, face down, and your turn ends. You do not swap anything, and the card has no power. This is worth it for a red King: four Aces are 4 points, and with a red King added they are 3.

### Power cards (effects trigger when you discard them)

Only a card **newly drawn from the draw pile** has power. A card added from the discard pile has none.

| Card | Effect |
|---|---|
| **7 or 8** | Look at one of **your own** cards. |
| **9 or 10** | Look at one **opponent's** card. |
| **Jack** | **Blind-swap** any two cards on the table. |
| **Queen** | Swap one of your cards with any other card. You **may look at** the card you receive. |
| **King** | Look at any two cards, then **decide whether to swap them** and announce your decision. |

## Tapping: the out-of-turn race

At any time, if a card on the table **matches the rank of the top discard**, **any player** may tap the discard pile. This is a race: the **first valid tap wins**.

1. **Tap the discard pile** to claim the match.
2. **Choose the card** you think matches. It can come from **any player's hand**.
3. If it matches, the card is discarded. If you discarded **someone else's** card, you may place one of **your own** cards in the empty spot.

If you choose **wrong**, the card you chose goes back and the **top card of the discard pile is added to your hand**, face down. For example, the top discard is a 5: tap with a 5 and your hand gets smaller, tap with anything else and you keep your card and take that 5 as well.

Other tapping details:

- A tap is **too late** once the top of the discard pile has changed.
- Abandoning a claimed tap without choosing a card counts as a **wrong tap**, so you can't claim a tap just to block others.
- Kings match kings by **rank**, so a red King matches a black King for tapping.
- Tapping is **not allowed** during the last-card swap (see below).
- Your hand can grow beyond four cards, through wrong taps and through cards you add from the discard pile. That is expected.

## Ending a round

A round ends in one of three ways.

### 1. KABOO

At the **start of your turn**, if you believe your total is **3 or less**, you may call **KABOO**.

- Every other player then gets exactly **one final turn**.
- If you lose all your cards, you automatically call KABOO.
- You are **not** checked against the 3-point rule when you call. If you are wrong, you do not win the round.
- **Counter-KABOO:** after a KABOO, another player may **skip their final turn** to counter-KABOO, trying to score lower than the original caller. Each player may do it once per round, and it does not extend or restart the final turns.

### 2. The draw pile runs out (house rule)

The moment a player draws the **last card** of the draw pile, the round ends.

- That player may **swap** the last card with one of their own cards, or **decline**.
- The card has **no discard effect**, and no tapping is allowed.
- Then **everyone reveals** their cards and the lowest total wins.
- If the last card is swapped in, it **counts** toward that player's score. If declined, it is set aside and **not scored**.
- There is **no reshuffle**.

### 3. Safety net

If a round somehow drags on for 500 turns, it is force-ended and scored as above.

## Scoring a round

- The **round winner** (lowest card total) gets **1 point**. Everyone else gets **0**.
- A **KABOO caller who did not win** gets nothing, like everyone else.
- **Ties** go to the tied player who comes first in seat order, counting from the dealer's left.

The scoreboard shows two values for each player:

- **Points this round:** the total of their cards. It appears only when the cards are revealed, and starts fresh every round.
- **Wins:** the rounds they have won in this room.

## Ending the game

By default, a game is **5 rounds**, and the player with the **most wins** takes the game. An alternative setting ends the game as soon as a player has **3 wins**.

## Timers

Every wait has a clock, shown as a countdown at the top of the table, so one slow player never holds up the rest:

- The opening look lasts **30 seconds**; anyone who has not pressed **Ready** by then is readied automatically.
- Each step of a turn (draw, then swap or discard, then a power card) has **30 seconds**. When it runs out, the game plays a safe move: draw from the pile, discard the drawn card, or skip the power.
- After tapping, you have **8 seconds** to choose the matching card. After drawing the last card, you have **20 seconds** to swap or decline.
- A disconnected player's turn is played for them automatically, and a seat is never given up once the cards are dealt, so reconnecting restores your seat.

## Optional rules (off by default)

| Rule | What it does |
|---|---|
| **Jokers** | Adds two Jokers, each worth 0. |
| **Matt's pairs** | A matching pair of cards in your hand scores **0** (red Kings excluded). |

## Open rule questions

Nothing is blocked, since each has a working default, but these were not fully defined in the original rules and are waiting on the owner's answer:

1. **How a multi-round game ends** (5 fixed rounds is the current default).
2. **Counter-KABOO details** (the minimal reading above is the current default).

---

*Inspired by the original [card-kaboo-kobul](https://github.com/Evan52436/card-kaboo-kobul) by Evan52436, which this project is a fork of.*

*Rules reference: [Kaboo - Rules (gist by dxlbnl)](https://gist.github.com/dxlbnl/54fe34c9d61c89f7c3b0c224ba17a4e5), plus the house rules above.*
