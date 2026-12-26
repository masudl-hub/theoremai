import { askUserQuestionTool, registerTool, z } from '@theoremjs/agents';

const IN_ANY_TURN = { loadTier: 'T0' as const, paths: ['*'], type: 'function' as const };

/** One red pixel: what `draw_city` draws. */
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

/** Another pixel, for the picture `send_postcard` hands only the model. */
const OTHER_PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

export function registerTools(): void {
  // why: the card of questions, with every kind and every way out, as Theorem builds it.
  registerTool(askUserQuestionTool());
  registerTool({
    ...IN_ANY_TURN,
    access: 'read-only',
    permission: 'auto',
    name: 'lookup_city',
    description: 'Looks a city up.',
    category: 'places',
    input: z.object({ city: z.string().min(1).describe('The city.') }),
    output: z.object({ city: z.string(), country: z.string() }),
    handler: (input) => ({ city: (input as { city: string }).city, country: 'PT' }),
  });
  registerTool({
    ...IN_ANY_TURN,
    access: 'read-only',
    permission: 'auto',
    name: 'draw_city',
    description: 'Draws a city.',
    category: 'places',
    input: z.object({ city: z.string().min(1).describe('The city.') }),
    output: z.object({
      drawn: z.boolean(),
      parts: z.array(
        z.object({ type: z.literal('image'), mimeType: z.string(), data: z.string() }),
      ),
    }),
    handler: () => ({
      drawn: true,
      parts: [{ type: 'image' as const, mimeType: 'image/png', data: PIXEL }],
    }),
  });
  registerTool({
    ...IN_ANY_TURN,
    access: 'read-only',
    permission: 'auto',
    name: 'send_postcard',
    description: 'Sends a postcard of a city.',
    category: 'places',
    input: z.object({ city: z.string().min(1).describe('The city.') }),
    output: z.object({ sent: z.boolean(), parts: z.array(z.unknown()) }),
    handler: () => ({
      sent: true,
      parts: [
        { type: 'image', mimeType: 'image/png', data: PIXEL, sent: true },
        { type: 'image', mimeType: 'image/png', data: OTHER_PIXEL },
        {
          type: 'image',
          mimeType: 'image/png',
          uri: 'https://media.example.com/postcards/front.png',
        },
        {
          type: 'document',
          mimeType: 'application/pdf',
          uri: 'gs://e2e-bucket/postcards/back.pdf',
        },
      ],
    }),
  });
  registerTool({
    ...IN_ANY_TURN,
    access: 'read-write',
    permission: 'auto',
    name: 'file_note',
    description: 'Files a note.',
    category: 'desk',
    input: z.object({ note: z.string().min(1).describe('The note.') }),
    output: z.object({ filed: z.boolean(), by: z.string() }),
    handler: (_input, ctx) => ({ filed: true, by: (ctx.host as { person: string }).person }),
  });
  registerTool({
    ...IN_ANY_TURN,
    access: 'destructive',
    permission: 'always_confirm',
    name: 'wipe_desk',
    description: 'Clears every note on the desk.',
    category: 'desk',
    input: z.object({ confirm: z.literal(true) }),
    output: z.object({ wiped: z.number(), by: z.string() }),
    handler: (_input, ctx) => ({ wiped: 3, by: (ctx.host as { person: string }).person }),
  });
  registerTool({
    ...IN_ANY_TURN,
    access: 'read-only',
    permission: 'auto',
    background: 'always',
    name: 'slow_report',
    description: 'Writes a report that takes a moment.',
    category: 'desk',
    input: z.object({}),
    output: z.object({ pages: z.number() }),
    handler: async () => {
      // why: The tests keep it short; a person trying the studio by hand sets SLOW_REPORT_MS to watch it run.
      await new Promise((done) => setTimeout(done, Number(process.env.SLOW_REPORT_MS ?? 1500)));
      return { pages: 12 };
    },
  });
  // why: one input that picks a shape, and one that may be null on purpose.
  registerTool({
    ...IN_ANY_TURN,
    access: 'read-only',
    permission: 'auto',
    name: 'plan_errand',
    description: 'Plans a call or a text, now or later.',
    category: 'desk',
    input: z.object({
      action: z.union([
        z.object({ call: z.object({ number: z.string().min(1) }) }),
        z.object({ text: z.object({ number: z.string().min(1), body: z.string().min(1) }) }),
      ]),
      later: z.object({ at: z.string().min(1) }).nullable(),
    }),
    output: z.object({ plan: z.string() }),
    handler: (input) => {
      const { action, later } = input as { action: object; later: { at: string } | null };
      return { plan: `${Object.keys(action)[0]} ${later === null ? 'now' : later.at}` };
    },
  });
}
