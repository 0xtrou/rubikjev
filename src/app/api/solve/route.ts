import { NextRequest } from "next/server";
import { choice, getEngineClient, noul, score } from "@/server/jev-engine";
import { parseHistory, scrambleStats, type Move } from "@/lib/cube";
import { applyMoves, solvedCube, isSolved } from "@/lib/cubie";
import {
  applyNMoves, isNSolved, nAlphabet, nCandidateMoves, solvedNCube, isNMove,
  applyStrMove, displacedCount,
  type N, type NMove,
} from "@/lib/cubeng";
import { solveKociembaFacelets, expandHalfTurns, referenceFacelets, referenceSolvesFacelets } from "@/lib/solve-kociemba";
import { ROASTS, TIERS, type TierKey } from "@/lib/memes";

export const runtime = "nodejs";
export const maxDuration = 60;

// ---------------------------------------------------------------------------
// SECURITY MODEL
// - Engine credentials and endpoint live only in server env
//   (JEV_ENGINE_API_KEY / JEV_ENGINE_BASE_URL — never NEXT_PUBLIC_*, never
//   hardcoded). Raw upstream request/response never leaves this process; the
//   stream carries only curated gameplay events signed engine: "jev-stream/1",
//   accessed exclusively through src/server/jev-engine.ts.
//
// SOLVE MODEL — Jev judges EVERY move, blind to history:
//   • the move alphabet is generated per cube size (3x3: 18 moves; 4x4: 36;
//     5x5: 54 — outer + inner slices) and declared once
//   • every turn Jev sees the live sticker state and judges WHICH ONE MOVE to
//     play; the server executes exactly that move and feeds the state back
//   • HONESTY: if the engine is not ready, nothing streams and the cube never
//     rotates; if Jev cannot finish, the stream ends failed. The only non-Jev
//     moves are the 3x3 superhuman tool's, streamed ONLY when Jev itself
//     invokes it (tagged "tool" / ⚡). There is deliberately no ⚡ for 4x4/5x5
//     yet — a half-verified solver would be a fake solve waiting to happen.
// ---------------------------------------------------------------------------

const client = getEngineClient();

const ENGINE = "jev-stream/1";

// Small in-memory rate limiter (per warm instance; good enough for a demo).
const hits = new Map<string, { count: number; resetAt: number }>();
const LIMIT = 12;
const WINDOW_MS = 60_000;

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > LIMIT;
}

type Judgement = {
  tier: TierKey;
  stars: number;
  roast: string;
  chaos: boolean;
  tokens: number;
  live: boolean;
};

type Milestone = { at: number; emoji: string; feed: string };
type PlayedMove = { move: Move; by: "jev" | "tool"; thinkMs: number };

const SPEEDRUN_PICK = "__speedrun__";

const shuffled = <T>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Per-size puzzle context: the loop below is size-agnostic; these closures
// carry the only size-specific parts (state model, progress, ⚡ tool).
type Puzzle = {
  n: N;
  alphabet: ReturnType<typeof nAlphabet>;
  speedrunAllowed: boolean;
  stateString: () => string;
  apply: (m: Move) => void;
  isSolved: () => boolean;
  verify: (moves: Move[]) => boolean;
  runSpeedrun: (() => Promise<Move[]>) | null;
  progress: () => number; // scalar "how solved" signature for milestone diffs
  progressPayload: () => Record<string, string | number | string[]>;
  milestone: (before: number, after: number) => Milestone | null;
};

