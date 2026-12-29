import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import type { ToolAccess, ToolGate } from '@theoremjs/agents/kernel';
import type { ToolDecisionAction } from '@theoremjs/web/client';
import { humanize, isOAuthComplete, OAUTH_CHANNEL } from '@theoremjs/web/client';
import { type CSSProperties, type ReactNode, useCallback, useEffect, useState } from 'react';
import { approvalHeading } from './approval-heading.ts';
import { Icons, type TheoremIconGlyph } from './icons.ts';
import { toolNameLabel } from './labels.ts';
import { TheoremLabelsProvider, useLabels } from './labels-provider.tsx';

export type ToolDecision = ToolDecisionAction;

/** The widest a gate card gets, in pixels. */
export const GATE_CARD_WIDTH = 400;
/** why: A focused title shows no ring; the focus is for screen readers, as on Astryx's DialogHeader. */
const TITLE_FOCUS: CSSProperties = { outline: 'none' };

function formatInput(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  return JSON.stringify(value, null, 2);
}

export type ActionCardProps = {
  /** What the card asks or tells, as its title. */
  title: string;
  /** Drawn before the title, such as an `Icon`. */
  icon?: ReactNode;
  /** Drawn at the title's far end, such as a tag. */
  tag?: ReactNode;
  /** What the card says, under its title. */
  children?: ReactNode;
  /** The card's buttons, in a row at its end, aligned to the right. */
  actions?: ReactNode;
};

/**
 * The frame of a card that asks the person for something: its width, its title with an icon and a
 * tag, its body, and its row of buttons. `ApprovalCard` and `AuthChallengeCard` are built on it; a
 * host builds its own cards on it, as in a reply's slot.
 */
export function ActionCard(props: ActionCardProps) {
  const title = (
    // why: A dialog opens on its title (data-autofocus), not on Details or Approve.
    <Text type="large" weight="semibold" tabIndex={-1} data-autofocus style={TITLE_FOCUS}>
      {props.title}
    </Text>
  );
  return (
    <Card variant="bubble" elevation="med" maxWidth={GATE_CARD_WIDTH}>
      <VStack gap={3}>
        <HStack justify="between" align="start" gap={3}>
          {props.icon ? (
            <HStack gap={2} align="center">
              {props.icon}
              {title}
            </HStack>
          ) : (
            title
          )}
          {props.tag}
        </HStack>
        {props.children}
        {props.actions ? (
          <HStack gap={2} justify="end">
            {props.actions}
          </HStack>
        ) : null}
      </VStack>
    </Card>
  );
}

const ACCESS_ICON: Record<ToolAccess, TheoremIconGlyph> = {
  'read-only': Icons.accessReadOnly,
  'read-write': Icons.accessReadWrite,
  destructive: Icons.accessDestructive,
};

function ToolAccessTag({ access }: { access: ToolAccess }) {
  const t = useLabels();
  return (
    <HStack gap={1} align="center">
      <Icon
        icon={ACCESS_ICON[access]}
        size="sm"
        color={access === 'destructive' ? 'error' : 'secondary'}
      />
      <Text type="supporting" textWrap="nowrap">
        {t(`@theorem.tool.access.${access}`)}
      </Text>
    </HStack>
  );
}

export type ApprovalCardProps = {
  gate: ToolGate;
  toolName: string;
  /** The agent asking, as its name is shown (`@concierge`); the heading names it. */
  agent?: string;
  input?: unknown;
  /** The decision on its way; its button shows loading and the other is disabled until the gate settles. */
  decided?: ToolDecision | null;
  onDecision?: (action: ToolDecision) => void;
};

export function ApprovalCard(props: ApprovalCardProps) {
  return (
    <TheoremLabelsProvider>
      <ApprovalBody {...props} />
    </TheoremLabelsProvider>
  );
}

function ApprovalBody({
  gate,
  toolName,
  agent,
  input,
  decided = null,
  onDecision,
}: ApprovalCardProps) {
  const t = useLabels();
  const args = formatInput(gate.preparedArguments ?? input);

  return (
    <ActionCard
      title={approvalHeading(t, gate, toolName, agent)}
      tag={gate.access ? <ToolAccessTag access={gate.access} /> : null}
      actions={
        <>
          <Button
            label={t('@theorem.gate.approval.deny')}
            variant="ghost"
            isLoading={decided === 'deny'}
            isDisabled={decided === 'allow'}
            onClick={() => onDecision?.('deny')}
          />
          <Button
            label={t('@theorem.gate.approval.approve')}
            variant="primary"
            isLoading={decided === 'allow'}
            isDisabled={decided === 'deny'}
            onClick={() => onDecision?.('allow')}
          />
        </>
      }
    >
      {gate.summary ? <Text color="secondary">{gate.summary}</Text> : null}
      {args ? (
        <Collapsible
          defaultIsOpen={false}
          trigger={<Text type="supporting">{t('@theorem.gate.approval.input')}</Text>}
        >
          <CodeBlock code={args} language="json" size="sm" />
        </Collapsible>
      ) : null}
    </ActionCard>
  );
}

