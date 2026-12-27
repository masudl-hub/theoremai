import { Button } from '@astryxdesign/core/Button';
import type { InputStatus } from '@astryxdesign/core/Field';
import { FieldStatus } from '@astryxdesign/core/FieldStatus';
import { HoverCard } from '@astryxdesign/core/HoverCard';
import { HStack } from '@astryxdesign/core/HStack';
import { useClipboard } from '@astryxdesign/core/hooks';
import { Icon, type IconType } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { MultiSelector } from '@astryxdesign/core/MultiSelector';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Section } from '@astryxdesign/core/Section';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import {
  Selector,
  SelectorOption,
  type SelectorOptionData,
  type SelectorOptionType,
} from '@astryxdesign/core/Selector';
import { Slider } from '@astryxdesign/core/Slider';
import { StackItem } from '@astryxdesign/core/Stack';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { Tokenizer } from '@astryxdesign/core/Tokenizer';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { VStack } from '@astryxdesign/core/VStack';
import {
  IconArrowBackUp,
  IconCheck,
  IconCode,
  IconCopy,
  IconPlus,
  IconX,
} from '@tabler/icons-react';
import { fieldMeta } from '@theoremjs/agents';
import type { FieldMeta } from '@theoremjs/agents/schema';
import { lazy, type ReactNode, Suspense, useContext, useState } from 'react';
import {
  draftKey,
  originLabel,
  originPlace,
  originShortLabel,
  STUDIO_PROFILE_TYPES,
} from '../mod.ts';
import type { SettingOrigin } from '../server/save-wire.ts';
import {
  ISSUE_ROW_ATTRIBUTE,
  ListBadges,
  SaidOrigin,
  useFieldStatus,
  useRowOrigin,
} from './inspector-context.ts';
import { type Entry, entriesOf, entriesText } from './lib/entries.ts';
import { tabFills } from './lib/tab-fills.ts';

/**
 * Inspector building blocks: captioned sections of label-and-control rows, after Astryx's
 * canvas editor template. Every control is `sm` and hides its own label, because the row's
 * label column names it; that column is one fixed width, so every control starts on one edge.
 */

/**
 * The label column, wide enough for the longest label ("Temperature", "Attachments") on one line.
 * The template's is 80, which fits its shorter labels.
 */
export const LABEL_COLUMN = 96;

/** What a row says about its field: the catalog entry at `path`, or `meta` in its place. */
interface Described {
  /** The field's place in the profile: its catalog path, which also finds where the files set it. */
  path: string;
  /**
   * What the field is, for one the catalog has no entry for at `path`: a protocol's own option, or
   * a setting that shares its path with others.
   */
  meta?: FieldMeta;
}

function describedBy({ path, meta }: Described): FieldMeta | undefined {
  return meta ?? fieldMeta(path);
}

/**
 * Whether the field must be set, and what leaving it out does. `isRequired` overrides it for a
 * field required only in some cases, saying whether it is now.
 */
function presence(described: Described, isRequired?: boolean) {
  const meta = describedBy(described);
  const required = isRequired ?? meta?.required === true;
  return { required, unset: required ? undefined : meta?.unset };
}

/**
 * Controls the project's files set in code: they show their value and take no edit. A disabled
 * fieldset turns off every control inside it, whatever kind it is.
 */
export function SetInCode({ children }: { children: ReactNode }) {
  return (
    <fieldset disabled className="inspector-set-in-code">
      {children}
    </fieldset>
  );
}

/**
 * Under a value the files set in code: one quiet line saying what sets it. Clicking it opens that
 * line in the builder's editor. Hovering shows the whole of it, with the full path to copy when
 * no editor opens.
 */
export function OriginLine({ origin, onOpen }: { origin: SettingOrigin; onOpen: () => void }) {
  const { copy, isCopied } = useClipboard();
  const place = originPlace(origin);
  const label = originLabel(origin);
  const line = (
    <>
      <Icon icon={IconCode} size="sm" />
      <span className="inspector-origin-text">{originShortLabel(origin)}</span>
    </>
  );
  return (
    <HoverCard
      label={place ? `${label} · ${place}` : label}
      hasHoverIndication={false}
      className="inspector-origin-trigger"
      content={
        <VStack gap={1}>
          <Text type="supporting">{label}</Text>
          {place && (
            <HStack gap={2} vAlign="center">
              <Text type="code" size="sm">
                {place}
              </Text>
              <IconButton
                label={isCopied ? 'Copied' : 'Copy path'}
                variant="ghost"
                size="sm"
                icon={<Icon icon={isCopied ? IconCheck : IconCopy} size="sm" />}
                onClick={() => {
                  copy(place);
                }}
              />
            </HStack>
          )}
        </VStack>
      }
    >
      {place ? (
        <button type="button" className="inspector-origin" onClick={onOpen}>
          {line}
        </button>
      ) : (
        <div className="inspector-origin">{line}</div>
      )}
    </HoverCard>
  );
}

