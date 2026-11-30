const degrees = ['Critical failure', 'Failure', 'Success', 'Critical success'];

export function degreeOfSuccess(die, modifier, dc) {
  const margin = die + modifier - dc;
  let degree = margin >= 10 ? 3 : margin >= 0 ? 2 : margin <= -10 ? 0 : 1;
  if (die === 20) degree += 1;
  if (die === 1) degree -= 1;
  return degrees[Math.max(0, Math.min(3, degree))];
}

export function gridDistance(from, to) {
  const dx = Math.abs(from % 14 - to % 14);
  const dy = Math.abs(Math.floor(from / 14) - Math.floor(to / 14));
  return 5 * (Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2));
}

export function compareInitiative(a, b) {
  return b.initiative - a.initiative || Number(b.side === 'enemy') - Number(a.side === 'enemy');
}
