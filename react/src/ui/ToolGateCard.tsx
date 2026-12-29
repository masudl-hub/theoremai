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
import { isOAuthComplete, OAUTH_CHANNEL } from '@theoremjs/web/client';
import { type CSSProperties, type ReactNode, useCallback, useEffect, useState } from 'react';
import { approvalHeading, approvalInput } from './approval-heading.ts';
import { Icons, type TheoremIconGlyph } from './icons.ts';
import { TheoremLabelsProvider, useLabels } from './labels-provider.tsx';
import {
  type SignInAnswering,
  type SignInForm,
  type SignInKeyField,
  signInButtons,
  signInForm,
  signInKey,
  signInTitle,
} from './sign-in-rules.ts';

export type ToolDecision = ToolDecisionAction;

/** The widest a gate card gets, in pixels. */
export const GATE_CARD_WIDTH = 400;
/** why: A focused title shows no ring; the focus is for screen readers, as on Astryx's DialogHeader. */
const TITLE_FOCUS: CSSProperties = { outline: 'none' };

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
  const args = approvalInput(gate, input);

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

/** What the sign-in is for, and that there is no way to do it here when there is none. */
function SignInDetails({ form }: { form: SignInForm }) {
  return (
    <>
      <Text color="secondary">{form.detail}</Text>
      {form.resource ? (
        <Text type="supporting" color="secondary">
          {form.resource}
        </Text>
      ) : null}
      {form.scopes.length > 0 ? (
        <HStack gap={1} wrap="wrap">
          {form.scopes.map((scope) => (
            <Token key={scope} label={scope} size="sm" />
          ))}
        </HStack>
      ) : null}
      {form.unavailable ? <Text color="secondary">{form.unavailable}</Text> : null}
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

/** The key as it is typed. `take` gives it once: it goes to the server, and the browser keeps no copy. */
function useTypedKey() {
  const [typed, setTyped] = useState('');
  const take = () => {
    const key = signInKey(typed);
    if (key !== null) setTyped('');
    return key;
  };
  return { typed, setTyped, take };
}

function KeyInput({
  field,
  typed,
  isDisabled = false,
  onType,
  onEnter,
}: {
  field: SignInKeyField;
  typed: string;
  isDisabled?: boolean;
  onType: (typed: string) => void;
  onEnter: () => void;
}) {
  return (
    <TextInput
      type="password"
      label={field.name}
      {...(field.note ? { description: field.note } : {})}
      value={typed}
      placeholder={field.placeholder}
      autoComplete="off"
      onChange={onType}
      onEnter={onEnter}
      isDisabled={isDisabled}
      width="100%"
    />
  );
}

function AuthChallengeBody({
  gate,
  toolName,
  onAuthenticated,
  submitted = false,
  onDecline,
}: AuthChallengeCardProps) {
  const t = useLabels();
  const { slot } = gate.authChallenge;
  const form = signInForm(t, gate.authChallenge, submitted);
  const onOAuthComplete = useCallback(() => onAuthenticated?.(), [onAuthenticated]);
  const openSignIn = useOAuthPopup(slot, onOAuthComplete);
  return (
    <ActionCard
      title={signInTitle(t, toolName)}
      tag={
        form.tag ? (
          <Text type="supporting" textWrap="nowrap">
            {form.tag}
          </Text>
        ) : null
      }
    >
      <SignInDetails form={form} />
      {submitted ? (
        <Badge variant="success" label={t('@theorem.gate.auth.provided', { slot })} />
      ) : (
        <AuthAction form={form} onKey={onAuthenticated} onOpenSignIn={openSignIn} />
      )}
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

function AuthAction({
  form,
  onKey,
  onOpenSignIn,
}: {
  form: SignInForm;
  onKey: ((key: string) => void) | undefined;
  onOpenSignIn: (url: string) => void;
}) {
  const t = useLabels();
  const { typed, setTyped, take } = useTypedKey();
  const { key: field, page } = form;
  if (field) {
    const submit = () => {
      const key = take();
      if (key !== null) onKey?.(key);
    };
    return (
      <HStack gap={2} align="end">
        <KeyInput field={field} typed={typed} onType={setTyped} onEnter={submit} />
        <Button
          label={t('@theorem.gate.auth.submit')}
          variant="primary"
          isDisabled={!signInButtons(form, typed).canSignIn}
          onClick={submit}
        />
      </HStack>
    );
  }
  if (page === undefined) return null;
  return (
    <HStack justify="end">
      <Button
        label={t('@theorem.gate.auth.authorize')}
        variant="primary"
        onClick={() => onOpenSignIn(page)}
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
  answering?: SignInAnswering | null;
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
  const form = signInForm(t, gate.authChallenge);
  const { typed, setTyped, take } = useTypedKey();
  const onOAuthComplete = useCallback(() => onAuthenticated(), [onAuthenticated]);
  const openSignIn = useOAuthPopup(gate.authChallenge.slot, onOAuthComplete);
  const { canSignIn, canDecline } = signInButtons(form, typed, answering ?? undefined);

  function proceed() {
    if (!canSignIn) return;
    if (form.page) return openSignIn(form.page);
    const key = take();
    if (key !== null) onAuthenticated(key);
  }

  return (
    <VStack gap={2}>
      <SignInDetails form={form} />
      {form.key ? (
        <KeyInput
          field={form.key}
          typed={typed}
          isDisabled={answering !== null}
          onType={setTyped}
          onEnter={proceed}
        />
      ) : null}
      <HStack gap={2}>
        <Button
          label={t('@theorem.gate.auth.continue')}
          variant="primary"
          // why: A button that loads takes no press, and disabled it would not show as loading.
          isDisabled={!canSignIn && answering !== 'auth'}
          isLoading={answering === 'auth'}
          onClick={proceed}
        />
        <Button
          label={t('@theorem.gate.auth.not_now')}
          variant="secondary"
          isDisabled={!canDecline && answering !== 'deny'}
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