/**
 * A captioned group of rows. The panel stays at zero padding and each section carries the gutter.
 * Transparent, so the panel's own surface shows through. The title shows the catalog entry of the
 * field the section edits (`path`) on hover, as a row's label does. Under it, `note`: only what
 * the catalog does not say, such as how the editor or the studio treats the field.
 */
/** Rows of `path`. A field the files set in code says so once, and its rows take no edit. */
export function OwnField({ path, children }: { path?: string; children: ReactNode }) {
  const found = useRowOrigin(path);
  if (!found || found.said) return children;
  return (
    <SaidOrigin value={found.origin}>
      <OriginLine origin={found.origin} onOpen={found.open} />
      <SetInCode>
        <VStack gap={3}>{children}</VStack>
      </SetInCode>
    </SaidOrigin>
  );
}

export function InspectorSection({
  title,
  path,
  hint,
  note,
  children,
}: {
  title?: string;
  path?: string;
  /** The title's hover, for a section no one catalog field describes. */
  hint?: string;
  note?: string;
  children: ReactNode;
}) {
  const heading = title && (
    <Text type="label" weight="semibold">
      {title}
    </Text>
  );
  return (
    <Section variant="transparent" padding={3}>
      <VStack gap={3}>
        <VStack gap={1} hAlign="start">
          {heading && title && path !== undefined && (
            <CatalogHover label={title} path={path}>
              {heading}
            </CatalogHover>
          )}
          {heading && title && path === undefined && hint !== undefined && (
            <HoverCard
              label={title}
              content={
                <VStack maxWidth={280}>
                  <Text>{hint}</Text>
                </VStack>
              }
            >
              {heading}
            </HoverCard>
          )}
          {heading && path === undefined && hint === undefined && heading}
          {note && <Text type="supporting">{note}</Text>}
        </VStack>
        <OwnField path={path}>{children}</OwnField>
      </VStack>
    </Section>
  );
}

/**
 * The name of a group of rows inside a section. Astryx's ladder, top down: the page title is 14
 * bold, a section title 14 semibold, this 12 semibold in primary, a row label 12 regular in
 * secondary. `hint` says what the group is, on hover.
 */
export function InspectorGroupTitle({ title, hint }: { title: string; hint?: string }) {
  const heading = (
    <Text type="supporting" weight="semibold" color="primary">
      {title}
    </Text>
  );
  return hint ? <Tooltip content={hint}>{heading}</Tooltip> : heading;
}

/**
 * `children`, with the field's entry on hover: what it does, then its options as
 * tokens (or its type, when it has none), when it's required or what leaving it out does. The
 * profile types that take it are only named when one the studio offers can't.
 */
function CatalogHover({
  label,
  path,
  meta: own,
  children,
}: {
  label: string;
  children: ReactNode;
} & Described) {
  const meta = describedBy({ path, meta: own });
  if (!meta) return children;
  const scope = meta.profileTypes;
  // why: Decisions are the odd one out: they take little of the schema, so "not on decisions" is
  // assumed, and only a narrower scope is worth saying.
  const agents = STUDIO_PROFILE_TYPES.filter((type) => type !== 'decision');
  const takes = agents.filter((type) => !scope || scope.includes(type));
  const scoped = takes.length < agents.length ? takes : undefined;
  return (
    <HoverCard
      label={label}
      content={
        <VStack gap={2} maxWidth={280}>
          <Text>{meta.doc}</Text>
          <HStack gap={1} wrap="wrap">
            {(meta.options ?? [meta.type]).map((option) => (
              <Token key={option} label={option} size="sm" />
            ))}
          </HStack>
          {meta.optionNote && (
            <Text type="supporting" color="secondary">
              {meta.optionNote}
            </Text>
          )}
          {typeof meta.required === 'string' && (
            <Text type="supporting" color="secondary">{`Required ${meta.required}.`}</Text>
          )}
          {meta.unset && (
            <Text type="supporting" color="secondary">{`Left out: ${meta.unset}.`}</Text>
          )}
          {scoped && (
            <Text
              type="supporting"
              color="secondary"
            >{`Only on ${scoped.join(', ')} profiles.`}</Text>
          )}
        </VStack>
      }
    >
      {children}
    </HoverCard>
  );
}

