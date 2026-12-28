/** A chat whose tool waits for an OAuth sign-in, for the browser test of its popup (`sign-in.spec.ts`). */
import { ChatTranscript, type ChatTranscriptProps } from '@theoremjs/react/ui';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';

const gate = {
  kind: 'auth',
  tool: 'Make a spreadsheet',
  authChallenge: {
    slot: 'google',
    authType: 'oauth2',
    service: 'Google Sheets',
    message: 'Needs Google Sheets.',
    authorizationUrl: 'https://accounts.example/auth',
  },
};

const blocks = [
  { id: 'u1', kind: 'user-text', text: 'Make me a watering sheet' },
  {
    id: 'a1',
    kind: 'tool',
    tool: {
      name: 'make_sheet',
      callId: 'call-1',
      arguments: {},
      state: { name: 'make_sheet', callId: 'call-1', phase: 'gate', gate, at: 1 },
    },
  },
] as unknown as ChatTranscriptProps['blocks'];

function Page() {
  const [times, setTimes] = useState(0);
  return (
    <>
      <ChatTranscript
        blocks={blocks}
        handle="Concierge"
        onAuthenticated={() => setTimes((n) => n + 1)}
      />
      <output>{`resumed ${String(times)}`}</output>
    </>
  );
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<Page />);
