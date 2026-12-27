import { mapStrings } from '../kernel/engine/tree.ts';
import type { ToolBoundary } from './boundaries.ts';
import {
  type Detection,
  type DetectScope,
  detectAt,
  detectEvent,
  detectReads,
} from './detect-at.ts';
import { readValue } from './detect-reply.ts';
import type { ResolvedDetect } from './detectors.ts';
import { type LabelOverrides, labelText } from './labels.ts';
import type { ReplyBoundary } from './progressive-yield.ts';
import { DETECT_RULES, EGRESS_RULES, TOOL_RULES } from './rules.ts';
import { textForScan, wordsForScan } from './serialize.ts';
import { advisoryLevel } from './tool-directives.ts';
import { TOOL_CLOSE } from './tool-fence.ts';
import type {
  AdvisoryLevel,
  GuardrailEvent,
  GuardrailHit,
  Provenance,
  ResolvedGuardrailPolicy,
  TaintAccessGates,
  TaintGate,
  TaintVerdict,
  ToolOrigin,
  TurnTaint,
  Verdict,
} from './types.ts';

const TOOL_OPEN = '<tool_data';

/** Origins whose bytes the host does not author and cannot vouch for. */
const REMOTE_ORIGINS: ReadonlySet<ToolOrigin> = new Set<ToolOrigin>(['http', 'mcp', 'delegated']);

/** True when the tool's bytes come from outside the host. */
function isRemoteOrigin(origin: ToolOrigin): boolean {
  return REMOTE_ORIGINS.has(origin);
}

/**
 * Strip fence markers a tool result tried to forge before wrapping it.
 * Linear scan — avoids polynomial regex on forged `<tool_data…>` runs.
 */
function stripToolFences(text: string): string {
  const lower = text.toLowerCase();
  let out = '';
  let i = 0;
  while (i < text.length) {
    const openAt = lower.indexOf(TOOL_OPEN, i);
    const closeAt = lower.indexOf(TOOL_CLOSE, i);
    let next = -1;
    let kind: 'open' | 'close' | null = null;
    if (openAt >= 0 && (closeAt < 0 || openAt <= closeAt)) {
      next = openAt;
      kind = 'open';
    } else if (closeAt >= 0) {
      next = closeAt;
      kind = 'close';
    }
    if (next < 0 || kind === null) {
      out += text.slice(i);
      break;
    }
    out += text.slice(i, next);
    if (kind === 'close') {
      i = next + TOOL_CLOSE.length;
      continue;
    }
    const gt = text.indexOf('>', next + TOOL_OPEN.length);
    if (gt < 0) {
      out += text.slice(next);
      break;
    }
    i = gt + 1;
  }
  return out;
}

/**
 * The origin is on the tag rather than in prose so a result cannot claim a
 * friendlier provenance than it has by writing one into its own body.
 */
function wrapToolData(
  text: string,
  provenance: Provenance,
  advisory: AdvisoryLevel = 'none',
  labels?: LabelOverrides,
): string {
  const guidance = labelText('advisory.guidance', {}, labels).trim();
  const attrs =
    `tool="${provenance.tool}" origin="${provenance.origin}"` +
    (advisory === 'none' ? '' : ` advisory="${advisory}"`);
  const notice =
    advisory === 'none'
      ? ''
      : `${advisoryNotice(advisory, labels)}${guidance ? ` ${guidance}` : ''}\n`;
  return `<${'tool_data'} ${attrs}>\n${notice}${stripToolFences(text)}\n${TOOL_CLOSE}`;
}

/**
 * Deliberately an observation, not an instruction: what the agent should do about
 * it is product behaviour, supplied by the host as labels `advisory.guidance`. Emitted
 * only when signals fired, so it stays rare enough to carry weight — a warning on
 * every fetch is one the model learns to skip.
 */
