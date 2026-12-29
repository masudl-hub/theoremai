import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { Item } from '@astryxdesign/core/Item';
import { useLocale } from '@astryxdesign/core/i18n';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { Tooltip as HoverTip } from '@astryxdesign/core/Tooltip';
import { VStack } from '@astryxdesign/core/VStack';
import { TRACE_ATTRIBUTE_GROUPS, TRACE_FIELDS } from '@theoremjs/agents';
import { type ReactNode, useMemo } from 'react';
import {
  type TraceMessage,
  type TraceMessagePart,
  type TracePanelBody,
  type TraceReadEvent,
  type TraceSpanRecord,
  type TraceToolOffer,
  traceCost,
  traceName,
  tracePanels,
  traceSpanRecord,
  traceStatusMessage,
} from '../client/trace-detail.ts';
import { traceActor, traceOutcome } from '../client/trace-story.ts';
import type { TraceNode } from '../client/trace-view.ts';
import { Icons } from './icons.ts';
import { keyedByContent } from './row-keys.ts';
import { ShapedData } from './ShapedData.tsx';
import { PanePanel, Prose } from './SidePanel.tsx';
import { ActorMark } from './TraceStory.tsx';
import { TraceEntryList, useTraceFormat } from './TraceValues.tsx';
import { countedTitle } from './trace-rules.ts';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Collapsible defaultIsOpen={false} trigger={<Text weight="medium">{title}</Text>}>
      {children}
    </Collapsible>
  );
}

function EventList({ events }: { events: readonly TraceReadEvent[] }) {
  const format = useTraceFormat();
  return (
    <VStack gap={3}>
      {keyedByContent(events, (event) => `${event.label}:${String(event.offsetMs)}`).map(
        ({ item: event, key }) => (
          <VStack key={key} gap={1}>
            <HStack gap={2} align="center">
              <Text weight="medium">{event.label}</Text>
              <Text type="supporting" hasTabularNumbers>
                {format.t('@theorem.panel.trace.offset', {
                  duration: format.duration(event.offsetMs),
                })}
              </Text>
            </HStack>
            <TraceEntryList entries={event.entries} />
          </VStack>
        ),
      )}
    </VStack>
  );
}

function LinkList({ links }: { links: TraceSpanRecord['links'] }) {
  return (
    <VStack gap={3}>
      {keyedByContent(links, (link) => JSON.stringify(link)).map(({ item: link, key }) => (
        <TraceEntryList key={key} entries={link} />
      ))}
    </VStack>
  );
}

/** What the span was, how long it took, what it cost, and when it started. */
function spanFacts(
  node: TraceNode,
  turnStartMs: number,
  format: ReturnType<typeof useTraceFormat>,
): string {
  const cost = traceCost(node);
  return [
    node.meta.label,
    format.duration(node.durationMs),
    ...(cost !== undefined ? [format.usd(cost)] : []),
    format.t('@theorem.panel.trace.offset', {
      duration: format.duration(node.startMs - turnStartMs),
    }),
  ].join(format.t('@theorem.panel.trace.separator'));
}

function OutcomeBadge({ outcome }: { outcome: ReturnType<typeof traceOutcome> }) {
  if (!outcome) return null;
  return (
    <HoverTip content={outcome.doc ?? outcome.label}>
      <Badge variant={outcome.tone} label={outcome.label} />
    </HoverTip>
  );
}

/** The span's status message, unless the outcome badge already says it. */
function StatusMessage({
  node,
  outcome,
}: {
  node: TraceNode;
  outcome: ReturnType<typeof traceOutcome>;
}) {
  const message = traceStatusMessage(node, outcome);
  if (message === undefined) return null;
  return <Text color="secondary">{message}</Text>;
}

/** Back (or close), then who acted, what it was, how it ended, how long it took, and what it cost. */
function SpanHeader({
  node,
  turnStartMs,
  onBack,
  isClose,
}: {
  node: TraceNode;
  turnStartMs: number;
  onBack: () => void;
  isClose: boolean;
}) {
  const format = useTraceFormat();
  const outcome = traceOutcome(node);
  return (
    <VStack gap={2}>
      <HStack>
        <Button
          label={format.t(isClose ? '@theorem.panel.trace.close' : '@theorem.panel.trace.back')}
          variant="ghost"
          size="sm"
          icon={<Icon icon={isClose ? Icons.close : Icons.back} />}
          onClick={onBack}
        />
      </HStack>
      <Item
        startContent={<ActorMark actor={traceActor(node)} />}
        label={<Text weight="semibold">{traceName(node)}</Text>}
        description={spanFacts(node, turnStartMs, format)}
        endContent={<OutcomeBadge outcome={outcome} />}
        align="start"
      />
      <StatusMessage node={node} outcome={outcome} />
    </VStack>
  );
}

/** One message part: its text, or a tool call's name and arguments, or what a tool returned. */
function PartView({ part }: { part: TraceMessagePart }) {
  switch (part.kind) {
    case 'text':
      return <Prose text={part.text} />;
    case 'call':
      return (
        <VStack gap={1}>
          <Text weight="medium">{part.name}</Text>
          <ShapedData value={part.input} />
        </VStack>
      );
    case 'data':
      return <ShapedData value={part.value} />;
  }
}

/** Messages as the model saw them: each one's role, then its parts. */
function MessageList({ messages }: { messages: readonly TraceMessage[] }) {
  return (
    <VStack gap={3}>
      {keyedByContent(messages, (message) => JSON.stringify(message)).map(
        ({ item: message, key }) => (
          <VStack key={key} gap={1}>
            <HStack>
              <Token label={message.role} size="sm" color="gray" />
            </HStack>
            {keyedByContent(message.parts, (part) => JSON.stringify(part)).map(
              ({ item: part, key: partKey }) => (
                <PartView key={partKey} part={part} />
              ),
            )}
          </VStack>
        ),
      )}
    </VStack>
  );
}

