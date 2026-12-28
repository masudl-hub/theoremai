import type { AskResponse, ErrorKind, LabelOverrides } from '@theoremjs/agents';
import type {
  AwaitingToolContext,
  ComposerPendingMessage,
  PendingAttachment,
  ToolBlock,
  ToolCall,
  TranscriptBlock,
} from '@theoremjs/agents/interface';
import { askedIn, stopText } from '@theoremjs/agents/interface';
import type { ToolGate } from '@theoremjs/agents/kernel';
import {
  type AnsweringGate,
  endedOperations,
  type OutgoingMessage,
  type ToolDecisionAction,
  type TranscriptTurnGroup,
  type TurnUsage,
  takenAnswers,
  toolCallLabel,
} from '@theoremjs/web/client';
import {
  type LabelText,
  type ToolLabelCase,
  toolLabelText,
  toolNameLabel,
  workDuration,
} from './labels.ts';

/** A tool call's row, worded: where it stands, and what it says beside its name. */
export type ToolCallRow = {
  /** The call's operation, else its call id: a saved reply mints new block ids and keeps these. */
  key: string;
  name: string;
  /** The call the row draws, whole. */
  tool: ToolCall;
  status: 'pending' | 'running' | 'complete' | 'error';
  /** What the row says after its name: why it failed, or what it waits for. */
  target?: string;
  errorMessage?: string;
  /** How long a finished call ran. */
  duration?: string;
  /** A call that went on after its reply: `running` until it ends; then this row says it started. */
  background?: 'running' | 'started';
  /** What the agent that the call ran used. */
  usage?: TurnUsage;
  /** The calls its agent made. */
  steps?: ToolCallRow[];
};

/** What the transcript says a call's row shows. */
export type ToolCallRowOptions = {
  usage: boolean;
  duration: boolean;
  /** The kinds whose failed row says why. Default: every kind. */
  reasonKinds?: readonly ErrorKind[];
  labelCase: ToolLabelCase;
  /** The background calls whose end the transcript has; see {@link endedCalls}. */
  ended: readonly string[];
};

/** A call's row, with each of its steps as a row of its own. */
export function toolCallRow(
  t: LabelText,
  tool: ToolCall,
  options: ToolCallRowOptions,
): ToolCallRow {
  const row = phaseRow(t, tool, options);
  if (!tool.steps?.length) return row;
  return { ...row, steps: tool.steps.map((step) => toolCallRow(t, step, options)) };
}

/** A call's row as where it stands draws it. */
function phaseRow(t: LabelText, tool: ToolCall, options: ToolCallRowOptions): ToolCallRow {
  const name = toolCallLabel(
    tool,
    (called) => toolNameLabel(t, called),
    (activity) => toolLabelText(activity, options.labelCase),
  );
  const base = { key: tool.operationId ?? tool.callId, name, tool };
  const { state } = tool;
  switch (state?.phase) {
    case 'error': {
      // why: The server words every failure it hands the page, in the profile's labels; the row
      // shows that wording, never the model's message.
      const said = state.failure.error;
      const isSaid = options.reasonKinds?.includes(state.failure.kind) !== false;
      return {
        ...base,
        status: 'error',
        ...(isSaid ? { target: said, errorMessage: said } : {}),
        ...agentUsage(state, options),
      };
    }
    case 'complete':
      return {
        ...base,
        status: 'complete',
        ...ranFor(t, tool, options),
        ...agentUsage(state, options),
      };
    case 'running':
      return { ...base, status: 'running' };
    // why: A cancelled call never ends; drawn as waiting, it would wait forever. It takes the failed
    // look, which has no spinner, with its own words.
    case 'cancel': {
      const said = t('@theorem.transcript.tool_cancelled');
      return { ...base, status: 'error', target: said, errorMessage: said };
    }
    // why: A gate waits on the person: the row says what it waits for while it waits.
    case 'gate':
      return { ...base, status: 'pending', target: t('@theorem.transcript.tool_gated') };
    // why: The reply ended and the call goes on; the row says so until the transcript has its end,
    // then that it started, since the end has a row where it happened.
    case 'background':
      if (tool.operationId && options.ended.includes(tool.operationId)) {
        return {
          ...base,
          name: t('@theorem.transcript.tool_started', { name }),
          status: 'pending',
          background: 'started',
        };
      }
      return {
        ...base,
        status: 'running',
        background: 'running',
        target: t('@theorem.transcript.tool_background'),
      };
    default:
      return { ...base, status: 'pending' };
  }
}