function advisoryNotice(advisory: AdvisoryLevel, labels: LabelOverrides | undefined): string {
  const key = advisory === 'high' ? 'advisory.notice_high' : 'advisory.notice_elevated';
  return labelText(key, {}, labels);
}

/** A tool result after the guard: the text the model sees, any event, and the suspicious hits. */
export interface GuardedToolText {
  /** Absent when a match blocks: the model does not read the text. */
  text?: string;
  /** Emitted when the guard did anything worth recording. */
  event?: GuardrailEvent;
  /**
   * What `injection` found in a remote tool's text, a result or a failure's message. Legitimate
   * tool output is frequently instruction-shaped, so the detector starts at `flag`; whatever its
   * action, these raise the turn's taint.
   */
  suspicious?: GuardrailHit[];
}

/**
 * `finding` is the tool's summary and `data` its structured payload; both reach
 * the model, so both are guarded together rather than only the prose half.
 */
function composeToolText(finding: string, data: unknown): string {
  if (data === undefined) {
    return finding;
  }
  const rendered = textForScan(data);
  if (rendered.unscannable) {
    return finding;
  }
  return `${finding}\n${rendered.text}`;
}

const NOTHING_FOUND: Detection = { action: 'allow', hits: [] };

/** `text` read at `boundary`, or passed as it is when the text crosses none. */
function readAt(
  text: string,
  boundary: ToolBoundary | undefined,
  detect: ResolvedDetect,
  scope?: DetectScope,
) {
  return boundary ? detectAt(text, boundary, detect, scope) : { ...NOTHING_FOUND, text };
}

/** What `injection` found in `hits`, when a remote tool wrote the text; a local tool's raise nothing. */
function suspiciousHits(hits: GuardrailHit[], provenance: Provenance): GuardrailHit[] {
  if (!isRemoteOrigin(provenance.origin)) return [];
  return hits.filter(({ rule }) => rule === DETECT_RULES.injection);
}

/**
 * Local host tools are still detected — a host tool reading a database returns
 * data the host did not write — but only remote origins are fenced, because
 * fencing a local tool's output would change prompts hosts have already tuned.
 * `boundary` is absent for text that crosses none: a provider builtin's. `read` is `'data'` for a
 * failure: its message was read at the boundary already and framed by the kernel, so only its
 * details are read here, and the message's findings come in as `carried`.
 */
function guardToolResult(
  finding: string,
  data: unknown,
  provenance: Provenance,
  policy: ResolvedGuardrailPolicy,
  boundary: ToolBoundary | undefined,
  callableTools: readonly string[] = [],
  labels?: LabelOverrides,
  carried: GuardrailHit[] = [],
  read: 'all' | 'data' = 'all',
): GuardedToolText {
  const head = read === 'data' ? finding : '';
  const composed = composeToolText(read === 'data' ? '' : finding, data);
  const scanned = readAt(composed, boundary, policy.detect, { callable: callableTools });
  const detected =
    scanned.text === undefined ? scanned : { ...scanned, text: `${head}${scanned.text}` };
  const remote = isRemoteOrigin(provenance.origin);
  const suspicious = [...carried, ...suspiciousHits(detected.hits, provenance)];
  const event: GuardrailEvent | undefined =
    detected.action === 'allow'
      ? undefined
      : {
          stage: 'tool_result',
          ...(boundary ? { boundary } : {}),
          trust: 'untrusted',
          action: detected.action,
          hits: detected.hits,
          provenance,
        };
  const found = {
    ...(suspicious.length > 0 ? { suspicious } : {}),
    ...(event ? { event } : {}),
  };
  if (detected.text === undefined) return found;
  const fenced = remote
    ? wrapToolData(
        detected.text,
        provenance,
        advisoryLevel(suspicious.map(({ signal }) => signal)),
        labels,
      )
    : detected.text;
  return { text: fenced, ...found };
}

/**
 * A remote server authors its own error strings, so an unguarded failure message
 * is the cleanest injection path across this boundary: it reaches the model
 * verbatim and is framed by the kernel as a system report.
 */