/** Content folded under a title, with its count when it is a list. */
function Folded({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  const locale = useLocale();
  return (
    <Collapsible
      defaultIsOpen={false}
      trigger={<Text weight="medium">{countedTitle(locale, title, count)}</Text>}
    >
      <Card padding={3} variant="muted" style={{ background: 'var(--color-background-surface)' }}>
        {children}
      </Card>
    </Collapsible>
  );
}

/** The system prompt a model call was sent, part by part. */
function SystemInstructions({ texts }: { texts: readonly string[] }) {
  return (
    <VStack gap={3}>
      {keyedByContent(texts, (text) => text).map(({ item: text, key }) => (
        <Prose key={key} text={text} />
      ))}
    </VStack>
  );
}

/** The tools a model call was offered: each one's name, what it does, and what it takes. */
function ToolOffers({ tools }: { tools: readonly TraceToolOffer[] }) {
  return (
    <VStack gap={3}>
      {keyedByContent(tools, (tool) => tool.name).map(({ item: tool, key }) => (
        <VStack key={key} gap={1}>
          <Text weight="medium">{tool.name}</Text>
          {tool.description === undefined ? null : (
            <Text color="secondary">{tool.description}</Text>
          )}
          {tool.parameters === undefined ? null : <ShapedData value={tool.parameters} />}
        </VStack>
      ))}
    </VStack>
  );
}

function PanelBody({ body }: { body: TracePanelBody }) {
  switch (body.kind) {
    case 'prose':
      return <Prose text={body.text} />;
    case 'data':
      return <ShapedData value={body.value} />;
    case 'messages':
      return <MessageList messages={body.messages} />;
    case 'texts':
      return <SystemInstructions texts={body.texts} />;
    case 'tools':
      return <ToolOffers tools={body.tools} />;
  }
}

/** How many things a folded panel's title counts. */
function panelCount(body: TracePanelBody): { count?: number } {
  if (body.kind === 'messages') return { count: body.messages.length };
  return body.kind === 'tools' ? { count: body.tools.length } : {};
}

/** What went in and what came out, read the way a person would: text, messages, or a tool's data. */
function SpanIO({ node }: { node: TraceNode }) {
  const panels = useMemo(() => tracePanels(node), [node]);
  return panels.map(({ attribute, title, doc, isFolded, body }) =>
    isFolded ? (
      <Folded key={attribute} title={title} {...panelCount(body)}>
        <PanelBody body={body} />
      </Folded>
    ) : (
      <PanePanel key={attribute} title={title} {...(doc !== undefined && { doc })}>
        <PanelBody body={body} />
      </PanePanel>
    ),
  );
}

/** One span in full: who acted and how it ended, what went in and came out, its tokens, then every detail it recorded. */
export function TraceSpanDetail({
  node,
  turnStartMs,
  isClose = false,
  onBack,
  onOpen,
}: {
  node: TraceNode;
  turnStartMs: number;
  /** In the wide panel the span sits beside the turn: close, not back. */
  isClose?: boolean;
  onBack: () => void;
  onOpen: (node: TraceNode) => void;
}) {
  const format = useTraceFormat();
  const { t } = format;
  const details = useMemo(() => traceSpanRecord(node), [node]);
  const { usage, resource, metadata } = details;
  return (
    <VStack gap={4}>
      <SpanHeader node={node} turnStartMs={turnStartMs} onBack={onBack} isClose={isClose} />
      <SpanIO node={node} />
      {usage ? (
        <PanePanel
          title={TRACE_ATTRIBUTE_GROUPS.usage.label}
          doc={TRACE_ATTRIBUTE_GROUPS.usage.doc}
        >
          <TraceEntryList entries={usage} />
        </PanePanel>
      ) : null}
      {node.children.length > 0 ? (
        <PanePanel title={TRACE_FIELDS.children.label} doc={TRACE_FIELDS.children.doc}>
          <VStack gap={0}>
            {node.children.map((child) => (
              <Item
                key={child.id}
                startContent={<ActorMark actor={traceActor(child)} />}
                label={traceName(child)}
                description={child.meta.label}
                endContent={
                  <Text type="supporting" hasTabularNumbers>
                    {format.duration(child.durationMs)}
                  </Text>
                }
                density="compact"
                onClick={() => onOpen(child)}
              />
            ))}
          </VStack>
        </PanePanel>
      ) : null}
      <Collapsible
        defaultIsOpen={false}
        trigger={<Text weight="medium">{t('@theorem.panel.trace.details')}</Text>}
      >
        <VStack gap={3}>
          <TraceEntryList entries={details.fields} />
          {details.sections.map((section) => (
            <Section key={section.key} title={section.title ?? t('@theorem.panel.trace.other')}>
              <TraceEntryList entries={section.entries} />
            </Section>
          ))}
          {details.events.length > 0 ? (
            <Section title={TRACE_FIELDS.events.label}>
              <EventList events={details.events} />
            </Section>
          ) : null}
          {details.links.length > 0 ? (
            <Section title={TRACE_FIELDS.links.label}>
              <LinkList links={details.links} />
            </Section>
          ) : null}
          {resource ? (
            <Section title={TRACE_FIELDS.resource.label}>
              <TraceEntryList entries={resource} />
            </Section>
          ) : null}
          {metadata ? (
            <Section title={TRACE_FIELDS.metadata.label}>
              <TraceEntryList entries={metadata} />
            </Section>
          ) : null}
        </VStack>
      </Collapsible>
    </VStack>
  );
}
