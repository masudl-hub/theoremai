/**
 * A long transcript in Astryx's ChatLayout, for the browser test of `drawWithin`
 * (`transcript.spec.ts`). `?within=N` sets it; without it every message is drawn. `?count=N` is
 * how many replies the transcript holds; `?width=N` the column's width. `window.columnWidth(n)`
 * changes the width, so every message wraps to another number of lines and the room of an undrawn
 * one is no longer its height.
 */
import { ChatLayout } from '@astryxdesign/core/Chat';
import { ChatTranscript, type ChatTranscriptProps } from '@theoremjs/react/ui';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';

const query = new URL(location.href).searchParams;
const within = query.has('within') ? Number(query.get('within')) : undefined;
const count = Number(query.get('count') ?? '200');

const WORDS =
  'the reply goes on to say a little more about the question it was asked and what it found'.split(
    ' ',
  );

/** Words of a length that changes from message to message, so rows differ in height. */
const words = (n: number) =>
  Array.from({ length: 12 + ((n * 37) % 60) }, (_, k) => WORDS[(n + k) % WORDS.length]).join(' ');

const blocks: ChatTranscriptProps['blocks'] = Array.from({ length: count }, (_, n) => [
  { id: `user-${n}`, kind: 'user-text', text: `message ${n}: ${words(n + 1)}` },
  { id: `text-${n}`, kind: 'text', text: `answer ${n}: ${words(n)}` },
  { id: `done-${n}`, kind: 'turn-done', stop: { kind: 'completed' }, workedMs: 1, endedAt: 1 },
]).flat() as ChatTranscriptProps['blocks'];

function Page() {
  const [width, setWidth] = useState(Number(query.get('width') ?? '720'));
  Object.assign(window, { columnWidth: setWidth });
  return (
    <div style={{ height: 600, width, display: 'flex', flexDirection: 'column' }}>
      <ChatLayout>
        <ChatTranscript blocks={blocks} handle="Concierge" drawWithin={within} />
      </ChatLayout>
    </div>
  );
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<Page />);
