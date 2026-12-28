import { Button } from '@astryxdesign/core/Button';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { useLocale } from '@astryxdesign/core/i18n';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { Text } from '@astryxdesign/core/Text';
import { Timestamp } from '@astryxdesign/core/Timestamp';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { VStack } from '@astryxdesign/core/VStack';
import { useMemo, useState } from 'react';
import type { TraceEntry, TraceReadValue } from '../client/trace-detail.ts';
import type { TraceSum, TraceTokenSum } from '../client/trace-view.ts';
import { type LabelText, workDuration } from './labels.ts';
import { useLabels } from './labels-provider.tsx';
import { keyedByContent } from './row-keys.ts';

/** Width of every label column in the panel's lists, so they line up. */
const TRACE_LABEL_PX = 120;

/** Formats for trace values, in the viewer's locale. */
export interface TraceFormat {
  t: LabelText;
  number(value: number): string;
  /** A count shortened, as `1.2K`. */
  compact(value: number): string;
  /** A share of one as a percentage. */
  percent(share: number): string;
  usd(value: number): string;
  duration(ms: number): string;
  list(items: readonly string[]): string;
  /** A total, worded as partial or estimated when it is. */
  sum(sum: TraceSum | TraceTokenSum, format: (value: number) => string): string;
}

export function useTraceFormat(): TraceFormat {
  const t = useLabels();
  const locale = useLocale();
  return useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    const usd = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 6,
    });
    const list = new Intl.ListFormat(locale, { type: 'conjunction' });
    const compact = new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    const percent = new Intl.NumberFormat(locale, { style: 'percent' });
    return {
      t,
      number: (value) => number.format(value),
      compact: (value) => compact.format(value),
      percent: (share) => percent.format(share),
      usd: (value) => usd.format(value),
      duration: (ms) => workDuration(t, ms),
      list: (items) => list.format(items),
      sum(total, format) {
        const value =
          'estimated' in total && total.estimated
            ? t('@theorem.panel.trace.about', { value: format(total.value) })
            : format(total.value);
        return total.complete ? value : t('@theorem.panel.trace.at_least', { value });
      },
    };
  }, [t, locale]);
}

/** A value as it was stored, with its references rebuilt, shown on click. */
function StoredText({ value }: { value: Extract<TraceReadValue, { kind: 'stored' }> }) {
  const { t } = useTraceFormat();
  const [isShown, setIsShown] = useState(false);
  return (
    <VStack gap={1}>
      <Button
        label={t(isShown ? '@theorem.panel.trace.hide_text' : '@theorem.panel.trace.show_text')}
        variant="ghost"
        size="sm"
        aria-expanded={isShown}
        onClick={() => setIsShown((shown) => !shown)}
      />
      {isShown ? (
        <CodeBlock code={value.code} language={value.language} isWrapped size="sm" hasCopyButton />
      ) : null}
    </VStack>
  );
}

function formatNumber(
  format: TraceFormat,
  { value, unit }: Extract<TraceReadValue, { kind: 'number' }>,
): string {
  switch (unit) {
    case 'usd':
      return format.usd(value);
    case 'duration':
      return format.duration(value);
    case 'none':
      return format.number(value);
  }
}

/** One attribute value as its reading says; an option has its meaning on hover. */
function TraceValue({ value }: { value: TraceReadValue }) {
  const format = useTraceFormat();
  switch (value.kind) {
    case 'option':
      return (
        <Tooltip content={value.doc}>
          <Text>{value.label}</Text>
        </Tooltip>
      );
    case 'text':
      return <Text wordBreak="break-word">{value.text}</Text>;
    case 'time':
      return <Timestamp value={value.ms} format="system_date_time" size="base" color="primary" />;
    case 'flag':
      return (
        <Text>{format.t(value.isOn ? '@theorem.panel.trace.yes' : '@theorem.panel.trace.no')}</Text>
      );
    case 'number':
      return <Text hasTabularNumbers>{formatNumber(format, value)}</Text>;
    case 'list':
      return <Text>{format.list(value.items)}</Text>;
    case 'groups':
      return (
        <VStack gap={2}>
          {keyedByContent(value.groups, (group) => JSON.stringify(group)).map(
            ({ item: group, key }) => (
              <TraceEntryList key={key} entries={group} />
            ),
          )}
        </VStack>
      );
    case 'stored':
      return <StoredText value={value} />;
  }
}

/** Attributes as label and value rows. */
export function TraceEntryList({ entries }: { entries: readonly TraceEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <MetadataList columns="single" label={{ position: 'start', width: TRACE_LABEL_PX }}>
      {entries.map((entry) => (
        <MetadataListItem key={entry.key} label={entry.label}>
          <TraceValue value={entry.value} />
        </MetadataListItem>
      ))}
    </MetadataList>
  );
}