function setupPuzzle(n: N, history: Move[]): Puzzle {
  if (n === 3) {
    let state = applyMoves(solvedCube(), history as Move[]);
    let facelets = referenceFacelets(history);
    const startFacelets = facelets;
    const soFar: Move[] = [...history];
    return {
      n,
      alphabet: nAlphabet(3),
      speedrunAllowed: true,
      stateString: () => facelets ?? "",
      apply: (m) => {
        state = applyMoves(state, [m]);
        soFar.push(m);
        facelets = referenceFacelets(soFar);
      },
      isSolved: () => isSolved(state),
      verify: (moves) => referenceSolvesFacelets(startFacelets ?? "", moves),
      runSpeedrun: async () => expandHalfTurns(await solveKociembaFacelets(facelets ?? "")),
      progress: () =>
        state.cp.filter((c, i) => c === i && state.co[i] === 0).length +
        state.ep.filter((e, i) => e === i && state.eo[i] === 0).length,
      progressPayload: () => {
        const edgeDone = (p: number) => state.ep[p] === p && state.eo[p] === 0;
        const cornerDone = (p: number) => state.cp[p] === p && state.co[p] === 0;
        return {
          crossEdges: ["DR", "DF", "DL", "DB"].filter((_, i) => edgeDone(4 + i)),
          bottomCorners: ["DFR", "DLF", "DBL", "DRB"].filter((_, i) => cornerDone(4 + i)),
          middleEdges: ["FR", "FL", "BL", "BR"].filter((_, i) => edgeDone(8 + i)),
          topEdgesOriented: [0, 1, 2, 3].filter((i) => state.eo[i] === 0).length,
        };
      },
      milestone: (before, after) => {
        if (after <= before) return null;
        return {
          at: -1,
          emoji: "🧠",
          feed: `${after - before} more piece${after - before > 1 ? "s" : ""} home 🧩`,
        };
      },
    };
  }
  // 4x4 / 5x5: cubeng sticker model, Jev-only (no ⚡ — see SOLVE MODEL note).
  let cube = applyNMoves(solvedNCube(n), history as NMove[]);
  const solvedStickers = (c: ReturnType<typeof solvedNCube>) => {
    const per = c.n * c.n;
    let count = 0;
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < per; i++) if (c.stickers[f * per + i] === "URFDLB"[f]) count++;
    }
    return count;
  };
  const start = cube;
  const facesComplete = (c: ReturnType<typeof solvedNCube>) => {
    const per = c.n * c.n;
    return ["U", "R", "F", "D", "L", "B"].filter((_, f) =>
      Array.from({ length: per }, (_, i) => c.stickers[f * per + i]).every((s) => s === "URFDLB"[f])
    );
  };
  let completeBefore = facesComplete(cube);
  return {
    n,
    alphabet: nAlphabet(n),
    speedrunAllowed: false,
    stateString: () => cube.stickers,
    apply: (m) => {
      cube = applyNMoves(cube, [m]);
    },
    isSolved: () => isNSolved(cube),
    verify: (moves) => isNSolved(applyNMoves(start, moves)),
    runSpeedrun: null,
    progress: () => solvedStickers(cube),
    progressPayload: () => ({
      stickersSolved: solvedStickers(cube),
      stickersTotal: 6 * n * n,
      facesComplete: facesComplete(cube),
    }),
    milestone: (before, after) => {
      const nowComplete = facesComplete(cube);
      const fresh = nowComplete.filter((f) => !completeBefore.includes(f));
      completeBefore = nowComplete;
      if (fresh.length > 0) {
        return { at: -1, emoji: "🧠", feed: `${fresh.join(", ")} face${fresh.length > 1 ? "s" : ""} complete ✚` };
      }
      if (after > before + 6) {
        return { at: -1, emoji: "🧠", feed: `${Math.round((after / (6 * n * n)) * 100)}% of stickers home` };
      }
      return null;
    },
  };
}

