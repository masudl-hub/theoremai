/**
 * Claude's Messages API, as strict as the real one about thinking: it signs each reply and each
 * summary, and refuses a body whose thinking is not behind what it was written after.
 */
import { keySorted } from '../../src/kernel/json.ts';

export type Block = Record<string, unknown>;
interface Body {
  model: string;
  system?: unknown;
  tools?: unknown;
  messages: { role: string; content: Block[] }[];
  compaction?: { type: string; instructions: string };
}
interface Reply {
  text?: string;
  calls?: [name: string, input: Block][];
}

/** What each summary the API wrote stands for, by its signature. */
const summarized = new Map<unknown, Body['messages']>();

/** The messages a body stands for: a summary the API wrote is the messages it was written from. */
function meant(messages: Body['messages']): Body['messages'] {
  return messages.flatMap((message) => {
    const from = summarized.get(message.content[0]?.signature);
    if (!from) return [message];
    // why: the API joins a closing tool result to the next question, so no thinking after it fits.
    return from.at(-1)?.role === 'user' ? [...from, { role: 'joined', content: [] }] : from;
  });
}

/** A signature as the API's holds: good only behind the same system, tools and messages. */
async function signatureOf(body: Body, before: number): Promise<string> {
  const { model, system, tools, messages } = body;
  const seen = keySorted({ model, system, tools, messages: meant(messages.slice(0, before)) });
  const bytes = new TextEncoder().encode(JSON.stringify(seen));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** What the API would refuse in a body, or nothing. */
async function refusalOf(body: Body): Promise<string | undefined> {
  for (const [index, message] of body.messages.entries()) {
    const calls = message.content.filter((block) => block.type === 'tool_use');
    const results = body.messages[index + 1]?.content.map((block) => block.tool_use_id) ?? [];
    if (calls.some((call) => !results.includes(call.id))) return 'a tool_use has no tool_result';
    for (const block of message.content) {
      if (block.type === 'compaction' && !summarized.has(block.signature)) return 'not a summary';
      if (block.type === 'thinking' && block.signature !== (await signatureOf(body, index)))
        return `messages.${index}: thinking is not behind what it was written after`;
    }
  }
  return undefined;
}

/** The API's own summary: one signed block, whole as it opens. */
function summaryRows(body: Body, id: number): Block[] {
  const signature = `summary-${id}-${crypto.randomUUID()}`;
  summarized.set(signature, meant(body.messages));
  const content_block = {
    type: 'compaction',
    content: 'So far.',
    encrypted_content: null,
    signature,
  };
  const iterations = [{ type: 'compaction', input_tokens: 90, output_tokens: 7 }];
  return [
    { type: 'message_start', message: { id: `msg_${id}`, model: body.model, usage: {} } },
    { type: 'content_block_start', index: 0, content_block },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'compaction' }, usage: { iterations } },
    { type: 'message_stop' },
  ];
}

/** A summary call that ended some other way: a 200 with nothing in it, as the API answers. */
function emptyRows(body: Body, id: number, stop_reason: string): Block[] {
  const iterations = [{ type: 'compaction', input_tokens: 90, output_tokens: 7 }];
  return [
    { type: 'message_start', message: { id: `msg_${id}`, model: body.model, usage: {} } },
    { type: 'message_delta', delta: { stop_reason }, usage: { iterations } },
    { type: 'message_stop' },
  ];
}

async function replyRows(body: Body, reply: Reply, id: number): Promise<Block[]> {
  const blocks: [open: Block, ...deltas: Block[]][] = [
    [
      { type: 'thinking', thinking: '', signature: '' },
      { type: 'thinking_delta', thinking: 'Hm.' },
      { type: 'signature_delta', signature: await signatureOf(body, body.messages.length) },
    ],
  ];
  if (reply.text)
    blocks.push([
      { type: 'text', text: '' },
      { type: 'text_delta', text: reply.text },
    ]);
  for (const [name, input] of reply.calls ?? [])
    blocks.push([
      { type: 'tool_use', id: `toolu_${id}_${blocks.length}`, name, input: {} },
      { type: 'input_json_delta', partial_json: JSON.stringify(input) },
    ]);
  return [
    { type: 'message_start', message: { id: `msg_${id}`, model: body.model, usage: {} } },
    ...blocks.flatMap(([content_block, ...deltas], index) => [
      { type: 'content_block_start', index, content_block },
      ...deltas.map((delta) => ({ type: 'content_block_delta', index, delta })),
      { type: 'content_block_stop', index },
    ]),
    { type: 'message_delta', delta: { stop_reason: reply.calls ? 'tool_use' : 'end_turn' } },
    { type: 'message_stop' },
  ];
}

/** The API behind a `fetch`: it gives `replies` in turn, and `fails` is how its summaries end. */
function strictAnthropic(replies: Reply[], fails?: 'refused' | 'tool_use') {
  const bodies: Body[] = [];
  const summaries: Body[] = [];
  let answered = 0;
  const send: typeof fetch = async (_input, init) => {
    const body: Body = JSON.parse(String(init?.body));
    const beta = new Headers(init?.headers).get('anthropic-beta');
    const summary =
      body.compaction ?? body.messages.some(({ content }) => content[0]?.type === 'compaction');
    const refusal =
      summary && beta !== 'compact-2026-09-04'
        ? 'compaction needs its beta'
        : body.compaction && fails === 'refused'
          ? 'no summary today'
          : await refusalOf(body);
    if (refusal)
      return Response.json(
        { type: 'error', error: { type: 'invalid_request_error', message: refusal } },
        { status: 400 },
      );
    const id = bodies.length + summaries.length;
    const rows = body.compaction
      ? fails
        ? emptyRows(body, id, fails)
        : summaryRows(body, id)
      : await replyRows(body, replies[answered++] ?? { text: 'Ok.' }, id);
    (body.compaction ? summaries : bodies).push(body);
    return new Response(rows.map((row) => `data: ${JSON.stringify(row)}\n\n`).join(''), {
      headers: { 'content-type': 'text/event-stream' },
    });
  };
  return { bodies, summaries, send };
}

/** A reply's words that Claude did not write: what closes an answer given through the answer tool. */
const closes = ({ content }: Body['messages'][number]) => content[0]?.text === 'Done.';

/** How many replies of the last body went back with their thinking, and how many went back. */
function thinkingOf(bodies: Body[]): [kept: number, replies: number] {
  const replies =
    bodies.at(-1)?.messages.filter((message) => message.role === 'assistant' && !closes(message)) ??
    [];
  const kept = replies.filter((reply) => reply.content.some((block) => block.type === 'thinking'));
  return [kept.length, replies.length];
}

export { type Body, type Reply, strictAnthropic, thinkingOf };