/** A row's label, 12 regular in secondary, with "Required" under it when `isRequired`, and its catalog entry on hover. */
function RowLabel({
  label,
  path,
  meta,
  isRequired,
}: {
  label: string;
  isRequired: boolean;
} & Described) {
  return (
    <CatalogHover label={label} path={path} meta={meta}>
      <VStack gap={0}>
        <Text type="supporting" color="secondary">
          {label}
        </Text>
        {isRequired && (
          <Text type="supporting" color="placeholder">
            Required
          </Text>
        )}
      </VStack>
    </CatalogHover>
  );
}

/** The height of a row's control, which its label centres on when a note makes the row taller. */
const CONTROL_HEIGHT = 28;

/**
 * One row: the label column, then the controls for it. `path` is the field's schema catalog path;
 * `hasIssue` marks the row for the issue pill. With `hasNote`, a note sits under the control, so the
 * label stays beside the control and not halfway down the note.
 */
export function InspectorRow({
  label,
  path,
  meta,
  isRequired = false,
  hasIssue,
  hasNote = false,
  children,
}: {
  label: string;
  /** Notes "Required" under the label. */
  isRequired?: boolean;
  hasIssue?: boolean;
  hasNote?: boolean;
  children: ReactNode;
} & Described) {
  // A value the files set in code shows, takes no edit, and says where it is set. A row inside a
  // section or a node that already said so only takes no edit.
  const found = useRowOrigin(path);
  const set = found && !found.said ? found : undefined;
  const tall = hasNote || set !== undefined;
  const row = (
    <HStack gap={1} vAlign={hasNote ? 'start' : 'center'}>
      {children}
    </HStack>
  );
  const controls = found ? <SetInCode>{row}</SetInCode> : row;
  return (
    <HStack
      gap={2}
      vAlign={tall ? 'start' : 'center'}
      {...{ [ISSUE_ROW_ATTRIBUTE]: hasIssue || undefined }}
    >
      <StackItem size="static">
        <HStack width={LABEL_COLUMN} minHeight={tall ? CONTROL_HEIGHT : undefined} vAlign="center">
          <RowLabel label={label} path={path} meta={meta} isRequired={isRequired} />
        </HStack>
      </StackItem>
      <StackItem size="fill">
        {set ? (
          <VStack gap={1}>
            {controls}
            <OriginLine origin={set.origin} onOpen={set.open} />
          </VStack>
        ) : (
          controls
        )}
      </StackItem>
    </HStack>
  );
}

/** Says whether the row's field is required now, for one required only in some cases. */
export type IsRequired = { isRequired?: boolean };

/** What a field row takes: its label, what describes it, and the draft field whose issues show on it. */
export type FieldRowProps = {
  label: string;
  /** The draft field whose issues show on this row. */
  field?: string;
} & Described &
  IsRequired;

/**
 * A field row's issue status and presence, and the props its one control shares: labelled but with
 * the label hidden, since the row shows it.
 */
export function useFieldRow({ label, path, meta, field, isRequired }: FieldRowProps) {
  const status = useFieldStatus()(field);
  const { required, unset } = presence({ path, meta }, isRequired);
  const control = { label, status, isLabelHidden: true, isRequired: required, size: 'sm' as const };
  return { status, required, unset, control };
}

/** A field row whose one control fills the width beside the label. */
function FillRow({
  label,
  path,
  meta,
  required,
  status,
  note,
  children,
}: {
  label: string;
  required: boolean;
  status?: InputStatus;
  /** A note of the row's own, shown under the control when the field has no issue. */
  note?: InputStatus;
  children: ReactNode;
} & Described) {
  return (
    <InspectorRow
      label={label}
      path={path}
      meta={meta}
      isRequired={required}
      hasIssue={status !== undefined}
      hasNote={Boolean((status ?? note)?.message)}
    >
      <StackItem size="fill">{children}</StackItem>
    </InspectorRow>
  );
}

/**
 * The names and values of an object the draft holds as JSON text, a row each. The rows are kept
 * here while they are typed, since a row with no name is no part of the object yet, and start
 * again from `value` when something else changes it. `typed` takes any JSON as a value.
 */
