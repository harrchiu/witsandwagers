// Pure game rules: no networking, no state.

const TOO_HIGH_PAYOUT = 6;
const MAX_PAYOUT = 5;
const GUESS_BONUS = 3;
const BETTING_CHIPS = 2;

// Slot 0 is always "all guesses too high". The rest are the distinct guesses,
// smallest to largest. An odd count puts the middle guess on 2:1; an even
// count leaves 2:1 empty and starts at 3:1 on both sides.
function buildSlots(guesses) {
  const values = [...new Set(guesses)].sort((a, b) => a - b);
  const n = values.length;
  const slots = [{ value: null, payout: TOO_HIGH_PAYOUT }];
  values.forEach((value, i) => {
    let distance;
    if (n % 2 === 1) distance = Math.abs(i - (n - 1) / 2);
    else distance = i < n / 2 ? n / 2 - i : i - n / 2 + 1;
    slots.push({ value, payout: Math.min(MAX_PAYOUT, 2 + distance) });
  });
  return slots;
}

// Closest guess without going over, or slot 0 if every guess was too high.
function winningSlot(slots, answer) {
  let winner = 0;
  for (let i = 1; i < slots.length; i++) {
    if (slots[i].value <= answer) winner = i;
  }
  return winner;
}

// Bets are [{ slot, extra }]. Each betting chip is worth 1 and always comes
// back; `extra` is earned chips stacked under it, lost if the bet loses.
function validBets(bets, slotCount, score) {
  if (!Array.isArray(bets) || bets.length > BETTING_CHIPS) return false;
  let total = 0;
  for (const bet of bets) {
    if (!bet || !Number.isInteger(bet.slot) || bet.slot < 0 || bet.slot >= slotCount) return false;
    if (!Number.isInteger(bet.extra) || bet.extra < 0) return false;
    total += bet.extra;
  }
  return total <= score;
}

function scorePlayer({ guess, bets = [], slots, winner }) {
  const bonus = winner > 0 && guess === slots[winner].value ? GUESS_BONUS : 0;
  let won = 0;
  let lost = 0;
  for (const { slot, extra } of bets) {
    if (slot === winner) won += (1 + extra) * slots[slot].payout;
    else lost += extra;
  }
  return { bonus, won, lost, delta: bonus + won - lost };
}

module.exports = { buildSlots, winningSlot, validBets, scorePlayer };
