import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { orderLineAsSpoken, type WorkMark } from '../../src/kernel/engine/session/line-order.ts';
import type { LiveLineEvent, LiveLineWork } from '../../src/kernel/engine/session/mod.ts';

const work = (text: string): LiveLineWork => ({ type: 'thought', text });
const shape = (events: LiveLineEvent[]) =>
  events.map((event) =>
    event.type === 'text' ? event.text : `[${event.type === 'thought' ? event.text : event.type}]`,
  );

function order(events: LiveLineEvent[], marks: [LiveLineWork, WorkMark][], audio: number) {
  return shape(orderLineAsSpoken({ events, marks: new Map(marks), audio }));
}

Deno.test('a line with no audio keeps the order it was received in', () => {
  const step = work('w');
  assertEquals(
    order(
      [{ type: 'text', text: 'Bye for now, ' }, step, { type: 'text', text: 'Sam.' }],
      [[step, { audioBefore: 0, chars: 13 }]],
      0,
    ),
    ['Bye for now, ', '[w]', 'Sam.'],
  );
});

Deno.test('work with no audio after it goes after every word of its line', () => {
  const step = work('w');
  assertEquals(
    order(
      [{ type: 'text', text: 'Bye for now, ' }, step, { type: 'text', text: 'Sam. Talk soon.' }],
      [[step, { audioBefore: 900, chars: 13 }]],
      900,
    ),
    ['Bye for now, Sam. Talk soon.', '[w]'],
  );
});

Deno.test('work before any speech stays before it', () => {
  const step = work('w');
  assertEquals(
    order(
      [step, { type: 'text', text: 'Hello there.' }],
      [[step, { audioBefore: 0, chars: 0 }]],
      800,
    ),
    ['[w]', 'Hello there.'],
  );
});

Deno.test('work mid-speech never splits a sentence: it goes to the end of the one its audio falls in', () => {
  const step = work('w');
  const text = 'One two three four. Five six seven eight.';
  // Half the audio came before the work: the middle of "Five six seven eight."
  assertEquals(
    order(
      [{ type: 'text', text: text.slice(0, 5) }, step, { type: 'text', text: text.slice(5) }],
      [[step, { audioBefore: 600, chars: 5 }]],
      1000,
    ),
    ['One two three four. Five six seven eight.', '[w]'],
  );
  assertEquals(
    order(
      [{ type: 'text', text: text.slice(0, 5) }, step, { type: 'text', text: text.slice(5) }],
      [[step, { audioBefore: 300, chars: 5 }]],
      1000,
    ),
    ['One two three four.', '[w]', ' Five six seven eight.'],
  );
});

Deno.test('the words received before the audio went on are a floor under the estimate', () => {
  const step = work('w');
  const events: LiveLineEvent[] = [
    { type: 'text', text: 'Hi there. Bye.' },
    step,
    { type: 'text', text: ' The result is ready.' },
  ];
  // Little audio came before the work, but every word before it arrived before the audio went on.
  assertEquals(order(events, [[step, { audioBefore: 100, chars: 0, resumedChars: 14 }]], 1000), [
    'Hi there. Bye.',
    '[w]',
    ' The result is ready.',
  ]);
});

Deno.test('work keeps its order, and amends of later work follow earlier work', () => {
  const first = work('a');
  const second = work('b');
  assertEquals(
    order(
      [{ type: 'text', text: 'Hi.' }, first, second, { type: 'text', text: ' More words here.' }],
      [
        [first, { audioBefore: 1000, chars: 3 }],
        [second, { audioBefore: 200, chars: 3 }],
      ],
      1000,
    ),
    ['Hi. More words here.', '[a]', '[b]'],
  );
});

Deno.test('work before any audio stays where it came, though transcript of later speech arrived first', () => {
  const step = work('w');
  assertEquals(
    order(
      [step, { type: 'text', text: 'Spring gardens burst.' }],
      [[step, { audioBefore: 0, chars: 0, resumedChars: 21 }]],
      900,
    ),
    ['[w]', 'Spring gardens burst.'],
  );
});

Deno.test('a transcript that joins two sentences with no space still ends the first', () => {
  const step = work('w');
  assertEquals(
    order(
      [
        { type: 'text', text: 'Spring is bright.' },
        step,
        { type: 'text', text: 'Summer is warm. Autumn is gold.' },
      ],
      [[step, { audioBefore: 300, chars: 4 }]],
      1000,
    ),
    ['Spring is bright.', '[w]', 'Summer is warm. Autumn is gold.'],
  );
});
