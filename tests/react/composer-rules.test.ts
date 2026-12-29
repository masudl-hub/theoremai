import { assertEquals } from '@std/assert';
import { attachmentIssueText } from '../../mod.ts';
import {
  composerMainButton,
  composerPress,
  composerSaid,
  effortChoice,
  modelChoice,
  optionTitle,
  pendingPlan,
  sendMenuItems,
  workingWords,
} from '../../react/src/ui/composer-rules.ts';
import { defaultLabels as t } from './default-labels.ts';

const FULL = { code: 'too_many_files', params: { maxFiles: 2 } } as const;
const LONG = { code: 'text_too_long', params: { maxTextChars: 5 } } as const;
const QUIET = {
  failure: null,
  hold: null,
  hasNotice: false,
  issues: [],
  ownIssues: [],
  ownWords: [],
};

Deno.test('composerSaid - a failure, then a hold, then the notice, then what was refused', () => {
  const all = { failure: 'Failed', hold: 'Closed', hasNotice: true, issues: [LONG] };
  const args = { ...QUIET, ...all, ownWords: ['No microphone'] };
  assertEquals(composerSaid(args), { from: 'failure', message: 'Failed', canDismiss: false });
  assertEquals(composerSaid({ ...args, failure: null }).from, 'hold');
  assertEquals(composerSaid({ ...args, failure: null, hold: null }).from, 'notice');
  const refused = { ...args, failure: null, hold: null, hasNotice: false };
  assertEquals(composerSaid(refused), {
    from: 'problems',
    message: `${attachmentIssueText(LONG)} No microphone`,
    canDismiss: true,
  });
  assertEquals(composerSaid(QUIET), { from: 'nothing', message: '', canDismiss: false });
});

Deno.test('composerSaid - only the composer’s own problems are the person’s to clear', () => {
  assertEquals(composerSaid({ ...QUIET, issues: [FULL] }).canDismiss, false);
  assertEquals(composerSaid({ ...QUIET, ownIssues: [FULL] }).canDismiss, true);
});

const READY = {
  layout: 'row',
  phase: 'idle',
  primary: 'send',
  menuActions: [],
  primaryDisabled: false,
  hasPayload: true,
  hasEmptyAction: true,
} as const;

Deno.test('composerMainButton - in a row it sends, or opens the menu while a reply runs', () => {
  assertEquals(composerMainButton(READY), { shows: 'send', isOff: false });
  const runs = { ...READY, phase: 'streaming', menuActions: ['steer', 'stash'] } as const;
  assertEquals(composerMainButton(runs), { shows: 'menu', isOff: false });
  const stops = { ...READY, phase: 'streaming', primary: 'stop', hasPayload: false } as const;
  assertEquals(composerMainButton({ ...stops, hasEmptyAction: false }), {
    shows: 'send',
    isOff: true,
  });
});

Deno.test('composerMainButton - stacked it stops the reply and opens no menu', () => {
  const stacked = { ...READY, layout: 'stacked', phase: 'streaming' } as const;
  assertEquals(composerMainButton({ ...stacked, menuActions: ['steer'] }).shows, 'send');
  assertEquals(composerMainButton({ ...stacked, primary: 'stop', hasPayload: false }), {
    shows: 'stop',
    isOff: false,
  });
});

Deno.test('composerMainButton - the app’s action stands there only with nothing to send', () => {
  const empty = { ...READY, hasPayload: false, primaryDisabled: true };
  assertEquals(composerMainButton(empty).shows, 'empty');
  assertEquals(composerMainButton({ ...empty, hasEmptyAction: false }), {
    shows: 'send',
    isOff: true,
  });
});

Deno.test('composerPress - a held message says again why, and nothing else presses while off', () => {
  const args = {
    primary: 'send',
    primaryDisabled: false,
    hasPayload: true,
    isHeld: false,
    isRecording: false,
  } as const;
  assertEquals(composerPress(args), 'send');
  assertEquals(composerPress({ ...args, primary: 'stop' }), 'stop');
  const off = { ...args, primaryDisabled: true };
  assertEquals(composerPress(off), 'nothing');
  assertEquals(composerPress({ ...off, isHeld: true }), 'held');
  assertEquals(composerPress({ ...off, isHeld: true, hasPayload: false }), 'nothing');
  assertEquals(composerPress({ ...off, isHeld: true, isRecording: true }), 'nothing');
});

Deno.test('the menus name a choice by its id, with words under it only where they add some', () => {
  assertEquals(modelChoice({ id: 'm-1', label: 'm-1' }), { value: 'm-1' });
  assertEquals(modelChoice({ id: 'm-1', label: 'Fast' }), { value: 'm-1', description: 'Fast' });
  assertEquals(effortChoice({ alias: 'deep', level: 'high' }), {
    value: 'deep',
    description: 'high',
  });
  assertEquals([optionTitle('tone', ' Tone '), optionTitle('tone', ' ')], ['Tone', 'tone']);
});

Deno.test('workingWords - what the reply does, with the time once it is known', () => {
  assertEquals(
    workingWords({ doing: 'thinking', tool: '' }, t),
    t('@theorem.composer.pill.thinking'),
  );
  assertEquals(
    workingWords({ doing: 'tool', duration: '5s', tool: 'Read' }, t),
    t('@theorem.composer.pill.tool_for', { duration: '5s', tool: 'Read' }),
  );
  assertEquals(
    workingWords({ doing: 'other', duration: '5s', tool: '' }, t),
    t('@theorem.composer.pill.working_for', { duration: '5s' }),
  );
});

Deno.test('sendMenuItems - queue and send now are about the step while one waits', () => {
  const said = (phase: 'streaming' | 'gated') =>
    sendMenuItems(t, ['queue', 'stash'], phase).map(({ description }) => description);
  assertEquals(said('streaming')[0], t('@theorem.composer.menu.queue.description'));
  assertEquals(said('gated')[0], t('@theorem.composer.menu.queue.gated.description'));
  assertEquals(said('gated')[1], said('streaming')[1]);
});

Deno.test('pendingPlan - a saved message has no buttons, and only a stashed one can be queued', () => {
  const message = {
    id: 'm1',
    kind: 'queue',
    draft: { text: 'Water it' },
    createdAt: 1,
    updatedAt: 1,
  } as const;
  const does = (over: object, moves = { up: false, down: false }) =>
    pendingPlan(t, { ...message, ...over }, moves).buttons.map((button) => button.does);
  assertEquals(does({}), ['edit', 'send_now', 'remove']);
  assertEquals(does({ kind: 'stash' }, { up: true, down: true }), [
    'edit',
    'queue',
    'send_now',
    'move_up',
    'move_down',
    'remove',
  ]);
  assertEquals(does({ saved: { landsAs: ['m1'] } }, { up: true, down: true }), []);
  assertEquals(
    pendingPlan(t, { ...message, saved: { landsAs: ['m1'] } }, { up: false, down: false }).state,
    'saved',
  );
});