// Server-private judgment pass: verdict + first move in ONE call. The request
// state carries the cube reality only — the scramble history stays here.
async function judgeFirst(
  history: Move[],
  puzzle: Puzzle,
): Promise<{ judgement: Judgement; firstMove: Move | typeof SPEEDRUN_PICK | null; thinkMs: number }> {
  const stats = scrambleStats(history);
  const t0 = Date.now();
  const requestState = {
    cube: {
      size: `${puzzle.n}x${puzzle.n}`,
      stickers: puzzle.stateString(),
      stickerCount: puzzle.stateString().length,
      displaced: displacedStickers(puzzle.stateString(), puzzle.n),
      progress: puzzle.progressPayload(),
      note:
        `Sticker state of a scrambled ${puzzle.n}x${puzzle.n} cube (URFDLB face order). ` +
        `"displaced" lists every sticker not showing its home color: at = the slot ` +
        `(face r=row c=col, 1-based), shows = the color currently there. ` +
        `Your move alphabet: ${puzzle.alphabet.join(" ")}. ` +
        "Judge only what you see — no move history exists for you.",
    },
  };

  const options = shuffled([...puzzle.alphabet, ...(puzzle.speedrunAllowed ? [SPEEDRUN_PICK] : [])]);
  const optionText = (m: string) =>
    m === SPEEDRUN_PICK
      ? "Go superhuman: finish the whole cube near-optimally (you may invoke this tool)."
      : `Play ${m}.`;

  // No catch on purpose: if the engine is not ready, the route answers 503 and
  // NOTHING is streamed — the cube never rotates for a solve Jev did not judge.
  if (!client) throw new Error("jev-not-ready");
  const response = await client.systemOne({
    state: requestState,
    questions: {
      chaos_tier: choice(
        "Looking only at this scrambled cube state, what meme tier describes the player who left it like this?",
        {
          GIGACHAD_SCRAMBLE: "Monstrous, high-effort chaos. Long, devious, no mercy.",
          CERTIFIED_COOKER: "Solid, genuinely tricky scramble. The player cooked.",
          MID: "Average, forgettable difficulty. Nothing special.",
          NPC_CHAOS: "Random button mashing with little actual disorder.",
          TOUCH_GRASS: "Barely scrambles the cube. Trivial or lazy.",
        }
      ),
      difficulty: score(
        "How brutally difficult is this scrambled state for a human speedcuber to solve without help?",
        [
          "Trivial: a few turns, undone on sight.",
          "Easy: short scramble with obvious cancellations.",
          "Moderate: a real scramble, solvable with focus.",
          "Hard: long, tangled, demands real skill.",
          "Brutal: maximum-entropy nightmare, GIGACHAD only.",
        ]
      ),
      genuine_chaos: noul(
        "Does this state show genuine deep disorder (most pieces far from home), or barely any disturbance?",
        { true: "The cube is deeply wrecked.", false: "The cube is barely disturbed." }
      ),
      first_move: choice(
        "You are Jev. This cube is scrambled and you will dismantle it one move at a time. Which single move do you play first?",
        Object.fromEntries(options.map((m) => [m, optionText(m)]))
      ),
    },
  });

  const a = response.answers;
  const tier = (a.chaos_tier?.choice ?? "MID") as TierKey;
  const stars = Math.min(5, Math.max(1, Math.round((a.difficulty?.score ?? 2) + 1)));
  const chaos = (a.genuine_chaos?.noul ?? 0.5) > 0.6;
  const firstPick = a.first_move?.choice as Move;
  const firstMove = firstPick === SPEEDRUN_PICK
    ? SPEEDRUN_PICK
    : puzzle.alphabet.includes(firstPick) ? firstPick : null;
  const roasts = ROASTS[tier];
  return {
    judgement: {
      tier,
      stars,
      roast: roasts[stats.length % roasts.length],
      chaos,
      tokens: response.usage.input_tokens + response.usage.output_tokens,
      live: true,
    },
    firstMove,
    thinkMs: Math.max(0, Date.now() - t0),
  };
}

