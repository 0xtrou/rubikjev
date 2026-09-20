const BASE = '/home/khangtd/Workspace/Cabin/0xtrou/rubikjev/src/lib';
const { solvedNCube, isNSolved, applyNMoves, randomNScramble } = await import(`${BASE}/cubeng.ts`);

async function run(n: 4 | 5, len: number) {
  const h = randomNScramble(n, len);
  const t0 = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 240_000); // 4 min ceiling for the test
  let moves = 0, doneData: any = null, aborted = false;
  try {
    const res = await fetch('http://localhost:3000/api/solve', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ history: h, n }), signal: ac.signal,
    });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n'); buffer = parts.pop() ?? '';
      for (const part of parts) {
        const ev = part.match(/event: (.*)/)?.[1];
        const data = JSON.parse(part.match(/data: (.*)/)?.[1] ?? '{}');
        if (ev === 'move') moves++;
        if (ev === 'done') doneData = data;
      }
    }
  } catch (e: any) {
    aborted = true;
  }
  clearTimeout(timer);
  const solved = doneData?.solved === true;
  console.log(`n=${n} scramble(${len}): ${solved ? '✅ SOLVED' : aborted ? `⏹ test-aborted at 240s` : '❌ ended unsolved'} — ${moves} judged moves in ${((Date.now() - t0) / 1000).toFixed(0)}s`, doneData ? `thinkMs=${doneData.thinkMs}` : '');
}
console.log('=== n=4, 2 turns ==='); await run(4, 2);
console.log('=== n=4, 3 turns ==='); await run(4, 3);
console.log('=== n=5, 2 turns ==='); await run(5, 2);
process.exit(0);
