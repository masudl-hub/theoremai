import { useChatStreamScroll } from '@astryxdesign/core/Chat';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { StackItem } from '@astryxdesign/core/Stack';
import { VStack } from '@astryxdesign/core/VStack';
import {
  type LiveCaptionState,
  type LiveCaptionTurn,
  liveCaptionStreaming,
  liveCaptionTranscript,
} from '@theoremjs/web/client';
import { type ReactNode, useEffect, useRef } from 'react';
import { ChatComposerBar } from './ChatComposerBar.tsx';
import { ChatTranscript } from './ChatTranscript.tsx';
import { Icons } from './icons.ts';
import type { ToolLabelCase } from './labels.ts';
import { TheoremLabelsProvider, useLabels } from './labels-provider.tsx';
import { PanelScroll } from './SidePanel.tsx';

export type LiveCaptionsPanelProps = {
  /** Profile handle. The transcript shows it as the agent's name. */
  handle: string;
  captions: LiveCaptionState;
  pastCalls: readonly (readonly LiveCaptionTurn[])[];
  draftText: string;
  onDraftTextChange: (text: string) => void;
  onSubmit: (text: string) => void;
  /** Off while no call is connected. */
  isDisabled: boolean;
  /** Omit the text field when the profile takes no text. */
  showComposer?: boolean;
  /** How a tool's activity label is cased in the captions; see `ChatTranscriptProps.toolLabelCase`. */
  toolLabelCase?: ToolLabelCase;
  /** Drawn above the transcript. The live runner puts the camera here. */
  leading?: ReactNode;
  /** Drawn in place of the text composer; `null` draws none. Left out, Theorem's composer. */
  composer?: ReactNode;
  /** Drawn while there are no captions; `null` draws none. Left out, Theorem's empty state. */
  empty?: ReactNode;
};

/**
 * The live call's captions: the chat transcript, an empty state, and the text
 * composer. The same panel the live runner docks on the right.
 */
export function LiveCaptionsPanel(props: LiveCaptionsPanelProps) {
  return (
    <TheoremLabelsProvider toolLabelCase={props.toolLabelCase}>
      <LiveCaptionsBody {...props} />
    </TheoremLabelsProvider>
  );
}

function LiveCaptionsBody({
  handle,
  captions,
  pastCalls,
  draftText,
  onDraftTextChange,
  onSubmit,
  isDisabled,
  showComposer = true,
  leading,
  composer: hostComposer,
  empty: hostEmpty,
}: LiveCaptionsPanelProps) {
  const t = useLabels();
  const agentName = t('@theorem.agent.handle', { handle });
  const { blocks, callStarts } = liveCaptionTranscript(pastCalls, captions);
  const newSession = t('@theorem.live.new_session');
  const dividers = Object.fromEntries(callStarts.map((id) => [id, newSession]));
  const standardComposer = showComposer ? (
    <ChatComposerBar
      handle={handle}
      draftText={draftText}
      onDraftTextChange={onDraftTextChange}
      onSubmit={onSubmit}
      isDisabled={isDisabled}
    />
  ) : null;
  const composer = hostComposer === undefined ? standardComposer : hostComposer;
  const empty =
    hostEmpty === undefined ? (
      <VStack height="100%" vAlign="center" padding={4}>
        <EmptyState
          icon={<Icon icon={Icons.captions} size="lg" color="secondary" />}
          title={t('@theorem.panel.captions.empty.title')}
          description={t('@theorem.panel.captions.empty.description')}
          isCompact
        />
      </VStack>
    ) : (
      hostEmpty
    );

  return (
    <VStack height="100%">
      {leading}
      <StackItem size="fill">
        {blocks.length > 0 ? (
          <Following label={t('@theorem.panel.captions.name')}>
            <ChatTranscript
              blocks={blocks}
              dividers={dividers}
              handle={agentName}
              streaming={liveCaptionStreaming(captions)}
            />
          </Following>
        ) : (
          empty
        )}
      </StackItem>
      {composer}
    </VStack>
  );
}

/** The captions' scroller: it stays at the newest words until the person scrolls up. */
function Following({ label, children }: { label: string; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const { scrollIfLocked } = useChatStreamScroll({ scrollRef: scroller });
  useEffect(() => {
    const grown = new ResizeObserver(scrollIfLocked);
    if (words.current) grown.observe(words.current);
    return () => grown.disconnect();
  }, [scrollIfLocked]);
  return (
    <PanelScroll label={label} scrollerRef={scroller}>
      <div ref={words}>{children}</div>
    </PanelScroll>
  );
}