/** A gate that needs the user to sign in first. */
export type AuthGate = Extract<ToolGate, { kind: 'auth' }>;

export type AuthChallengeCardProps = {
  gate: AuthGate;
  toolName: string;
  /**
   * Signed in: `secret` is the key the user typed, for the server to save; after
   * an OAuth sign-in (the popup's `notifyOAuthComplete`) there is none.
   */
  onAuthenticated?: (secret?: string) => void;
  /** Signed in, and the answer is on its way; the sign-in returns if it fails. */
  submitted?: boolean;
  /** "Not now": the call goes on without the sign-in. Without it, the card has no such button. */
  onDecline?: () => void;
};

type AuthChallenge = AuthGate['authChallenge'];

function AuthChallengeDetails({ challenge }: { challenge: AuthChallenge }) {
  const t = useLabels();
  return (
    <>
      <Text color="secondary">
        {t('@theorem.gate.auth.detail', { service: challenge.service })}
      </Text>
      {challenge.resource ? (
        <Text type="supporting" color="secondary">
          {t('@theorem.gate.auth.resource', { resource: challenge.resource })}
        </Text>
      ) : null}
      {challenge.requiredScopes?.length ? (
        <HStack gap={1} wrap="wrap">
          {challenge.requiredScopes.map((scope) => (
            <Token key={scope} label={scope} size="sm" />
          ))}
        </HStack>
      ) : null}
    </>
  );
}

export function AuthChallengeCard(props: AuthChallengeCardProps) {
  return (
    <TheoremLabelsProvider>
      <AuthChallengeBody {...props} />
    </TheoremLabelsProvider>
  );
}

/** The hosts that are this device, where a sign-in page may be plain `http`. */
const THIS_DEVICE = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Where a sign-in opens. A tool's server gives the address, so only a web page counts: a
 * `javascript:` address would run on this page. Plain `http` can be read on its way, so it counts
 * only on this device.
 */
function signInPage(authorizationUrl: string | undefined): string | undefined {
  if (!authorizationUrl || !URL.canParse(authorizationUrl)) return undefined;
  const { protocol, hostname } = new URL(authorizationUrl);
  const opens = protocol === 'https:' || (protocol === 'http:' && THIS_DEVICE.has(hostname));
  return opens ? authorizationUrl : undefined;
}

/** Wait for the sign-in popup to report its slot signed in. */
function useOAuthPopup(slot: string, onComplete: () => void): (url: string) => void {
  const [waits, setWaits] = useState(false);
  useEffect(() => {
    if (!waits) return;
    const channel = new BroadcastChannel(OAUTH_CHANNEL);
    channel.onmessage = (event) => {
      if (!isOAuthComplete(event, { slot, origin: globalThis.location.origin })) return;
      setWaits(false);
      onComplete();
    };
    return () => channel.close();
  }, [waits, slot, onComplete]);
  return (url) => {
    setWaits(true);
    // why: The sign-in page is another party's: with an opener it could send this page elsewhere.
    globalThis.open(url, '_blank', 'noopener,width=600,height=700');
  };
}

function AuthChallengeBody({
  gate,
  toolName,
  onAuthenticated,
  submitted = false,
  onDecline,
}: AuthChallengeCardProps) {
  const t = useLabels();
  const challenge = gate.authChallenge;
  const { authType, slot } = challenge;
  const [secret, setSecret] = useState('');
  const onOAuthComplete = useCallback(() => onAuthenticated?.(), [onAuthenticated]);
  const openSignIn = useOAuthPopup(slot, onOAuthComplete);

  function submit() {
    const value = secret.trim();
    if (!value) return;
    // why: The key goes to the server once; the browser keeps no copy.
    setSecret('');
    onAuthenticated?.(value);
  }

  return (
    <ActionCard
      title={t('@theorem.gate.auth.title', {
        tool: toolNameLabel(t, toolName, humanize(toolName).toLowerCase()),
      })}
      tag={
        <Text type="supporting" textWrap="nowrap">
          {t(`@theorem.gate.tag.${authType}`)}
        </Text>
      }
    >
      <AuthChallengeDetails challenge={challenge} />
      <AuthAction
        authType={authType}
        authUrl={signInPage(challenge.authorizationUrl)}
        slot={slot}
        secret={secret}
        submitted={submitted}
        onSecretChange={setSecret}
        onSubmit={submit}
        onOpenSignIn={openSignIn}
      />
      {onDecline && !submitted ? (
        <HStack justify="end">
          <Button
            label={t('@theorem.gate.auth.not_now')}
            variant="secondary"
            onClick={() => onDecline()}
          />
        </HStack>
      ) : null}
    </ActionCard>
  );
}

