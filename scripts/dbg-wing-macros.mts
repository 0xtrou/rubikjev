const BASE = '/home/khangtd/Workspace/Cabin/0xtrou/rubikjev/src/lib';
const { moveTables, solvedNCube, faceletPos } = await import(`${BASE}/cubeng.ts`);
const n = 4;
const tables = moveTables(n);
const alphabet = [...tables.keys()];
const perms = new Map(alphabet.map((m) => [m, Int32Array.from(tables.get(m)!)]));
const per = n * n;
function posOfIndex(i: number): number[] {
  const f = Math.floor(i / per); const cell = i % per;
  return faceletPos("URFDLB"[f] as never, Math.floor(cell / n), cell % n, n).p;
}
const kind = new Array(6 * per);
for (let i = 0; i < 6 * per; i++) {
  const b = posOfIndex(i).filter((v) => Math.abs(v) === n - 1).length;
  kind[i] = b === 1 ? "C" : b === 2 ? "W" : "K";
}
function invert(m: string) { return m.endsWith("'") ? m.replace("'", "") : m.endsWith("2") ? m : m + "'"; }
const faces = ["U", "R", "F", "D", "L", "B"];
const dist = new Map<string, number>();
let total = 0;
for (const S of alphabet) {
  for (const B of faces.flatMap((f) => [f, f + "'", f + "2"])) {
    for (const seq of [[S, B, invert(S)], [S, B, invert(S), invert(B)]]) {
      let ident = Array.from({ length: 6 * per }, (_, i) => i);
      for (const m of seq) {
        const p = perms.get(m)!;
        ident = ident.map((_, i) => ident[p[i]]);
      }
      const movedC = ident.filter((h, i) => h !== i && kind[i] === "C").length;
      const movedW = ident.filter((h, i) => h !== i && kind[i] === "W").length;
      const kindOk = ident.every((h, i) => kind[h] === kind[i]);
      const key = `${movedC}C${movedW}W kindOk:${kindOk}`;
      dist.set(key, (dist.get(key) ?? 0) + 1);
      total++;
    }
  }
}
console.log("effect distribution (movedCenters, movedWings, kind-preserving):");
for (const [k, v] of [...dist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(" ", k, "→", v);
console.log("total candidates:", total);
process.exit(0);