/** How long a finished call ran, when the transcript shows it and both ends were seen. */
function ranFor(t: LabelText, tool: ToolCall, options: ToolCallRowOptions): { duration?: string } {
  if (!options.duration || tool.startedAt === undefined || tool.endedAt === undefined) return {};
  return { duration: workDuration(t, tool.endedAt - tool.startedAt) };
}

type SettledState = Extract<NonNullable<ToolCall['state']>, { phase: 'complete' | 'error' }>;

/** What the agent an agent tool ran used. Only agent tools report it. */
function agentUsage(state: SettledState, options: ToolCallRowOptions): { usage?: TurnUsage } {
  // why: A state a host set from its records carries no usage.
  if (!options.usage || !('tokens' in state) || !state.tokens) return {};
  return { usage: state.tokens };
}

/**
 * The row of a call that asked the person. While its card waits (`isWaiting`) it says what it asks
 * about, from the card's title, and waits as a gate does; after, what it asked about.
 */
export function askCallRow(
  t: LabelText,
  asked: { tool: ToolCall; title: string; isWaiting: boolean },
  options: ToolCallRowOptions,
): ToolCallRow {
  // why: The call completes as soon as it shows the card; the row has no length of its own to say.
  const { duration: _instant, ...row } = toolCallRow(t, asked.tool, options);
  const name = t(asked.isWaiting ? '@theorem.ask.row_asking' : '@theorem.ask.row_asked', {
    title: asked.title,
  });
  return {
    ...row,
    name: toolLabelText(name, options.labelCase),
    ...(asked.isWaiting ? { status: 'pending' as const } : {}),
  };
}

/** The operation ids of the background calls whose end `blocks` have: their first rows say they started. */
export function endedCalls(blocks: readonly TranscriptBlock[]): string[] {
  return [...endedOperations(blocks)];
}

/** A file the person sent: its bytes (`data`) while the page has them, or the app's saved `uri`. */
export type SentFile = Pick<
  Extract<TranscriptBlock, { kind: 'user-attachment' | 'user-voice' }>,
  'name' | 'mimeType' | 'data' | 'uri' | 'type' | 'metadata'
>;

/** Where a card's answers stand: `sent` once the host has them. */
export type AskDelivery = 'sent' | 'sending' | 'not_sent';

/** A card's answers as the transcript has them: sent, or still on their way. */
export type AskSent = {
  response: AskResponse;
  /** The message's files, which the response's uploads name by place. */
  files: readonly SentFile[];
  delivery: AskDelivery;
  /** The message that carries them, for Retry while they are not sent. */
  messageId?: string;
  /** Why they were not sent. */
  reason?: string;
  /** Why the turn they began stopped short before any reply, worded. */
  stopped?: string;
};

/**
 * The answers a message carries, and its files, when the message is nothing but a card's answers
 * and the photos and videos they name.
 */
export function answersOf(
  blocks: readonly TranscriptBlock[],
): { response: AskResponse; files: SentFile[] } | undefined {
  const [first, ...rest] = blocks;
  const response = first?.kind === 'user-text' ? first.answers : undefined;
  if (!response) return undefined;
  const files = rest.flatMap((block) => (block.kind === 'user-attachment' ? [block] : []));
  return files.length === rest.length ? { response, files } : undefined;
}

/** A draft's files as the answers row draws them: their bytes, while the page has them. */
function draftFiles(attachments: readonly PendingAttachment[] = []): SentFile[] {
  return attachments.map(({ name, mimeType, data }) => ({
    name,
    mimeType,
    ...(data === undefined ? {} : { data }),
  }));
}

/** The cards the transcript asked: their answers, and the call whose card waits. */
export type AskedCards = {
  /** One for each answered card; `response.callId` is the call that asked. */
  sent: AskSent[];
  open?: string;
};

/** What {@link askedCards} reads the cards from. */
export type AskedCardsArgs = {
  groups: readonly TranscriptTurnGroup[];
  blocks: readonly TranscriptBlock[];
  outgoing?: readonly OutgoingMessage[];
  pendingMessages?: readonly Pick<ComposerPendingMessage, 'id' | 'draft'>[];
  /** The profile's labels: a stopped turn says why in its words. */
  labels?: LabelOverrides;
};

/**
 * The cards the transcript asked: the person's answers the host has first, those the running reply
 * took among them, then those on their way that it does not have yet, sent or waiting to steer the
 * reply.
 * invariant: A card is answered once, so a call has at most one such message.
 */
