const BASE = '/home/khangtd/Workspace/Cabin/0xtrou/rubikjev/src/lib';
const { solveNxN } = await import(`${BASE}/solve-nxn.ts`);
const t0 = Date.now();
try {
  const { moves, stages } = solveNxN(['2R'], 4);
  console.log(`SOLVED in ${Date.now() - t0}ms — ${moves.length} moves`, stages);
} catch (e: any) {
  console.log(`FAIL after ${Date.now() - t0}ms — ${e.message}`);
}
process.exit(0);
