const BASE = '/home/khangtd/Workspace/Cabin/0xtrou/rubikjev/src/lib';
const { applyNMoves, isNSolved, solvedNCube, randomNScramble } = await import(`${BASE}/cubeng.ts`);
const puzzles = await import('cubing/puzzles');
const { experimentalSolveTwips } = await import('cubing/search');
const { Alg } = await import('cubing/alg');

async function test(n: 4 | 5, len: number, opts: { minDepth?: number; maxDepth?: number }) {
  const id = `${n}x${n}x${n}`;
  const kpuzzle = await (puzzles.puzzles as any)[id].kpuzzle();
  const h = randomNScramble(n, len);
  const pattern = kpuzzle.defaultPattern().applyAlg(new Alg(h.join(' ')));
  const t0 = Date.now();
  const solAlg = await experimentalSolveTwips(kpuzzle, pattern, opts);
  const sol = solAlg.toString().split(' ').flatMap((m) => {
    const match = /^([0-9]*)([URFDLB])v('2?)?$/.exec(m);
    return match ? [`${match[1]}${match[2]}${match[3] ?? ''}`, `${match[1]}${match[2]}${match[3] ?? ''}`] : [m];
  });
  const ok = isNSolved(applyNMoves(solvedNCube(n), h.concat(sol as never)));
  console.log(`n=${n} len=${len} opts=${JSON.stringify(opts)}: ${sol.length} moves in ${((Date.now() - t0) / 1000).toFixed(1)}s — verified: ${ok ? '✅' : '❌'}`);
}

// minDepth trick: deep solutions are abundant — skip the optimality proof
await test(4, 18, { minDepth: 18, maxDepth: 45 });
await test(4, 25, { minDepth: 20, maxDepth: 45 });
await test(5, 20, { minDepth: 20, maxDepth: 50 });
process.exit(0);