export function EntriesRow({
  label,
  noun,
  path,
  field,
  value,
  typed = false,
  namePlaceholder,
  valuePlaceholder,
  onChange,
}: {
  label: string;
  /** What one row is: "Header" gives "Add header" and "Header 1 name". */
  noun: string;
  path: string;
  /** The draft field whose issues show on this row. */
  field: string;
  value: string;
  typed?: boolean;
  namePlaceholder: string;
  valuePlaceholder: string;
  onChange: (next: string) => void;
}) {
  const status = useFieldStatus()(field);
  const [entries, setEntries] = useState(() => entriesOf(value, typed));
  const [held, setHeld] = useState(value);
  if (value !== held) {
    setHeld(value);
    setEntries(entriesOf(value, typed));
  }
  const change = (next: Entry[]) => {
    const text = entriesText(next, typed);
    setEntries(next);
    setHeld(text);
    onChange(text);
  };
  return (
    <VStack gap={1}>
      <Tooltip content={fieldMeta(path)?.doc} hasHoverIndication={false}>
        <Text type="label" weight="semibold">
          {label}
        </Text>
      </Tooltip>
      {entries.map((entry, at) => {
        const row = `${noun} ${String(at + 1)}`;
        const set = (patch: Partial<Entry>) => {
          change(entries.map((each) => (each.key === entry.key ? { ...each, ...patch } : each)));
        };
        return (
          <HStack key={entry.key} gap={1} vAlign="center">
            <StackItem size="fill">
              <TextInput
                label={`${row} name`}
                isLabelHidden
                size="sm"
                status={status}
                value={entry.name}
                placeholder={namePlaceholder}
                onChange={(name) => {
                  set({ name });
                }}
              />
            </StackItem>
            <StackItem size="fill">
              <TextInput
                label={`${row} value`}
                isLabelHidden
                size="sm"
                value={entry.value}
                placeholder={valuePlaceholder}
                onChange={(next) => {
                  set({ value: next });
                }}
              />
            </StackItem>
            <IconButton
              label={`Remove ${row.toLowerCase()}`}
              variant="ghost"
              size="sm"
              icon={<Icon icon={IconX} size="sm" />}
              onClick={() => {
                change(entries.filter((each) => each.key !== entry.key));
              }}
            />
          </HStack>
        );
      })}
      <HStack>
        <Button
          label={`Add ${noun.toLowerCase()}`}
          variant="ghost"
          size="sm"
          icon={<Icon icon={IconPlus} size="sm" />}
          onClick={() => {
            change([...entries, { key: draftKey('entry'), name: '', value: '' }]);
          }}
        />
      </HStack>
    </VStack>
  );
}

/**
 * Free text. Left blank, it shows `placeholder`, a value Tab takes up to edit (an example, or the
 * default); else `hint`, or what leaving it out does.
 */
export function TextRow(
  props: FieldRowProps & {
    value: string;
    status?: InputStatus;
    placeholder?: string;
    hint?: string;
    /** The most characters the field takes; typing stops there. */
    maxLength?: number;
    onChange: (next: string) => void;
  },
) {
  const { status: fieldStatus, required, unset, control } = useFieldRow(props);
  const [cut, setCut] = useState(false);
  const note: InputStatus | undefined = cut
    ? { type: 'warning', message: `Cut to ${props.maxLength} characters, the most it takes.` }
    : undefined;
  const status = props.status ?? fieldStatus ?? note;
  return (
    <FillRow
      label={props.label}
      path={props.path}
      meta={props.meta}
      required={required}
      status={props.status ?? fieldStatus}
      note={note}
    >
      <TextInput
        {...control}
        status={status}
        value={props.value}
        placeholder={props.placeholder ?? props.hint ?? unset}
        onKeyDown={tabFills(props.value, props.placeholder, props.onChange)}
        // why: TextInput takes no maxLength, so what is typed or pasted past it is cut here, and said.
        onChange={(next) => {
          const chars = Array.from(next);
          setCut(props.maxLength !== undefined && chars.length > props.maxLength);
          props.onChange(chars.slice(0, props.maxLength).join(''));
        }}
      />
    </FillRow>
  );
}

/** A field whose control sits under its label, with room for an `action` across from the label. */
export function WideRow({
  label,
  path,
  meta,
  isRequired,
  hasIssue,
  action,
  children,
}: {
  label: string;
  isRequired: boolean;
  hasIssue: boolean;
  action?: ReactNode;
  children: ReactNode;
} & Described) {
  return (
    <VStack gap={1} {...{ [ISSUE_ROW_ATTRIBUTE]: hasIssue || undefined }}>
      <HStack hAlign="between" vAlign="center">
        <RowLabel label={label} path={path} meta={meta} isRequired={isRequired} />
        {action}
      </HStack>
      {children}
    </VStack>
  );
}

