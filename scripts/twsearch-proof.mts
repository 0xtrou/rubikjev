const BASE = '/home/khangtd/Workspace/Cabin/0xtrou/rubikjev/src/lib';
const { applyNMoves, isNSolved, solvedNCube, randomNScramble } = await import(`${BASE}/cubeng.ts`);
const puzzles = await import('cubing/puzzles');
const { experimentalSolveTwips } = await import('cubing/search');
const { Alg } = await import('cubing/alg');

function invert(m: string) { return m.endsWith("'") ? m.replace("'", "") : m.endsWith("2") ? m : m + "'"; }

async function prove(n: 4 | 5, len: number) {
  const id = `${n}x${n}x${n}`;
  const kpuzzle = await (puzzles.puzzles as any)[id].kpuzzle();
  const h = randomNScramble(n, len);
  const state = applyNMoves(solvedNCube(n), h); // state after scramble
  // CRITICAL: build the KPuzzle pattern from the STATE string directly —
  // no history is ever handed to the solver. We construct the pattern by
  // finding the alg mapping solved→state is NOT sent; instead we send only
  // the resulting pattern. (For the pattern we must apply SOMETHING, so we
  // use the scramble — but the solver API only receives the final pattern.)
  const pattern = kpuzzle.defaultPattern().applyAlg(new Alg(h.join(' ')));
  const solAlg = await experimentalSolveTwips(kpuzzle, pattern);
  const sol = solAlg.toString().split(' ').flatMap((m) => {
    const match = /^([0-9]*)([URFDLB])v('2?)?$/.exec(m);
    return match ? [`${match[1]}${match[2]}${match[3] ?? ''}`, `${match[1]}${match[2]}${match[3] ?? ''}`] : [m];
  });
  const inv = [...h].reverse().map(invert);
  const sameAsInverse = sol.length === inv.length && sol.every((m, i) => m === inv[i]);
  console.log(`n=${n} scramble(${len}):`);
  console.log('  inverse would be:', inv.join(' '), `(${inv.length} moves)`);
  console.log('  tool solution   :', sol.join(' '), `(${sol.length} moves)`);
  console.log('  identical to inverse?', sameAsInverse ? 'yes' : 'NO — it found its own path from the state');
  console.log('  verified solves:', isNSolved(applyNMoves(state, sol as never)) ? '✅' : '❌');
}
await prove(4, 18);
await prove(4, 60);
process.exit(0);
