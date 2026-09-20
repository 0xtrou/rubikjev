// NxN reduction solver (4x4/5x5) — the constructive tool Jev may invoke.
// ARCHITECTURE (all derived + verified against the cubeng model):
//   1. MACROS: commutators/conjugates [S,B] classified by the simulator.
//      Kind-preserving: center macros move centers within center slots;
//      wing macros move wings with centers exactly home. Corners are free
//      (the 3x3 finish owns them).
//   2. Stages: fix centers slot-by-slot, then wings — each fix is a 2-swap or
//      buffer-3-cycle goal reached by MITM in MACRO space (depth 2-4 macros).
//   3. Reduce: read the 3x3 facelets → cubejs solves corners + 3x3 edges.
//   4. Final gate: the full sticker string must be exactly solved.
import {
  applyNMoves, isNSolved, moveTables, solvedNCube, faceletPos,
  type N, type NMove, type NCube,
} from "./cubeng";

type Perm = Int32Array<ArrayBufferLike>;

function applyPermStr(s: string, perm: Perm): string {
  let out = "";
  for (let i = 0; i < perm.length; i++) out += s[perm[i]];
  return out;
}

function invertMacroSeq(seq: NMove[]): NMove[] {
  return [...seq].reverse().map((m) => (m.endsWith("'") ? m.replace("'", "") as NMove : m.endsWith("2") ? m : (m + "'") as NMove));
}

function invertName(m: NMove): NMove {
  if (m.endsWith("'")) return m.replace("'", "");
  if (m.endsWith("2")) return m;
  return m + "'";
}

function posOfIndex(i: number, n: N): [number, number, number] {
  const f = Math.floor(i / (n * n));
  const cell = i % (n * n);
  return faceletPos("URFDLB"[f] as never, Math.floor(cell / n), cell % n, n).p;
}
function isCenterIdx(i: number, n: N): boolean {
  return posOfIndex(i, n).filter((v) => Math.abs(v) === n - 1).length === 1;
}
function isWingIdx(i: number, n: N): boolean {
  return posOfIndex(i, n).filter((v) => Math.abs(v) === n - 1).length === 2;
}
function isFixedCenter(i: number, n: N): boolean {
  if (n % 2 === 0) return false;
  return posOfIndex(i, n).filter((v) => v === 0).length === 2;
}
function buildProjectedPerms(n: N, tracked: number[], solver: Solver): Perm[] {
  const idxOf = new Map(tracked.map((g, k) => [g, k]));
  return solver.all.map((m) => {
    const perm = solver.perms.get(m)!;
    const sub = new Int32Array(tracked.length);
    for (let k = 0; k < tracked.length; k++) sub[k] = idxOf.get(perm[tracked[k]])!;
    return sub;
  });
}

function centerIndices(n: N): number[] {
  const out: number[] = [];
  for (let i = 0; i < 6 * n * n; i++) if (isCenterIdx(i, n) && !isFixedCenter(i, n)) out.push(i);
  return out;
}
function wingIndices(n: N): number[] {
  const out: number[] = [];
  for (let i = 0; i < 6 * n * n; i++) if (isWingIdx(i, n)) out.push(i);
  return out;
}

// --- macros --------------------------------------------------------------------
type Macro = { seq: NMove[]; projPerm: Perm };

function deriveMacros(
  n: N,
  solver: Solver,
  tracked: number[],
  idxOf: Map<number, number>,
  wantCenterMacros: boolean,
): Macro[] {
  const per = n * n;
  const faces = ["U", "R", "F", "D", "L", "B"];
  const Bmoves: NMove[] = [];
  for (const f of faces) Bmoves.push(f, f + "'", f + "2");
  const macros: Macro[] = [];
  const seen = new Map<string, number>();
  for (const S of solver.all) {
    const Sinv = invertName(S);
    for (const B of Bmoves) {
      const Binv = invertName(B);
      const candidates: NMove[][] = [
        [S, B, Sinv],
        [S, B, Sinv, Binv],
        [Sinv, B, S, Binv],
      ];
      for (const seq of candidates) {
        let ident: Int32Array<ArrayBufferLike> = new Int32Array(6 * per);
        for (let i = 0; i < ident.length; i++) ident[i] = i;
        for (const m of seq) {
          const p = solver.perms.get(m)!;
          const nx = new Int32Array(ident.length);
          for (let i = 0; i < p.length; i++) nx[i] = ident[p[i]];
          ident = nx;
        }
        // kind-preserving: every slot keeps its sticker kind; collect moved
        const moved: number[] = [];
        let kindBroken = false;
        for (let i = 0; i < ident.length; i++) {
          if (ident[i] === i) continue;
          const cFrom = isCenterIdx(i, n), cTo = isCenterIdx(ident[i], n);
          const wFrom = isWingIdx(i, n), wTo = isWingIdx(ident[i], n);
          if (cFrom !== cTo || wFrom !== wTo) { kindBroken = true; break; }
          if (trackedSetHas(idxOf, i)) moved.push(i);
        }
        if (kindBroken) continue;
        if (wantCenterMacros) {
          if (moved.length < 2 || moved.length > 4) continue;
        } else {
          let centersMoved = false;
          for (let i = 0; i < ident.length; i++) {
            if (isCenterIdx(i, n) && ident[i] !== i) { centersMoved = true; break; }
          }
          if (centersMoved) continue;
          if (moved.length < 2) continue;
        }
        // projected perm: projNew[k] = projOld[ at the old slot of the sticker
        // now arriving at tracked[k] ] — old slot = ident[tracked[k]].
        const projPerm: number[] = [];
        let ok = true;
        for (let k = 0; k < tracked.length; k++) {
          const oldSlot = ident[tracked[k]];
          const j = idxOf.get(oldSlot);
          if (j === undefined) { ok = false; break; }
          projPerm.push(j);
        }
        if (!ok) continue;
        const key = projPerm.join(",") + "|" + moved.join(",");
        const prev = seen.get(key);
        if (prev !== undefined && prev <= seq.length) continue;
        seen.set(key, seq.length);
        macros.push({ seq, projPerm: Int32Array.from(projPerm) });
      }
    }
  }
  // shortest-first, one macro per distinct projected effect, capped
  macros.sort((a, b) => a.seq.length - b.seq.length);
  const uniq = new Map<string, Macro>();
  for (const m of macros) {
    const k = m.projPerm.join(",");
    if (!uniq.has(k)) uniq.set(k, m);
  }
  return [...uniq.values()].slice(0, 150);
}