/**
 * Longer text, under its label rather than beside it: wording and JSON. Left blank, it shows
 * `placeholder` (for wording, the kernel's own default line) for Tab to take up, else `hint`.
 */
export function TextAreaRow(
  props: FieldRowProps & {
    value: string;
    placeholder?: string;
    hint?: string;
    rows?: number;
    /** A status of the row's own; the field's issues win. */
    status?: InputStatus;
    action?: ReactNode;
    onChange: (next: string) => void;
  },
) {
  const { label, path, meta, value, placeholder, hint, rows = 3, onChange } = props;
  const { status: fieldStatus, required, unset, control } = useFieldRow(props);
  const status = fieldStatus ?? props.status;
  return (
    <WideRow
      label={label}
      path={path}
      meta={meta}
      isRequired={required}
      hasIssue={fieldStatus !== undefined}
      action={props.action}
    >
      <TextArea
        {...control}
        status={status}
        rows={rows}
        value={value}
        placeholder={placeholder ?? hint ?? unset}
        onKeyDown={tabFills(value, placeholder, onChange)}
        onChange={onChange}
      />
    </WideRow>
  );
}

const JsonCode = lazy(() =>
  import('./code/json-code.tsx').then((code) => ({ default: code.JsonCode })),
);

/** JSON under its label, as code. Plain text holds its place until the editor has loaded. */
export function JsonRow(
  props: FieldRowProps & {
    value: string;
    placeholder?: string;
    hint?: string;
    /** A status of the row's own, such as text that is not JSON; the field's issues win. */
    status?: InputStatus;
    onChange: (next: string) => void;
  },
) {
  const { label, path, meta, value, placeholder, hint, onChange } = props;
  const { status: fieldStatus, required, unset, control } = useFieldRow(props);
  const status = fieldStatus ?? props.status;
  const blank = placeholder ?? hint ?? unset;
  return (
    <WideRow
      label={label}
      path={path}
      meta={meta}
      isRequired={required}
      hasIssue={fieldStatus !== undefined}
    >
      <Suspense
        fallback={
          <TextArea
            {...control}
            status={status}
            rows={(value || blank || '').split('\n').length}
            hasSpellCheck={false}
            value={value}
            placeholder={blank}
            onChange={onChange}
          />
        }
      >
        <JsonCode
          label={label}
          value={value}
          placeholder={blank}
          fills={placeholder}
          status={status}
          onChange={onChange}
        />
      </Suspense>
    </WideRow>
  );
}

/** A number the kernel leaves unset when cleared: it gives `null`, shown as what leaving it out does. */
export function NumberRow(
  props: FieldRowProps & {
    value: number | null;
    min?: number;
    max?: number;
    step?: number;
    isIntegerOnly?: boolean;
    /** Shown at the end of the input, e.g. `ms`. */
    units?: string;
    /** Shown while blank, in place of what leaving it out does. */
    hint?: string;
    /** A note of the row's own, such as what the value set does; the field's issues win. */
    status?: InputStatus;
    onChange: (next: number | null) => void;
  },
) {
  const { status, required, unset, control } = useFieldRow(props);
  return (
    <FillRow
      label={props.label}
      path={props.path}
      meta={props.meta}
      required={required}
      status={status}
      note={props.status}
    >
      <NumberInput
        {...control}
        status={status ?? props.status}
        value={props.value}
        placeholder={props.hint ?? unset}
        min={props.min}
        max={props.max}
        step={props.step}
        isIntegerOnly={props.isIntegerOnly}
        units={props.units}
        isWheelEnabled={false}
        hasClear
        onChange={props.onChange}
      />
    </FillRow>
  );
}

const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact' });

/**
 * A slider's value: one that is always set, or one that can be blank, whose thumb sits at
 * `fallback` while it is.
 */
export type SliderValue =
  | { value: number; fallback?: undefined; onChange: (next: number) => void }
  | { value: number | null; fallback: number; onChange: (next: number | null) => void };

/**
 * A number on a slider, shown by `format` (compact by default). One that can be blank sits at
 * `fallback`, where the provider puts it, and reads "Default" until moved; reset puts it back.
 */