function guardToolFailureText(
  message: string,
  provenance: Provenance,
  policy: ResolvedGuardrailPolicy,
  boundary: ToolBoundary | undefined,
): GuardedToolText {
  const detected = readAt(stripToolFences(message), boundary, policy.detect);
  const event = boundary ? detectEvent(boundary, detected, provenance) : undefined;
  const suspicious = detected.text === undefined ? [] : suspiciousHits(detected.hits, provenance);
  return {
    ...(detected.text === undefined ? {} : { text: detected.text }),
    ...(event ? { event } : {}),
    ...(suspicious.length > 0 ? { suspicious } : {}),
  };
}

/** One value of a call after it was read at its boundary. */
export interface GuardedToolValue {
  /** The value to pass on: every match set to `redact` replaced. Absent when a match blocks it. */
  value?: unknown;
  event?: GuardrailEvent;
}

/**
 * A value of a call read whole at `boundary`, each match set to `redact` replaced in the string
 * it sits in. A call's output, error, trace and parts reach the person on the turn's events,
 * apart from what the model read back: the host's server forwards them to the browser as they
 * are, so each is read at `tool_shown_<kind>`. The text parts the model reads beside its
 * read-back are read at `tool_output_<kind>`, with `scope`. What a call makes for the person is
 * part of the reply, so it is read at `reply` too, as the words it shows: the field names of a
 * card are its shape, not a tool call written out in the reply.
 */
function guardToolValue(
  value: unknown,
  provenance: Provenance,
  policy: ResolvedGuardrailPolicy,
  boundary: ToolBoundary | ReplyBoundary | undefined,
  scope?: DetectScope,
): GuardedToolValue {
  if (!boundary || value === undefined) return { value };
  const forReply = boundary === 'reply' || boundary === 'live_reply';
  const render = forReply ? wordsForScan : textForScan;
  const found = readValue(value, boundary, policy.detect, scope, render);
  const event = detectEvent(boundary, found, provenance);
  return {
    ...(found.action === 'block' ? {} : { value: found.value }),
    ...(event ? { event } : {}),
  };
}

/** A tool call's arguments after they were read at their boundary. */
export interface InspectedToolArguments {
  /** The arguments to call the tool with. Absent when a match blocks: the tool is not called. */
  args?: unknown;
  event?: GuardrailEvent;
}

/**
 * Arguments are model-authored, so the risk is not instruction smuggling but
 * exfiltration: a credential lifted from context and posted outward as a
 * parameter. The whole call is read as it will be sent; `redact` then replaces
 * the match inside each string it sits in, so the tool is called with the
 * placeholder. `scope` is what the detectors of what is the profile's own
 * read of the turn: the canary, and its system instruction.
 */
function inspectToolArguments(
  args: unknown,
  provenance: Provenance,
  policy: ResolvedGuardrailPolicy,
  boundary: ToolBoundary | undefined,
  scope: DetectScope = {},
): InspectedToolArguments {
  if (!(boundary && detectReads([boundary], policy.detect))) {
    return { args };
  }
  const stopped = (hits: GuardrailHit[]): InspectedToolArguments => {
    const event = detectEvent(boundary, { action: 'block', hits }, provenance);
    return event ? { event } : {};
  };
  const rendered = textForScan(args);
  if (rendered.unscannable) {
    // why: Cannot inspect it, so cannot vouch for it. Fail closed.
    return stopped([{ rule: EGRESS_RULES.unscannable, severity: 'high' }]);
  }
  const detected = detectAt(rendered.text, boundary, policy.detect, scope);
  if (detected.action === 'block') return stopped(detected.hits);
  const event = detectEvent(boundary, detected, provenance);
  if (detected.action !== 'redact') return { args, ...(event ? { event } : {}) };
  const safe = mapStrings(
    args,
    (text) => detectAt(text, boundary, policy.detect, scope).text ?? '',
  );
  const left = detectAt(textForScan(safe).text, boundary, policy.detect, scope).action;
  // why: A match in a key, or one that runs across values, has no string to replace: the tool is not called.
  if (left === 'redact' || left === 'block') return stopped(detected.hits);
  return { args: safe, ...(event ? { event } : {}) };
}

