//! Round scoring and the end of the game. Nothing here may run before the
//! round is revealed: a total computed during play is a total that can leak.

use std::cmp::Ordering;
use std::collections::BTreeMap;

use crate::cards::hand_total;
use crate::rules::tie_break_rank;
use crate::types::{EndCondition, GameResult, GameState, PlayerState, RoundResult, Standing, TieBreak};

/// Total of one player's hand. NEVER call this before the round is revealed.
pub fn hand_score(state: &GameState, player: &PlayerState) -> i32 {
    hand_total(&player.hand, &state.rules)
}

/// Lowest total wins; ties break by seat order walking left from the dealer.
fn compare_players(state: &GameState, a: &PlayerState, b: &PlayerState) -> Ordering {
    let n = state.players.len();
    hand_score(state, a).cmp(&hand_score(state, b)).then_with(|| match state.rules.tie_break {
        TieBreak::SeatOrder => {
            tie_break_rank(a.seat, state.dealer_seat, n).cmp(&tie_break_rank(b.seat, state.dealer_seat, n))
        }
        TieBreak::None => a.seat.cmp(&b.seat),
    })
}

/// What winning a round is worth. Everybody else scores nothing.
const ROUND_WIN: i32 = 1;

/// Score the round: one point to its winner, added to their wins so far.
///
/// Mutates every player's `score` — called exactly once, from `reveal_round`.
pub fn score_round(state: &mut GameState) -> RoundResult {
    let totals: BTreeMap<String, i32> = state.players.iter().map(|p| (p.id.clone(), hand_score(state, p))).collect();

    let mut ranked: Vec<&PlayerState> = state.players.iter().collect();
    ranked.sort_by(|a, b| compare_players(state, a, b));
    let winner_id = ranked[0].id.clone();

    // Callers and counter-callers who did not win. It costs them nothing but
    // the round (AGENTS.md §6); they are named so the reveal can say so.
    let penalty_ids: Vec<String> = state
        .players
        .iter()
        .filter(|p| (p.called_kaboo || p.counter_kaboo) && p.id != winner_id)
        .map(|p| p.id.clone())
        .collect();

    let awarded: BTreeMap<String, i32> =
        state.players.iter().map(|p| (p.id.clone(), if p.id == winner_id { ROUND_WIN } else { 0 })).collect();

    for p in &mut state.players {
        p.score += awarded[&p.id];
    }

    RoundResult { round: state.round, totals, winner_id, penalty_ids, awarded }
}

pub fn should_game_end(state: &GameState) -> bool {
    if state.round == 0 {
        return false;
    }
    match state.rules.end_condition {
        EndCondition::FixedRounds => state.round >= state.rules.rounds,
        // First to this many round wins.
        EndCondition::ScoreThreshold => state.players.iter().any(|p| p.score >= state.rules.score_limit),
    }
}

pub fn build_game_result(state: &GameState) -> GameResult {
    let n = state.players.len();
    let mut ranked: Vec<&PlayerState> = state.players.iter().collect();
    ranked.sort_by(|a, b| {
        // Most round wins first.
        b.score.cmp(&a.score).then_with(|| {
            tie_break_rank(a.seat, state.dealer_seat, n).cmp(&tie_break_rank(b.seat, state.dealer_seat, n))
        })
    });
    let standings: Vec<Standing> =
        ranked.iter().map(|p| Standing { player_id: p.id.clone(), score: p.score }).collect();

    GameResult { winner_id: standings[0].player_id.clone(), standings, reason: state.rules.end_condition }
}