export function askedCards(args: AskedCardsArgs): AskedCards {
  const sent = new Map<string, AskSent>();
  const add = (answers: AskSent) => {
    if (!sent.has(answers.response.callId)) sent.set(answers.response.callId, answers);
  };
  for (const answers of args.groups.flatMap((group) => hostAnswers(group, args.labels))) {
    sent.set(answers.response.callId, answers);
  }
  for (const message of args.outgoing ?? []) {
    const { answers: response, attachments } = message.draft;
    if (!response) continue;
    const answers = { response, files: draftFiles(attachments), messageId: message.id };
    if (message.status === 'sending') add({ ...answers, delivery: 'sending' });
    else add({ ...answers, delivery: 'not_sent', reason: message.failure.error });
  }
  for (const { id, draft } of args.pendingMessages ?? []) {
    if (!draft.answers) continue;
    const files = draftFiles(draft.attachments);
    add({ response: draft.answers, files, delivery: 'sending', messageId: id });
  }
  const open = askedIn(args.blocks)?.callId;
  return { sent: [...sent.values()], ...(open === undefined ? {} : { open }) };
}

/** The answers in a turn that the host has. */
function hostAnswers(group: TranscriptTurnGroup, labels: LabelOverrides | undefined): AskSent[] {
  if (group.kind === 'user') {
    const answered = answersOf(group.blocks);
    if (!answered) return [];
    const stopped = stopText(group.stop, group.blocks, labels);
    return [{ ...answered, delivery: 'sent', ...(stopped === undefined ? {} : { stopped }) }];
  }
  // why: Answers the reply took while it ran are in its turn (`groupTranscriptBlocks`).
  return takenAnswers(group.blocks).flatMap((taken) => {
    const answered = answersOf(taken);
    return answered ? [{ ...answered, delivery: 'sent' as const }] : [];
  });
}

/** A call that asked the person, and what they answered. */
export type AskedCall = {
  asked: AwaitingToolContext;
  /** The call's row; its `status` is `pending` while the card waits. */
  call: ToolCallRow;
  answers?: AskSent;
};

/** A call the person approves or denies, above the reply's words. */
export type ApprovalRow = {
  key: string;
  block: ToolBlock;
  gate: ToolGate;
  /** The answer on its way, or `null`. */
  decided: ToolDecisionAction | null;
};

/** A call that waits for the person to sign in, under the reply's words. */
export type SignInRow = {
  key: string;
  block: ToolBlock;
  gate: Extract<ToolGate, { kind: 'auth' }>;
  /** The answer on its way: `auth` after a sign-in, `deny` after Not now, or `null`. */
  answering: 'auth' | 'deny' | null;
};

/** One line for a call that went on after the person signed in. */
export type SignedInRow = {
  key: string;
  tool: ToolCall;
  signedIn: NonNullable<ToolCall['signedIn']>;
};

/** The answer on its way for this call's gate, if the one being sent is this call's. */
function answerSent(answering: AnsweringGate | null, tool: ToolCall) {
  const isOurs = answering?.callId === tool.callId && answering?.operationId === tool.operationId;
  return isOurs ? answering.action : null;
}

/** The gates of a reply that a person decides. The page answers a page gate, so it has no row. */
export function gateRows(
  gated: readonly ToolBlock[],
  answering: AnsweringGate | null,
): { approvals: ApprovalRow[]; signIns: SignInRow[] } {
  const approvals: ApprovalRow[] = [];
  const signIns: SignInRow[] = [];
  for (const block of gated) {
    const { tool, id: key } = block;
    if (tool.state?.phase !== 'gate' || tool.state.gate.kind === 'page') continue;
    const { gate } = tool.state;
    const answer = answerSent(answering, tool);
    if (gate.kind === 'auth') {
      const isOne = answer === 'auth' || answer === 'deny';
      signIns.push({ key, block, gate, answering: isOne ? answer : null });
    } else approvals.push({ key, block, gate, decided: answer === 'auth' ? null : answer });
  }
  return { approvals, signIns };
}

/** The lines for those of `blocks`' calls that went on after the person signed in. */
export function signedInRows(blocks: readonly TranscriptBlock[]): SignedInRow[] {
  return blocks.flatMap((block) =>
    block.kind === 'tool' && block.tool.signedIn
      ? [{ key: block.id, tool: block.tool, signedIn: block.tool.signedIn }]
      : [],
  );
}
