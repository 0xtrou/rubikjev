const BASE = '/home/khangtd/Workspace/Cabin/0xtrou/rubikjev/src/lib';
const { solvedNCube, applyNMoves } = await import(`${BASE}/cubeng.ts`);
const { buildSolver, deriveMacros } = await import(`${BASE}/solve-nxn.ts`);
const n = 4;
const solver = buildSolver(n);
const centers: number[] = [];
for (let i = 0; i < 6 * n * n; i++) {
  // 3D center predicate (import-free copy)
  const f = Math.floor(i / (n * n)); const cell = i % (n * n);
  // reuse via solved string trick: classify by applying? — use known: centers have exactly 1 border coord
  // recompute with faceletPos-free approach: count border coords from index math is wrong; hardcode via cubeng export? Use filter on solved string: a center slot i on face f shows f when solved AND is not on the border ring. Border ring cells of face f: r or c at 0 or n-1.
  const r = Math.floor(cell / n); const c = cell % n; const M = n - 1;
  const borderCount = (r === 0 || r === M ? 1 : 0) + (c === 0 || c === M ? 1 : 0);
  // center = 1 border?? NO — grid-based classification is the bug source; use faceletPos via cubeng export instead
  void borderCount;
}
console.log('skip');
process.exit(0);