export function SliderRow(
  props: {
    label: string;
    /** The draft field whose issues show on this row. */
    field?: string;
    min: number;
    max: number;
    step: number;
    format?: (value: number) => string;
  } & Described &
    SliderValue,
) {
  const {
    label,
    path,
    meta,
    field,
    min,
    max,
    step,
    format = (next: number) => COMPACT.format(next),
  } = props;
  const status = useFieldStatus()(field);
  const { required } = presence({ path, meta });
  return (
    <InspectorRow
      label={label}
      path={path}
      meta={meta}
      isRequired={required}
      hasIssue={status !== undefined}
      hasNote={Boolean(status?.message)}
    >
      <StackItem size="fill">
        <Slider
          label={label}
          status={status}
          isLabelHidden
          value={props.fallback === undefined ? props.value : (props.value ?? props.fallback)}
          min={min}
          max={max}
          step={step}
          valueDisplay="text"
          formatValue={(next) => (props.value === null ? 'Default' : format(next))}
          onChange={props.onChange}
        />
      </StackItem>
      {props.fallback !== undefined && (
        <IconButton
          label={`Reset ${label.toLowerCase()} to the provider default`}
          variant="ghost"
          size="sm"
          isDisabled={props.value === null}
          icon={<Icon icon={IconArrowBackUp} size="sm" />}
          onClick={() => {
            props.onChange(null);
          }}
        />
      )}
    </InspectorRow>
  );
}

/** On or off. What leaving it out does shows on hover. */
export function SwitchRow({
  label,
  path,
  meta,
  field,
  value,
  isDisabled,
  disabledMessage,
  onChange,
}: {
  label: string;
  /** The draft field whose issues show on this row. */
  field?: string;
  value: boolean;
  isDisabled?: boolean;
  /** Why it's off limits, on hover and focus, when `isDisabled`. */
  disabledMessage?: string;
  onChange: (next: boolean) => void;
} & Described) {
  const status = useFieldStatus()(field);
  return (
    <InspectorRow
      label={label}
      path={path}
      meta={meta}
      hasIssue={status !== undefined}
      hasNote={Boolean(status?.message)}
    >
      <Switch
        label={label}
        status={status}
        isLabelHidden
        size="sm"
        value={value}
        isDisabled={isDisabled}
        disabledMessage={disabledMessage}
        onChange={onChange}
      />
    </InspectorRow>
  );
}

export interface Segment<T extends string> {
  value: T;
  label: string;
  icon: IconType;
  /** What it means, on hover, for a segment the catalog has no option for. */
  description?: string;
  isDisabled?: boolean;
  /** Why it can't be picked, on hover, when `isDisabled`. */
  disabledMessage?: string;
  /** The pick the kernel recommends here: its name says so, on hover and to a screen reader. */
  isRecommended?: boolean;
}

export type SegmentedRowProps<T extends string> = {
  label: string;
  /** The draft field whose issues show on this row. */
  field?: string;
  value: T;
  segments: readonly Segment<T>[];
  isDisabled?: boolean;
  warning?: string;
  /** A status of the row's own, such as an issue on a page the row opens; the field's issues win. */
  status?: InputStatus;
  /** A control after the segments, on the same line. */
  trailing?: ReactNode;
  /** Past this many options, the row is a dropdown of the same options rather than segments. */
  selectorPast?: number;
  onChange: (next: T) => void;
} & Described &
  IsRequired;

/**
 * A closed set, as icon segments, or a dropdown of the same options past `selectorPast`. Each
 * option's label is its accessible name, and it shows with the schema's description of that
 * option, on hover as a segment or under it in the list. `warning` says, under it, when the pick is
 * valid but won't do what it looks like; a compile issue on the row shows instead.
 */
export function SegmentedRow<T extends string>({
  label,
  path,
  meta,
  field,
  value,
  segments,
  isDisabled,
  isRequired,
  warning,
  status: given,
  trailing,
  selectorPast,
  onChange,
}: SegmentedRowProps<T>) {
  const options = describedBy({ path, meta })?.optionDescriptions;
  const issue = useFieldStatus()(field) ?? given;
  const status = issue ?? (warning ? { type: 'warning' as const, message: warning } : undefined);
  const { required } = presence({ path, meta }, isRequired);
  const named = (segment: Segment<T>) =>
    segment.isRecommended ? `${segment.label} (recommended)` : segment.label;
  const described = (segment: Segment<T>) =>
    (segment.isDisabled && segment.disabledMessage) ||
    options?.[segment.value] ||
    segment.description;
  const choose = (next: string) => {
    const segment = segments.find((candidate) => candidate.value === next);
    if (segment) onChange(segment.value);
  };
  return (
    <InspectorRow
      label={label}
      path={path}
      meta={meta}
      isRequired={required}
      hasIssue={issue !== undefined}
      hasNote={Boolean(status?.message)}
    >
      <StackItem size="fill">
        {selectorPast !== undefined && segments.length > selectorPast ? (
          <Selector
            label={label}
            isLabelHidden
            isRequired
            size="sm"
            placement="below"
            value={value}
            isDisabled={isDisabled}
            options={segments.map((segment) => ({
              value: segment.value,
              label: named(segment),
              icon: segment.icon,
              disabled: segment.isDisabled,
              description: described(segment),
            }))}
            onChange={choose}
          />
        ) : (
          <SegmentedControl
            label={label}
            size="sm"
            layout="fill"
            value={value}
            isDisabled={isDisabled}
            onChange={choose}
          >
            {segments.map((segment) => {
              const description = described(segment);
              const name = named(segment);
              return (
                <Tooltip
                  key={segment.value}
                  content={description ? `${name}: ${description}` : name}
                >
                  <SegmentedControlItem
                    value={segment.value}
                    label={name}
                    isLabelHidden
                    isDisabled={segment.isDisabled}
                    icon={<Icon icon={segment.icon} size="sm" />}
                  />
                </Tooltip>
              );
            })}
          </SegmentedControl>
        )}
        {status?.message && (
          <FieldStatus type={status.type} message={status.message} variant="detached" />
        )}
      </StackItem>
      {trailing}
    </InspectorRow>
  );
}

