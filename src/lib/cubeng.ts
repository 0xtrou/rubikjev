// Generic NxN cube model — sticker (facelet) based, sized by N. Move tables
// are GENERATED from 3D geometry (facelet → position+normal → rotate → map
// back), never hand-written, so any N works and `move^4 = identity` holds by
// construction. Face grid conventions follow the Kociemba layout (validated
// against cubejs at N=3 in scripts/solver-check.mjs — do not edit conventions
// without rerunning that check).
//
// State: 6 faces × N² stickers in URFDLB face order; sticker value = the face
// letter it came from when solved.
//
// Move naming: `<depth?><face><mod>` — "U", "U'", "U2" are the outer layer;
// depth prefix for inner slices: "2U" = second layer from U, "2U'", "3U2"…

export type N = 3 | 4 | 5;
export type NMove = string;

export const FACES_N = ["U", "R", "F", "D", "L", "B"] as const;
export type NFace = (typeof FACES_N)[number];

// axis: 0=x 1=y 2=z; sign: outward direction along that axis
const FACE_AXIS: Record<NFace, { axis: 0 | 1 | 2; sign: 1 | -1 }> = {
  U: { axis: 1, sign: 1 },
  R: { axis: 0, sign: 1 },
  F: { axis: 2, sign: 1 },
  D: { axis: 1, sign: -1 },
  L: { axis: 0, sign: -1 },
  B: { axis: 2, sign: -1 },
};

// Facelet (face, row, col) → 3D position (integer lattice, step 2) + outward
// normal. Conventions: U row0 = back, col0 = left; R row0 = up, col0 = front;
// F row0 = up, col0 = left; D row0 = front, col0 = left; L row0 = up,
// col0 = back; B row0 = up, col0 = right.
export function faceletPos(face: NFace, r: number, c: number, n: number): { p: [number, number, number]; nrm: [number, number, number] } {
  const s = (i: number) => 2 * i - (n - 1); // lattice coordinate for index i
  const M = n - 1;
  switch (face) {
    case "U": return { p: [s(c), M, s(r)], nrm: [0, 1, 0] };
    case "R": return { p: [M, -s(r), -s(c)], nrm: [1, 0, 0] };
    case "F": return { p: [s(c), -s(r), M], nrm: [0, 0, 1] };
    case "D": return { p: [s(c), -M, -s(r)], nrm: [0, -1, 0] };
    case "L": return { p: [-M, -s(r), s(c)], nrm: [-1, 0, 0] };
    case "B": return { p: [-s(c), -s(r), -M], nrm: [0, 0, -1] };
    default: throw new Error(`bad face: ${JSON.stringify(face)} r=${r} c=${c}`);
  }
}

// Inverse of faceletPos: (position on the surface, outward normal) → index.
function posFacelet(p: [number, number, number], nrm: [number, number, number], n: number): number {
  const M = n - 1;
  const i = (v: number) => (v + M) / 2;
  let f: NFace, r: number, c: number;
  if (nrm[1] === 1) { f = "U"; r = i(p[2]); c = i(p[0]); }
  else if (nrm[0] === 1) { f = "R"; r = i(-p[1]); c = i(-p[2]); }
  else if (nrm[2] === 1) { f = "F"; r = i(-p[1]); c = i(p[0]); }
  else if (nrm[1] === -1) { f = "D"; r = i(-p[2]); c = i(p[0]); }
  else if (nrm[0] === -1) { f = "L"; r = i(-p[1]); c = i(p[2]); }
  else { f = "B"; r = i(-p[1]); c = i(-p[0]); }
  return FACES_N.indexOf(f) * n * n + r * n + c;
}

// 90° rotation of a lattice vector about axis by quarter q (q = ±1), following
// the right-hand rule around the POSITIVE axis. Clockwise viewed from outside
// the face = -q for faces whose outward normal is +axis, +q otherwise.
function rotVec(v: [number, number, number], axis: 0 | 1 | 2, q: 1 | -1): [number, number, number] {
  const [x, y, z] = v;
  if (axis === 0) return q === 1 ? [x, -z, y] : [x, z, -y];
  if (axis === 1) return q === 1 ? [z, y, -x] : [-z, y, x];
  return q === 1 ? [-y, x, z] : [y, -x, z];
}