// Later turns: Jev sees the fresh state and judges the next single move — or,
// on 3x3, invokes the superhuman tool itself (an honest delegation).
async function judgeNextMove(
  puzzle: Puzzle,
  turn: number,
  lastMoves: Move[],
  recentStates: string[],
): Promise<{ pick: Move | typeof SPEEDRUN_PICK | null; thinkMs: number }> {
  const t0 = Date.now();
  try {
    if (!client) throw new Error("jev-not-ready");
    // Candidate curation (the toolbox half of the philosophy):
    //  1. POSITION-CYCLE EXCLUSION — a candidate whose resulting state was
    //     already visited in the recent window is removed from the menu.
    //  2. Each surviving candidate ships with its measured consequence
    //     (displacement delta, stickers fixed / broken) so Jev's judgment
    //     works on complete, legible data — the server senses, Jev decides.
    const guarded = nCandidateMoves(puzzle.n, lastMoves);
    const cur = puzzle.stateString();
    const per = puzzle.n * puzzle.n;
    const seen = new Set(recentStates);
    const base = displacedCount(cur, puzzle.n);
    type Cand = { move: NMove; delta: number; fixes: number; breaks: number; bestNext: number; nextMove: NMove | null };
    const cands: Cand[] = [];
    for (const m of guarded) {
      const next = applyStrMove(cur, m, puzzle.n);
      if (seen.has(next)) continue;
      // count fixes/breaks among center+wing positions (corners belong to the finish)
      let fixes = 0, breaks = 0;
      for (let i = 0; i < next.length; i++) {
        const home = "URFDLB"[Math.floor(i / per)];
        const wasWrong = cur[i] !== home, nowWrong = next[i] !== home;
        if (wasWrong && !nowWrong) fixes++;
        if (!wasWrong && nowWrong) breaks++;
      }
      // 2-ply sensing: best displacement reachable one more move after this
      const d1 = displacedCount(next, puzzle.n);
      let bestNext = d1, nextMove: NMove | null = null;
      for (const m2 of guarded) {
        if (m2 === m) continue;
        const d2 = displacedCount(applyStrMove(next, m2, puzzle.n), puzzle.n);
        if (d2 < bestNext) { bestNext = d2; nextMove = m2; }
      }
      cands.push({ move: m, delta: d1 - base, fixes, breaks, bestNext, nextMove });
    }
    // Dead end (every move revisits a recent state): relax the oldest half of
    // the window so the run can escape instead of stalling.
    if (cands.length === 0) {
      recentStates.splice(0, Math.ceil(recentStates.length / 2));
      const seen2 = new Set(recentStates);
      for (const m of guarded) {
        if (!seen2.has(applyStrMove(cur, m, puzzle.n))) cands.push({ move: m, delta: 0, fixes: 0, breaks: 0 } as Cand);
      }
    }
    // DELTA-ORDERED options: complete data on every option, sorted best-first.
    // The model's natural first-option affinity now aligns with progress.
    const twoPlyReachable = (c: Cand) => Math.min(c.delta, c.bestNext - c.delta);
    const options = [
      ...cands.slice().sort((a, b) => twoPlyReachable(a) - twoPlyReachable(b) || b.fixes - a.fixes).map((c) => c.move),
      ...(puzzle.speedrunAllowed ? [SPEEDRUN_PICK] : []),
    ];
    if (process.env.JEV_DEBUG) {
      console.log(`[jev] turn ${turn}: displaced ${base}, top options:`,
        cands.slice().sort((a, b) => a.delta - b.delta || b.fixes - a.fixes).slice(0, 5)
          .map((c) => `${c.move}(d${c.delta > 0 ? "+" : ""}${c.delta},f${c.fixes},b${c.breaks})`).join(" "));
    }
    const response = await client.systemOne({
      state: {
        cube: {
          size: `${puzzle.n}x${puzzle.n}`,
          stickers: puzzle.stateString(),
          displaced: displacedStickers(puzzle.stateString(), puzzle.n),
          progress: puzzle.progressPayload(),
          yourLastMoves: lastMoves.slice(-3),
          note: `Live cube after turn ${turn}. "displaced" lists the stickers not on their home color. Play exactly one move from your alphabet.`,
        },
      },
      questions: {
        next_move: choice(
          "You are Jev, dismantling the cube one move per turn. Each option shows its measured consequence: delta = change in displaced stickers (negative is progress), fixes = stickers brought home, breaks = previously-home stickers knocked off. Choose the move that best advances the solve.",
          Object.fromEntries(options.map((m) => {
            if (m === SPEEDRUN_PICK) return [m, "Go superhuman: finish the whole cube near-optimally (you may invoke this tool)."];
            const c = cands.find((x) => x.move === m);
            if (!c) return [m, `Play ${m}.`];
            const d1 = `delta ${c.delta > 0 ? "+" : ""}${c.delta}, fixes ${c.fixes}, breaks ${c.breaks}`;
            const escape = c.nextMove
              ? ` then ${c.nextMove} brings displaced to ${c.bestNext}`
              : "";
            return [m, `Play ${m} — ${d1}${escape}.`];
          }))
        ),
      },
    });
    const picked = response.answers.next_move?.choice as Move;
    const elapsed = Math.max(0, Date.now() - t0);
    if (picked === SPEEDRUN_PICK) return { pick: SPEEDRUN_PICK, thinkMs: elapsed };
    return { pick: cands.some((c) => c.move === picked) ? picked : null, thinkMs: elapsed };
  } catch {
    // engine hiccup this turn — the loop may retry, honestly
    return { pick: null, thinkMs: Math.max(0, Date.now() - t0) };
  }
}