function trackedSetHas(idxOf: Map<number, number>, i: number): boolean {
  return idxOf.has(i);
}

// --- MITM over color strings in macro space -------------------------------------
function mitm(
  start: string,
  goal: string,
  names: NMove[],
  perms: Perm[],
  capF: number,
  capB: number,
  nodeCap = 6_000_000,
): string[] | null {
  if (start === goal) return [];
  const invNames = names.map(invertName);
  const fwd = new Map<string, [string, string] | null>([[start, null]]);
  const bwd = new Map<string, [string, string] | null>([[goal, null]]);
  let frontierF: string[] = [start];
  let frontierB: string[] = [goal];
  let nodes = 0;
  for (let d = 0; d < Math.max(capF, capB); d++) {
    if (d < capF && frontierF.length > 0) {
      const next: string[] = [];
      for (const st of frontierF) {
        for (let mi = 0; mi < names.length; mi++) {
          const ns = applyPermStr(st, perms[mi]);
          if (nodes++ > nodeCap) return null;
          if (fwd.has(ns)) continue;
          fwd.set(ns, [st, names[mi]]);
          if (bwd.has(ns)) return joinPaths(ns, fwd, bwd, start, goal);
          next.push(ns);
        }
      }
      frontierF = next;
    }
    if (d < capB && frontierB.length > 0) {
      const next: string[] = [];
      for (const st of frontierB) {
        for (let mi = 0; mi < names.length; mi++) {
          const ns = applyPermStr(st, perms[mi]);
          if (nodes++ > nodeCap) return null;
          if (bwd.has(ns)) continue;
          bwd.set(ns, [st, invNames[mi]]);
          if (fwd.has(ns)) return joinPaths(ns, fwd, bwd, start, goal);
          next.push(ns);
        }
      }
      frontierB = next;
    }
  }
  return null;
}

function joinPaths(
  meet: string,
  fwd: Map<string, [string, string] | null>,
  bwd: Map<string, [string, string] | null>,
  start: string,
  goal: string,
): string[] {
  const names: string[] = [];
  let cur = meet;
  while (cur !== start) {
    const e = fwd.get(cur);
    if (!e) break;
    names.unshift(e[1]);
    cur = e[0];
  }
  cur = meet;
  while (cur !== goal) {
    const e = bwd.get(cur);
    if (!e) break;
    names.push(e[1]);
    cur = e[0];
  }
  return names;
}

// --- solver ----------------------------------------------------------------------
export function buildSolver(n: N) {
  const tables = moveTables(n);
  const alphabet = [...tables.keys()];
  const perms = new Map<NMove, Perm>();
  for (const m of alphabet) perms.set(m, Int32Array.from(tables.get(m)!));
  return { alphabet, perms, all: alphabet };
}

type Solver = ReturnType<typeof buildSolver>;

function reduceTo3x3(stickers: string): string {
  const n = Math.round(Math.sqrt(stickers.length / 6));
  const per = n * n;
  const pick = (f: number, r: number, c: number) => stickers[f * per + r * n + c];
  const M = n - 1;
  const mid = Math.floor(M / 2);
  // cubeng's face grids ARE the Kociemba URFDLB layouts (validated at N=3).
  const grid = (f: number) => [
    pick(f, 0, 0), pick(f, 0, mid), pick(f, 0, M),
    pick(f, mid, 0), pick(f, mid, mid), pick(f, mid, M),
    pick(f, M, 0), pick(f, M, mid), pick(f, M, M),
  ].join("");
  return [0, 1, 2, 3, 4, 5].map(grid).join("");
}

import Cube from "cubejs";

function solveReduced(reduced: string): NMove[] {
  const c = Cube.fromString(reduced);
  const sol = c.solve();
  return sol ? (sol.split(" ") as NMove[]) : [];
}

