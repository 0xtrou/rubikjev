<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# SOLVE LOOP — MANDATORY (do not second-guess)

The solve agent loop runs **without artificial limits**:

- **NO time budget. NO max-move cap. NO no-progress early-abort.** Jev judges as
  long as the solve takes — batches of hundreds of moves are expected.
- The **only** thing that may stop a calculation is **the user** (client abort →
  `req.signal` → the loop checks `aborted` each iteration and stops).
- Never re-add safety caps "to be safe", never raise doubts about compute time,
  never abbreviate a solve to save resources. If a solve takes an hour, it
  takes an hour.
- Engine-failure handling is failure handling, not a cap: consecutive hard
  engine errors end a run honestly (`done { solved: false }`) — never fake
  progress to fill the gap.
- Every staged solver (NxN reduction etc.) must respect the same rule: run to
  completion regardless of compute, stop only on user abort or verification
  failure.
