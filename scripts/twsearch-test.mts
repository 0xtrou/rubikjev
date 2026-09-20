const BASE = '/home/khangtd/Workspace/Cabin/0xtrou/rubikjev/src/lib';
const { applyNMoves, isNSolved, solvedNCube, randomNScramble } = await import(`${BASE}/cubeng.ts`);
const puzzles = await import('cubing/puzzles');
const { experimentalSolveTwips } = await import('cubing/search');
const { Alg } = await import('cubing/alg');

async function testSolve(n: 4 | 5, scrambleLen: number) {
  const id = `${n}x${n}x${n}`;
  const kpuzzle = await (puzzles.puzzles as any)[id].kpuzzle();
  const h = randomNScramble(n, scrambleLen);
  console.log(`n=${n} scramble(${scrambleLen}):`, h.join(' '));
  const alg = new Alg(h.join(' '));
  const pattern = kpuzzle.defaultPattern().applyAlg(alg);
  const t0 = Date.now();
  const solAlg = await experimentalSolveTwips(kpuzzle, pattern);
  const solStr = solAlg.toString();
  console.log(`  solved in ${Date.now() - t0}ms — sol (${solStr.split(' ').length} tokens):`, solStr.slice(0, 100));
  // expand wide moves (Xv → X 2X) for cubeng
  const expanded = solStr.split(' ').flatMap((m) => {
    const match = /^([0-9]*)([URFDLB])v('2?)?$/.exec(m);
    if (match) return [`${match[1]}${match[2]}${match[3] ?? ''}`, `${match[1]}${match[2]}${match[3] ?? ''}`];
    return [m];
  });
  try {
    const solved = isNSolved(applyNMoves(solvedNCube(n), h.concat(expanded as never)));
    console.log(`  expanded (${expanded.length} moves) — isNSolved:`, solved ? '✅ VERIFIED' : '❌ failed');
    return solved;
  } catch (e: any) {
    console.log('  apply failed:', e.message);
    return false;
  }
}
const ok4 = await testSolve(4, 18);
const ok5 = await testSolve(5, 20);
const ok4b = await testSolve(4, 60);
process.exit(ok4 && ok5 ? 0 : 1);