/** The guardrail event for a tool call verdict, or `undefined` when it was allowed. */
function toolCallEvent(verdict: Verdict, provenance: Provenance): GuardrailEvent | undefined {
  if (verdict.action === 'allow') {
    return undefined;
  }
  return {
    stage: 'tool_call',
    trust: 'untrusted',
    action: verdict.action,
    hits: verdict.hits,
    provenance,
  };
}

/**
 * Only remote origins taint: a local host tool returns bytes the host's own code
 * produced, and treating those as attacker-influenceable would make the gate
 * useless in practice.
 */
function recordTaint(
  taint: TurnTaint | undefined,
  provenance: Provenance,
  suspicious: GuardrailHit[] = [],
): TurnTaint {
  const sources = taint?.sources ?? [];
  const prior = taint?.suspicious ?? [];
  if (!isRemoteOrigin(provenance.origin)) {
    return { sources, suspicious: prior };
  }
  return { sources: [...sources, provenance], suspicious: [...prior, ...suspicious] };
}

/** True when the turn has read content from outside the host. */
function isTainted(taint: TurnTaint | undefined): boolean {
  return (taint?.sources.length ?? 0) > 0;
}

/** True when something the turn read looked like instructions. */
function isSuspicious(taint: TurnTaint | undefined): boolean {
  return (taint?.suspicious.length ?? 0) > 0;
}

/** Which `afterRemoteRead` setting holds a tool of this access; read-only tools have none. */
function accessGate(access: string, gates: TaintAccessGates | undefined): TaintGate | undefined {
  if (access === 'read-write') return gates?.write ?? 'off';
  if (access === 'destructive') return gates?.destructive ?? gates?.write ?? 'off';
  return undefined;
}

/**
 * A `flag` says the call is happening on a tainted turn and is worth recording; a
 * `block` says the profile asked for it to be refused, and `confirm` that it asked the user
 * first. Reporting happens whether or not enforcement is configured, so the risk is visible
 * before a host opts in.
 */
function checkTaintGate(
  taint: TurnTaint | undefined,
  access: string,
  policy: ResolvedGuardrailPolicy,
  labels?: LabelOverrides,
): TaintVerdict {
  if (!isTainted(taint)) return { verdict: { action: 'allow' } };
  const gate = accessGate(access, policy.taint?.afterRemoteRead);
  if (gate === undefined) return { verdict: { action: 'allow' } };
  const suspicious = isSuspicious(taint);
  const hits = [
    {
      rule: suspicious ? TOOL_RULES.steeredTurn : TOOL_RULES.taintedTurn,
      severity: 'high' as const,
    },
  ];
  // why: Gated on origin alone. Whether the content looked directive changes the rule
  // reported and the reason given, never whether the call is held.
  const said = {
    access,
    sources: taint?.sources.map((s) => s.tool).join(', ') ?? '',
    reason: labelText(suspicious ? 'taint.reason_steered' : 'taint.reason_tainted', {}, labels),
  };
  if (gate === 'block') {
    return {
      verdict: { action: 'block', hits, rejection: labelText('taint.blocked', said, labels) },
    };
  }
  return {
    verdict: { action: 'flag', hits },
    ...(gate === 'confirm' ? { confirm: labelText('taint.confirm', said, labels) } : {}),
  };
}

export {
  checkTaintGate,
  composeToolText,
  guardToolFailureText,
  guardToolResult,
  guardToolValue,
  inspectToolArguments,
  isRemoteOrigin,
  isSuspicious,
  isTainted,
  recordTaint,
  toolCallEvent,
  wrapToolData,
};