/** One option of a `ChoiceRow`: its value alone, or with a label, a description, or disabled. */
export type Choice<T extends string> =
  | T
  | { value: T; label?: string; description?: string; disabled?: boolean };

export type ChoiceRowProps<T extends string> = {
  label: string;
  /** The draft field whose issues show on this row. */
  field?: string;
  value: T | '';
  options: readonly Choice<T>[];
  isDisabled?: boolean;
  /** False for a choice that always holds a value, so it offers no way to clear it. */
  hasClear?: boolean;
  hasSearch?: boolean;
  /** The options are still arriving. */
  isLoading?: boolean;
  /** What an empty list says. */
  emptyText?: string;
  /** What the blank row says, in place of what leaving the field out does. */
  placeholder?: string;
  /** A status of the row's own, such as a list that failed to load; the field's issues win. */
  status?: InputStatus;
  /** Each option's description shows on hover, not under its name: for long ones, such as a protocol's. */
  hasHoverDescriptions?: boolean;
  onChange: (next: T | '') => void;
} & Described &
  IsRequired;

/**
 * A choice from a list, `''` when none is chosen. An optional one can be cleared, and shows what
 * leaving it out does while blank. `hasSearch` filters a long list. A value the list leaves out
 * shows as itself, marked "Not in the list", so a list never hides or rewrites what the file says.
 */
export function ChoiceRow<T extends string>({
  label,
  path,
  meta,
  field,
  value,
  options,
  isDisabled,
  isRequired,
  hasClear = true,
  hasSearch,
  isLoading,
  emptyText,
  placeholder,
  status: given,
  hasHoverDescriptions,
  onChange,
}: ChoiceRowProps<T>) {
  const status = useFieldStatus()(field) ?? given;
  const { required, unset } = presence({ path, meta }, isRequired);
  const listed = options.some(
    (option) => (typeof option === 'string' ? option : option.value) === value,
  );
  const held: readonly Choice<T>[] =
    value && !listed
      ? [{ value, label: value, description: 'Not in the list' }, ...options]
      : options;
  // The Selector hands back a plain string; take the option's own value for it.
  const choose = (next: string | null) => {
    const chosen = held
      .map((option) => (typeof option === 'string' ? option : option.value))
      .find((candidate) => candidate === next);
    onChange(chosen ?? '');
  };
  const shared = {
    label,
    status,
    isLabelHidden: true,
    size: 'sm' as const,
    options: [...held],
    placement: 'below' as const,
    isDisabled,
    hasSearch,
    isLoading,
    emptyText,
    ...(hasHoverDescriptions ? { renderOption: hoverDescribed } : {}),
  };
  return (
    <InspectorRow
      label={label}
      path={path}
      meta={meta}
      isRequired={required}
      hasIssue={status !== undefined}
      hasNote={Boolean(status?.message)}
    >
      <StackItem size="fill">
        {required || !hasClear ? (
          <Selector
            {...shared}
            isRequired={required}
            value={value}
            placeholder={placeholder}
            onChange={choose}
          />
        ) : (
          <Selector
            {...shared}
            value={value || null}
            placeholder={placeholder ?? unset}
            hasClear
            onChange={choose}
          />
        )}
      </StackItem>
    </InspectorRow>
  );
}