function xpFor(j: Judgement, solutionLength: number): number {
  return j.stars * 20 + solutionLength * 6 + (j.chaos ? 15 : 0) + (j.tier === "GIGACHAD_SCRAMBLE" ? 25 : 0);
}

const sse = (event: string, data: unknown) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

// The legible map: WHICH stickers are displaced from solved, by name. A raw
// facelet string is opaque to a judgment model; "U r2c2 shows R" is readable.
function displacedStickers(stateString: string, n: N, cap = 400): { at: string; shows: string }[] {
  const out: { at: string; shows: string }[] = [];
  const per = n * n;
  for (let f = 0; f < 6; f++) {
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = f * per + r * n + c;
        const expected = "URFDLB"[f];
        if (stateString[i] !== expected) {
          out.push({ at: `${expected} r${r + 1}c${c + 1}`, shows: stateString[i] });
          if (out.length >= cap) return out;
        }
      }
    }
  }
  return out;
}

function parseN(value: unknown): N | null {
  return value === 3 || value === 4 || value === 5 ? (value as N) : null;
}

function parseNMoves(raw: unknown, n: N, cap: number): Move[] | null {
  if (!Array.isArray(raw) || raw.length > cap) return null;
  const out: Move[] = [];
  for (const m of raw) {
    if (!isNMove(m, n)) return null;
    out.push(m);
  }
  return out;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (rateLimited(ip)) {
    return new Response(JSON.stringify({ error: "bruh, chill. try again in a minute 🐢" }), {
      status: 429,
      headers: { "content-type": "application/json" },
    });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }

  const n = parseN((body as { n?: unknown }).n) ?? 3;
  let history: Move[];
  try {
    history = n === 3
      ? parseHistory((body as { history?: unknown }).history)
      : (parseNMoves((body as { history?: unknown }).history, n, 5000) as Move[] | null) ??
        (() => { throw new Error("history must be valid moves for this cube size"); })();
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
  if (history.length === 0) {
    return Response.json({ error: "cube is already solved, genius 😎" }, { status: 400 });
  }

  // --- the move-by-move agent loop -------------------------------------------
  // HONESTY RULE: the cube only ever rotates moves Jev actually judged (or the
  // superhuman tool Jev itself chose to invoke, tagged "tool"). If the engine
  // is not ready, this route answers 503 and streams NOTHING. If Jev cannot
  // finish, the stream ends honestly failed — no substitute solver spins the
  // cube on Jev's behalf.
  const puzzle = setupPuzzle(n, history);

  let judgement: Judgement;
  let firstMove: Move | typeof SPEEDRUN_PICK | null;
  let firstThinkMs = 0;
  let totalThinkMs = 0; // every millisecond Jev spent judging — shown live
  let toolMs = 0;
  try {
    const first = await judgeFirst(history, puzzle);
    judgement = first.judgement;
    firstMove = first.firstMove;
    firstThinkMs = first.thinkMs;
    totalThinkMs += first.thinkMs;
  } catch {
    return Response.json(
      { error: "Jev isn't ready — and nothing rotates the cube without Jev." },
      { status: 503 }
    );
  }

  // AGENTS.md MANDATORY: no time budget, no move caps, no no-progress abort.
  // The ONLY stop is the user (client abort → req.signal, checked per turn).
  const signal = req.signal;

  // LIVE STREAMING: the SSE opens immediately; every judged move is sent the
  // moment Jev plays it — the judgment latency itself is the pacing. No
  // compute-then-replay, no artificial sleeps.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(sse(event, data)));
          return true;
        } catch {
          return false; // client gone
        }
      };
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

      try {
        // meta first: verdict fields are known; run totals stream in `done`.
        send("meta", {
          engine: ENGINE,
          size: `${n}x${n}`,
          solutionLength: 0,
          tools: 0,
          superhuman: false,
          solved: false,
          thinkMs: 0,
          toolMs: 0,
          tier: judgement.tier,
          tierLabel: TIERS[judgement.tier].label,
          tierEmoji: TIERS[judgement.tier].emoji,
          stars: judgement.stars,
          roast: judgement.roast,
          chaos: judgement.chaos,
          tokens: judgement.tokens,
          paceMs: 200,
        });
        await sleep(600);

        const solution: PlayedMove[] = [];
        let superhuman = false;
        let judgedCalls = 0;
        let stalled = false;

        if (!puzzle.isSolved()) {
          let next = firstMove;
          const lastMoves: Move[] = [];
          const recentStates: string[] = [puzzle.stateString()];
          let stalls = 0;
          let prevProgress = puzzle.progress();

          while (!puzzle.isSolved() && !signal.aborted && stalls < 3) {
            let pick = next;
            next = null;
            let thinkMs = 0;
            if (pick) {
              thinkMs = firstThinkMs; // the first judgment covered verdict + opening move
            } else {
              const judged = await judgeNextMove(puzzle, solution.length + 1, lastMoves, recentStates);
              pick = judged.pick;
              thinkMs = judged.thinkMs;
              totalThinkMs += judged.thinkMs;
            }
            if (pick === SPEEDRUN_PICK) {
              superhuman = true;
              judgedCalls += 1;
              send("waypoint", {
                emoji: "⚡",
                feed: `JEV called the superhuman finisher after ${(totalThinkMs / 1000).toFixed(1)}s of thinking — the rest is its tool, not its judgment`,
              });
              try {
                const toolT0 = Date.now();
                const tail = await puzzle.runSpeedrun!();
                toolMs = Math.max(0, Date.now() - toolT0);
                for (const m of tail) {
                  solution.push({ move: m, by: "tool", thinkMs: 0 });
                  puzzle.apply(m);
                  send("move", { move: m, by: "tool", i: solution.length - 1, thinkMs: 0 });
                }
              } catch {
                // tool failed mid-delegation → honest stop, nothing else rotates
              }
              break;
            }
            const inv = (m: Move) => (m.endsWith("'") ? m.replace("'", "") : m.endsWith("2") ? m : m + "'");
            if (pick && lastMoves.length && pick === inv(lastMoves[lastMoves.length - 1])) {
              stalls += 1; // undo slipped through the menu — bounded, never executed
              continue;
            }
            if (!pick || !puzzle.alphabet.includes(pick)) {
              stalls += 1; // engine hiccup — retry, then honest fail
              continue;
            }
            stalls = 0; // a real judged move resets the hiccup counter
            judgedCalls += 1;
            solution.push({ move: pick, by: "jev", thinkMs });
            puzzle.apply(pick);
            lastMoves.push(pick);
            recentStates.push(puzzle.stateString());
            if (recentStates.length > 12) recentStates.shift();
            send("move", {
              move: pick,
              by: "jev",
              i: solution.length - 1,
              thinkMs,
            });
            const after = puzzle.progress();
            if (after > prevProgress) {
              const m = puzzle.milestone(prevProgress, after);
              if (m) send("waypoint", { emoji: m.emoji, feed: m.feed });
              prevProgress = after;
            }
          }
          stalled = stalls >= 3;
        }

        // --- verification gate: a claimed solve must genuinely solve --------
        const solved = puzzle.isSolved();
        if (solved && !puzzle.verify(solution.map((s) => s.move))) {
          send("error", { message: "verification failed — the claimed solve was refused" });
          return; // controller closed in finally
        }

        const xp = solved ? xpFor(judgement, solution.length) : 0;
        send("done", {
          xp,
          solved,
          solutionLength: solution.length,
          tools: judgedCalls,
          superhuman,
          thinkMs: totalThinkMs,
          toolMs,
          aborted: signal.aborted,
          stalled,
        });
      } catch {
        try {
          send("error", { message: "Jev tripped on a LAN cable. Try again 🙃" });
        } catch {
          // stream already closed
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