function AuthAction(props: {
  authType: string;
  authUrl?: string;
  slot: string;
  secret: string;
  submitted: boolean;
  onSecretChange: (value: string) => void;
  onSubmit: () => void;
  onOpenSignIn: (url: string) => void;
}) {
  const t = useLabels();
  if (props.submitted) {
    return (
      <Badge variant="success" label={t('@theorem.gate.auth.provided', { slot: props.slot })} />
    );
  }
  if (props.authType === 'oauth2') {
    if (!props.authUrl) {
      return <Text color="secondary">{t('@theorem.gate.auth.no_oauth')}</Text>;
    }
    return (
      <HStack justify="end">
        <Button
          label={t('@theorem.gate.auth.authorize')}
          variant="primary"
          onClick={() => {
            if (props.authUrl) props.onOpenSignIn(props.authUrl);
          }}
        />
      </HStack>
    );
  }
  const label = t(
    props.authType === 'api_key' ? '@theorem.gate.auth.api_key' : '@theorem.gate.auth.bearer',
  );
  const note = t('@theorem.gate.auth.secret_note').trim();
  return (
    <HStack gap={2} align="end">
      <TextInput
        type="password"
        label={label}
        {...(note ? { description: note } : {})}
        value={props.secret}
        placeholder={t('@theorem.gate.auth.secret_placeholder', { slot: props.slot })}
        autoComplete="off"
        onChange={props.onSecretChange}
        onEnter={props.onSubmit}
        width="100%"
      />
      <Button
        label={t('@theorem.gate.auth.submit')}
        variant="primary"
        isDisabled={!props.secret.trim()}
        onClick={props.onSubmit}
      />
    </HStack>
  );
}

export type SignInAskProps = {
  gate: AuthGate;
  /** Signed in: as `AuthChallengeCardProps.onAuthenticated`. */
  onAuthenticated: (secret?: string) => void;
  /** "Not now": the call goes on without the sign-in. */
  onDecline: () => void;
  /** The answer on its way: `auth` after Continue, `deny` after Not now. */
  answering?: 'auth' | 'deny' | null;
};

/**
 * A sign-in the reply asks for, with no card: the reason, then Continue and Not now, drawn under
 * the reply's words. Continue opens an OAuth sign-in, or sends the key typed above it.
 */
export function SignInAsk(props: SignInAskProps) {
  return (
    <TheoremLabelsProvider>
      <SignInAskBody {...props} />
    </TheoremLabelsProvider>
  );
}

function SignInAskBody({ gate, onAuthenticated, onDecline, answering = null }: SignInAskProps) {
  const t = useLabels();
  const challenge = gate.authChallenge;
  const { authType, slot } = challenge;
  const authorizationUrl = signInPage(challenge.authorizationUrl);
  const [secret, setSecret] = useState('');
  const onOAuthComplete = useCallback(() => onAuthenticated(), [onAuthenticated]);
  const openSignIn = useOAuthPopup(slot, onOAuthComplete);
  const takesKey = authType !== 'oauth2';
  const canContinue = takesKey ? secret.trim() !== '' : authorizationUrl !== undefined;

  function proceed() {
    if (!takesKey) {
      if (authorizationUrl) openSignIn(authorizationUrl);
      return;
    }
    const value = secret.trim();
    if (!value) return;
    // why: The key goes to the server once; the browser keeps no copy.
    setSecret('');
    onAuthenticated(value);
  }

  const note = t('@theorem.gate.auth.secret_note').trim();
  return (
    <VStack gap={2}>
      <AuthChallengeDetails challenge={challenge} />
      {!takesKey && authorizationUrl === undefined ? (
        <Text color="secondary">{t('@theorem.gate.auth.no_oauth')}</Text>
      ) : null}
      {takesKey ? (
        <TextInput
          type="password"
          label={t(
            authType === 'api_key' ? '@theorem.gate.auth.api_key' : '@theorem.gate.auth.bearer',
          )}
          {...(note ? { description: note } : {})}
          value={secret}
          placeholder={t('@theorem.gate.auth.secret_placeholder', { slot })}
          autoComplete="off"
          onChange={setSecret}
          onEnter={proceed}
          isDisabled={answering !== null}
          width="100%"
        />
      ) : null}
      <HStack gap={2}>
        <Button
          label={t('@theorem.gate.auth.continue')}
          variant="primary"
          isDisabled={!canContinue || answering === 'deny'}
          isLoading={answering === 'auth'}
          onClick={proceed}
        />
        <Button
          label={t('@theorem.gate.auth.not_now')}
          variant="secondary"
          isDisabled={answering === 'auth'}
          isLoading={answering === 'deny'}
          onClick={onDecline}
        />
      </HStack>
    </VStack>
  );
}

/** Where a reply asked to sign in, once the person did and the call went on. */
export function SignedInLine({ service }: { service: string }) {
  return (
    <TheoremLabelsProvider>
      <SignedInWords service={service} />
    </TheoremLabelsProvider>
  );
}

function SignedInWords({ service }: { service: string }) {
  const t = useLabels();
  return (
    <HStack gap={2} align="center">
      <Icon icon={Icons.signedIn} size="sm" color="secondary" />
      <Text type="supporting" color="secondary">
        {t('@theorem.gate.auth.signed_in', { service })}
      </Text>
    </HStack>
  );
}