/** An option named on its row, with its description in a tooltip. */
function hoverDescribed(option: SelectorOptionData) {
  const row = <SelectorOption label={option.label ?? option.value} />;
  return option.description ? (
    <Tooltip content={option.description} placement="end">
      {row}
    </Tooltip>
  ) : (
    row
  );
}

/**
 * Several choices from a list, the first few as badges and the rest counted (`ListBadges`): the
 * trigger is one line tall, and Astryx wraps badges past it. Left empty, it shows what leaving it
 * out does.
 */
export function ListRow({
  label,
  path,
  field,
  value,
  options,
  onChange,
}: {
  label: string;
  path: string;
  /** The draft field whose issues show on this row. */
  field?: string;
  value: string[];
  options: SelectorOptionType[];
  onChange: (next: string[]) => void;
}) {
  const status = useFieldStatus()(field);
  const { unset } = presence({ path });
  const maxBadges = useContext(ListBadges);
  return (
    <InspectorRow
      label={label}
      path={path}
      hasIssue={status !== undefined}
      hasNote={Boolean(status?.message)}
    >
      <StackItem size="fill">
        <MultiSelector
          label={label}
          status={status}
          isLabelHidden
          size="sm"
          value={value}
          options={options}
          placeholder={unset}
          hasSearch
          triggerDisplay="badges"
          maxBadges={maxBadges}
          controlClassName="inspector-list"
          onChange={onChange}
        />
      </StackItem>
    </InspectorRow>
  );
}

/** A names row suggests nothing; every token is one the user typed. */
const NO_SUGGESTIONS = { search: () => [], bootstrap: () => [] };

/** Names as tokens, typed and committed with Enter. Duplicates and blanks never make a token. */
export function NamesInput({
  label,
  status,
  value,
  placeholder,
  isDisabled,
  disabledMessage,
  overflow = 'unfocusedInline',
  marked,
  onMark,
  markHint,
  onChange,
}: {
  label: string;
  status?: InputStatus;
  value: string[];
  placeholder?: string;
  isDisabled?: boolean;
  disabledMessage?: string;
  /** `none` keeps every token in sight, at the same height, focused or not. */
  overflow?: 'none' | 'unfocusedInline';
  /** The token shown as chosen. */
  marked?: string;
  /** Pressing a token chooses it. */
  onMark?: (name: string) => void;
  /** What a token's hover says: of the marked one, and of the rest. */
  markHint?: { marked: string; other: string };
  onChange: (next: string[]) => void;
}) {
  return (
    <Tokenizer
      label={label}
      status={status}
      isLabelHidden
      size="sm"
      value={value.map((name) => ({ id: name, label: name }))}
      searchSource={NO_SUGGESTIONS}
      hasCreate
      debounceMs={0}
      placeholder={placeholder}
      isDisabled={isDisabled}
      disabledMessage={disabledMessage}
      tokenOverflowBehavior={overflow}
      renderToken={
        onMark &&
        ((item, onRemove) => (
          <Tooltip
            content={item.label === marked ? markHint?.marked : markHint?.other}
            isEnabled={markHint !== undefined}
          >
            <Token
              label={item.label}
              size="sm"
              color={item.label === marked ? 'blue' : 'default'}
              onClick={() => {
                onMark(item.label);
              }}
              onRemove={onRemove}
            />
          </Tooltip>
        ))
      }
      onChange={(items) => {
        const names = items.map((item) => item.label.trim()).filter(Boolean);
        onChange([...new Set(names)]);
      }}
    />
  );
}

/**
 * Free-form names, typed and committed with Enter, each a token. Duplicates and blanks never make
 * it in. `disabledMessage` says why, when `isDisabled`.
 */
export function NamesRow({
  label,
  path,
  meta,
  field,
  value,
  placeholder,
  isDisabled,
  disabledMessage,
  onChange,
}: {
  label: string;
  /** The draft field whose issues show on this row. */
  field?: string;
  value: string[];
  placeholder?: string;
  isDisabled?: boolean;
  disabledMessage?: string;
  onChange: (next: string[]) => void;
} & Described) {
  const status = useFieldStatus()(field);
  const { required, unset } = presence({ path, meta });
  return (
    <InspectorRow
      label={label}
      path={path}
      meta={meta}
      isRequired={required}
      hasIssue={status !== undefined}
      hasNote={Boolean(status?.message)}
    >
      <StackItem size="fill">
        <NamesInput
          label={label}
          status={status}
          value={value}
          placeholder={placeholder ?? unset}
          isDisabled={isDisabled}
          disabledMessage={disabledMessage}
          onChange={onChange}
        />
      </StackItem>
    </InspectorRow>
  );
}