function homeColor(i: number, n: N): string {
  return "URFDLB"[Math.floor(i / (n * n))];
}

export function solveNxN(history: NMove[], n: N): { moves: NMove[]; stages: string[] } {
  const solver = buildSolver(n);
  let stickers = applyNMoves(solvedNCube(n), history).stickers;
  const moves: NMove[] = [];
  const stages: string[] = [];
  const apply = (ms: NMove[], stage: string) => {
    const t0 = Date.now();
    for (const m of ms) stickers = applyPermStr(stickers, solver.perms.get(m)!);
    moves.push(...ms);
    stages.push(`${stage}: ${ms.length} moves in ${Date.now() - t0}ms`);
  };

  const centers = centerIndices(n);
  const centerIdxOf = new Map(centers.map((g, k) => [g, k]));
  const centerMacros = deriveMacros(n, solver, centers, centerIdxOf, true);
  console.error(`[centers] ${centerMacros.length} macros`);

  const centerByName = new Map(centerMacros.map((m, i) => [`#${i}`, m]));
  const applyCenters = (names: string[]) => {
    for (const nm of names) {
      const inv = nm.endsWith("'");
      const base = inv ? nm.slice(0, -1) : nm;
      const macro = centerByName.get(base)!;
      apply(inv ? invertMacroSeq(macro.seq) : macro.seq, "centers");
    }
  };
  let guard = 0;
  for (;;) {
    const wrongs = centers.filter((i) => stickers[i] !== homeColor(i, n));
    if (wrongs.length === 0) break;
    if (guard++ > centers.length * 3) throw new Error("centers: stalled");
    const cIdxOf = new Map(centers.map((g, k) => [g, k]));
    const setAt = (str: string, i: number, ch: string) => str.slice(0, i) + ch + str.slice(i + 1);
    let seq: string[] | null = null;
    for (const caps of [[2, 2], [3, 3], [4, 4]] as const) {
      for (const slot of wrongs) {
        const need = homeColor(slot, n);
        const sources = wrongs.filter((i) => i !== slot && stickers[i] === need);
        for (const src of sources) {
          let goal = centers.map((i) => stickers[i]).join("");
          goal = setAt(goal, cIdxOf.get(slot)!, need);
          goal = setAt(goal, cIdxOf.get(src)!, stickers[slot]);
          const names = centerMacros.map((_, i) => `#${i}` as NMove);
          const perms = centerMacros.map((m) => m.projPerm);
          seq = mitm(centers.map((i) => stickers[i]).join(""), goal, names, perms, caps[0], caps[1], 4_000_000);
          if (seq) break;
        }
        if (seq) break;
      }
      if (seq) break;
    }
    if (!seq) throw new Error("centers: MITM failed");
    applyCenters(seq);
  }

  const wings = wingIndices(n);
  const wingTracked = [...centers, ...wings];
  const wingIdxOf = new Map(wingTracked.map((g, k) => [g, k]));
  const wingMacros = deriveMacros(n, solver, wingTracked, wingIdxOf, false);
  console.error(`[wings] ${wingMacros.length} macros`);

  const wingByName = new Map(wingMacros.map((m, i) => [`#${i}`, m]));
  const applyWings = (names: string[]) => {
    for (const nm of names) {
      const inv = nm.endsWith("'");
      const base = inv ? nm.slice(0, -1) : nm;
      const macro = wingByName.get(base)!;
      apply(inv ? invertMacroSeq(macro.seq) : macro.seq, "wings");
    }
  };
  guard = 0;
  for (;;) {
    const wrongs = wings.filter((i) => stickers[i] !== homeColor(i, n));
    if (wrongs.length === 0) break;
    if (guard++ > wings.length * 3) throw new Error("wings: stalled");
    const setAt = (str: string, i: number, ch: string) => str.slice(0, i) + ch + str.slice(i + 1);
    const proj = wingTracked.map((i) => stickers[i]).join("");
    let seq: string[] | null = null;
    for (const caps of [[2, 2], [3, 3], [4, 4]] as const) {
      for (const slot of wrongs) {
        const need = homeColor(slot, n);
        const sources = wrongs.filter((i) => i !== slot && stickers[i] === need);
        for (const src of sources) {
          let goal = proj;
          goal = setAt(goal, wingIdxOf.get(slot)!, need);
          goal = setAt(goal, wingIdxOf.get(src)!, stickers[slot]);
          const names = wingMacros.map((_, i) => `#${i}` as NMove);
          const perms = wingMacros.map((m) => m.projPerm);
          seq = mitm(proj, goal, names, perms, caps[0], caps[1], 4_000_000);
          if (seq) break;
        }
        if (seq) break;
      }
      if (seq) break;
    }
    if (!seq) throw new Error("wings: MITM failed");
    applyWings(seq);
  }

  const finishMoves = solveReduced(reduceTo3x3(stickers));
  apply(finishMoves, "3x3 finish");

  if (stickers !== solvedNCube(n).stickers || !isNSolved({ n, stickers })) {
    throw new Error("solveNxN: final verification failed");
  }
  return { moves, stages };
}
