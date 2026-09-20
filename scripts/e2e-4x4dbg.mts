const BASE = '/home/khangtd/Workspace/Cabin/0xtrou/rubikjev/src/lib';
const { randomNScramble } = await import(`${BASE}/cubeng.ts`);
const h = randomNScramble(4, 2);
console.log('scramble:', h.join(' '));
const t0 = Date.now();
const ac = new AbortController();
const timer = setTimeout(() => ac.abort(), 60_000);
let moves = 0, done = null;
try {
  const res = await fetch('http://localhost:3000/api/solve', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ history: h, n: 4 }), signal: ac.signal,
  });
  const reader = res.body!.getReader(); const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done: d, value } = await reader.read();
    if (d) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n'); buffer = parts.pop() ?? '';
    for (const part of parts) {
      const ev = part.match(/event: (.*)/)?.[1];
      const data = JSON.parse(part.match(/data: (.*)/)?.[1] ?? '{}');
      if (ev === 'move') { moves++; console.log('move', moves + ':', data.move); }
      if (ev === 'done') done = data;
    }
  }
} catch (e: any) { if (e?.name !== 'AbortError') throw e; }
clearTimeout(timer);
console.log('total:', moves, 'moves | done:', JSON.stringify(done));
process.exit(0);
