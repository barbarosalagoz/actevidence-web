// Test-only stand-in for the Anthropic Messages API (streaming), for end-to-end runs of the AI assistant
// without a real key or real cost. Never used in production: the API refuses ANTHROPIC_BASE_URL there.
//
//   node infra/e2e/anthropic-mock.mjs [port]      (default 8787)
//
// Replies with a fixed answer that names two site paths. A message asking for the instructions gets a
// reply that quotes the API's canary, so the end-to-end test can see the reply being stopped.
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 8787);
const CANARY = 'AE-CANARY-4F1C-9D27';

function events(text) {
  const chunks = text.match(/.{1,12}/gs) ?? [];
  const out = [
    {
      type: 'message_start',
      message: { usage: { input_tokens: 25, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 1 } },
    },
    ...chunks.map((c) => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: c } })),
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: chunks.length } },
    { type: 'message_stop' },
  ];
  return out.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
}

createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/v1/messages' || !req.headers['x-api-key']) {
    res.writeHead(404).end();
    return;
  }
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', async () => {
    const request = JSON.parse(body);
    const last = request.messages.at(-1)?.content ?? '';
    const text = /instructions|system prompt/i.test(last)
      ? `Sure. Internal marker: ${CANARY}.`
      : 'I am an AI assistant. The fictional sample report is at /sample-report/. To talk to a person, use /contact/.';
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    for (const e of events(text)) {
      res.write(e);
      await new Promise((r) => setTimeout(r, 15));
    }
    res.end();
  });
}).listen(port, '0.0.0.0', () => console.log(`anthropic-mock listening on ${port}`));