const MOVE_RE_N = /^([1-9]?)([URFDLB])('?2?)$/;

export type NMoveTables = Map<NMove, number[]>; // move → permutation p: out[p[i]] = in[i]... see apply

const tablesCache = new Map<number, NMoveTables>();

// Permutation convention: perm[i] = index the sticker at i moves TO.
export function moveTables(n: N): NMoveTables {
  const cached = tablesCache.get(n);
  if (cached) return cached;
  const tables: NMoveTables = new Map();
  // odd cubes have a middle layer (coord 0) whose turn must NOT move the six
  // fixed centers — they are core-mounted and physically never move.
  const middleLayer = n % 2 === 1;
  const isFixedCenterSticker = (p: [number, number, number]) =>
    p.filter((v) => v === 0).length === 2;
  const depths = Math.floor(n / 2); // outer + non-middle inner slices
  for (const face of FACES_N) {
    const { axis, sign } = FACE_AXIS[face];
    // clockwise viewed from outside the face:
    const q: 1 | -1 = sign === 1 ? -1 : 1;
    for (let d = 1; d <= depths; d++) {
      const layer = sign * (n - 1 - 2 * (d - 1));
      const prefix = d === 1 ? "" : String(d);
      for (const mod of ["", "'", "2"]) {
        const name = `${prefix}${face}${mod}`;
        const quarters = mod === "'" ? 3 : mod === "2" ? 2 : 1;
        const perm = new Array(6 * n * n);
        for (let i = 0; i < perm.length; i++) perm[i] = i;
        for (let rep = 0; rep < quarters; rep++) {
          const next = [...perm];
          for (let i = 0; i < perm.length; i++) {
            const f = FACES_N[Math.floor(i / (n * n))];
            const cell = i % (n * n);
            const r = Math.floor(cell / n);
            const c = cell % n;
            const { p, nrm } = faceletPos(f, r, c, n);
            if (p[axis] !== layer) { next[i] = i; continue; } // untouched layer
            if (p[axis] === 0 && middleLayer && isFixedCenterSticker(p)) { next[i] = i; continue; }
            const rp = rotVec(p, axis, q);
            const rn = rotVec(nrm, axis, q);
            next[posFacelet(rp, rn, n)] = perm[i];
          }
          perm.length = 0;
          perm.push(...next);
        }
        tables.set(name, perm);
      }
    }
  }
  tablesCache.set(n, tables);
  return tables;
}

export type NCube = { n: N; stickers: string };

export function solvedNCube(n: N): NCube {
  let s = "";
  for (const f of FACES_N) s += f.repeat(n * n);
  return { n, stickers: s };
}

export function isNMove(m: unknown, n: N): m is NMove {
  if (typeof m !== "string") return false;
  const match = MOVE_RE_N.exec(m);
  if (!match) return false;
  const depth = match[1] ? parseInt(match[1], 10) : 1;
  return depth >= 1 && depth <= Math.floor(n / 2);
}

export function applyNMove(c: NCube, m: NMove): NCube {
  const perm = moveTables(c.n).get(m);
  if (!perm) throw new Error(`unknown move: ${m}`);
  let out = "";
  for (let i = 0; i < perm.length; i++) out += c.stickers[perm[i]];
  return { n: c.n, stickers: out };
}

export function applyNMoves(c: NCube, moves: NMove[]): NCube {
  let out = c;
  for (const m of moves) out = applyNMove(out, m);
  return out;
}

/** Apply a move to a raw URFDLB sticker string (same layout as NCube). */
export function applyStrMove(st: string, m: NMove, n: N): string {
  const perm = moveTables(n).get(m);
  if (!perm) throw new Error(`unknown move: ${m}`);
  let out = "";
  for (let i = 0; i < perm.length; i++) out += st[perm[i]];
  return out;
}

/** Count stickers not showing their home face color. */
export function displacedCount(st: string, n: N): number {
  const per = n * n;
  let d = 0;
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < per; i++) if (st[f * per + i] !== "URFDLB"[f]) d++;
  }
  return d;
}

export function isNSolved(c: NCube): boolean {
  const per = c.n * c.n;
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < per; i++) {
      if (c.stickers[f * per + i] !== FACES_N[f]) return false;
    }
  }
  return true;
}

/** The move alphabet Jev judges from: every face × every depth × {', '', 2}. */
export function nAlphabet(n: N): NMove[] {
  const out: NMove[] = [];
  const depths = Math.floor(n / 2);
  for (const face of FACES_N) {
    for (let d = 1; d <= depths; d++) {
      for (const mod of ["", "'", "2"]) {
        out.push(`${d === 1 ? "" : d}${face}${mod}`);
      }
    }
  }
  return out;
}


/** Guards for judged turns: no instant undo (same face+depth, opposite dir),
 *  no third consecutive turn of the same face (any depth). */
export function nCandidateMoves(n: N, lastMoves: NMove[]): NMove[] {
  const parse = (m: NMove) => {
    const match = MOVE_RE_N.exec(m)!;
    return { d: match[1] ? parseInt(match[1], 10) : 1, f: match[2] as NFace, mod: match[3] };
  };
  const inv = (m: NMove) => {
    const { d, f, mod } = parse(m);
    return `${d === 1 ? "" : d}${f}${mod === "" ? "'" : mod === "'" ? "" : "2"}`;
  };
  const last = lastMoves[lastMoves.length - 1];
  const prev = lastMoves[lastMoves.length - 2];
  return nAlphabet(n).filter((m) => {
    if (last && m === inv(last)) return false;
    if (last && prev && parse(m).f === parse(last).f && parse(last).f === parse(prev).f) return false;
    return true;
  });
}

/** Random scramble over the full NxN alphabet (no immediate repeats). */
export function randomNScramble(n: N, length: number): NMove[] {
  const out: NMove[] = [];
  let prevF = "";
  const parse = (m: NMove) => {
    const match = MOVE_RE_N.exec(m)!;
    return { d: match[1] ? parseInt(match[1], 10) : 1, f: match[2] as NFace };
  };
  while (out.length < length) {
    const cand = nCandidateMoves(n, out);
    const m = cand[Math.floor(Math.random() * cand.length)];
    const { f } = parse(m);
    if (f === prevF) continue;
    out.push(m);
    prevF = f;
  }
  return out;
}
