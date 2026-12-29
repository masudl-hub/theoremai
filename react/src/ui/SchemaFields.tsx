import type { ISODateString } from '@astryxdesign/core/Calendar';
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList';
import { DateInput } from '@astryxdesign/core/DateInput';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { useLocale } from '@astryxdesign/core/i18n';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Slider } from '@astryxdesign/core/Slider';
import { StackItem } from '@astryxdesign/core/Stack';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Tokenizer } from '@astryxdesign/core/Tokenizer';
import { VStack } from '@astryxdesign/core/VStack';
import {
  blankRow,
  branchField,
  branchSample,
  branchValue,
  chosenBranch,
  inBranch,
  isRow,
  type JsonSchema,
  json,
  listValues,
  listWords,
  numberSeparators,
  type SchemaBranch,
  type SchemaControl,
  type SchemaField,
  schemaControl,
  schemaFields,
  withField,
} from '@theoremjs/web/client';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { keyNamer } from './labels.ts';
import { useLabels } from './labels-provider.tsx';
import { AddRow, Group, Labelled, RemoveRow, type Edit as StateEdit } from './StateFields.tsx';
import { useKeyedRows } from './use-keyed-rows.ts';

type Edit<T = unknown> = StateEdit<T>;

const NO_SUGGESTIONS = { search: () => [], bootstrap: () => [] };
const CODE_FONT = { '--font-family-body': 'var(--font-family-code)' } as CSSProperties;

/** Lines a description shows before it is cut short. */
const DESCRIPTION_LINES = 2;

/** What a field is for, cut to a couple of lines. Hovering a cut one shows all of it. */
function Description({ text }: { text: string }) {
  return (
    <Text type="supporting" color="secondary" maxLines={DESCRIPTION_LINES}>
      {text}
    </Text>
  );
}

/** A field whose input carries no label of its own, labelled as one. */
function Described({ field, children }: { field: SchemaField; children: React.ReactNode }) {
  return (
    <Labelled label={field.label} isRequired={field.isRequired}>
      {children}
    </Labelled>
  );
}

/** A field the schema doesn't shape (no type, a union, a free object), as its JSON. */
function JsonField({ field, value, onChange }: Edit & { field: SchemaField }) {
  const t = useLabels();
  const [text, setText] = useState(() => (value === undefined ? '' : json(value)));
  const [isValid, setValid] = useState(true);
  return (
    <TextArea
      label={field.label}
      isRequired={field.isRequired}
      size="sm"
      rows={3}
      value={text}
      hasSpellCheck={false}
      status={isValid ? undefined : { type: 'error', message: t('@theorem.decision.invalid_json') }}
      controlStyle={CODE_FONT}
      onChange={(next) => {
        setText(next);
        if (next.trim() === '') {
          setValid(true);
          onChange(undefined);
          return;
        }
        try {
          onChange(JSON.parse(next) as unknown);
          setValid(true);
        } catch {
          setValid(false);
        }
      }}
    />
  );
}

/** A list of objects: each row its own fields, removable, and one more at the end. */
function RowsField({
  field,
  item,
  value,
  onChange,
}: Edit & { field: SchemaField; item: JsonSchema }) {
  const rows = Array.isArray(value) ? value : [];
  const keyed = useKeyedRows(rows);
  return (
    <Group
      label={field.label}
      isRequired={field.isRequired}
      description={field.description && <Description text={field.description} />}
    >
      <VStack gap={3}>
        {keyed.rows.map(({ item: row, index, key }) => (
          <HStack key={key} gap={2} vAlign="start">
            <StackItem size="fill">
              <ObjectFields
                schema={item}
                value={isRow(row) ? row : {}}
                onChange={(next) => onChange(rows.map((old, at) => (at === index ? next : old)))}
              />
            </StackItem>
            <RemoveRow
              index={index}
              onRemove={() => {
                keyed.drop(index);
                onChange(rows.filter((_, at) => at !== index));
              }}
            />
          </HStack>
        ))}
        <AddRow field={field.label} onAdd={() => onChange([...rows, blankRow(item)])} />
      </VStack>
    </Group>
  );
}

function common(field: SchemaField) {
  return {
    label: field.label,
    isRequired: field.isRequired,
    size: 'sm',
  } as const;
}

/** One of a few options as segments; more as a menu. */
function ChoiceField({
  field,
  options,
  isMenu,
  value,
  onChange,
}: Edit & { field: SchemaField; options: string[]; isMenu: boolean }) {
  if (isMenu) {
    return (
      <Selector
        {...common(field)}
        options={options}
        value={typeof value === 'string' ? value : undefined}
        hasSearch={options.length > 10}
        onChange={onChange}
      />
    );
  }
  return (
    <Described field={field}>
      <HStack>
        <SegmentedControl
          label={field.label}
          size="sm"
          value={typeof value === 'string' ? value : ''}
          onChange={onChange}
        >
          {options.map((option) => (
            <SegmentedControlItem key={option} value={option} label={option} />
          ))}
        </SegmentedControl>
      </HStack>
    </Described>
  );
}

function TextField({
  field,
  isLong,
  type,
  value,
  onChange,
}: Edit & { field: SchemaField; isLong: boolean; type: 'text' | 'email' }) {
  const text = typeof value === 'string' ? value : '';
  return isLong ? (
    <TextArea {...common(field)} rows={3} value={text} onChange={onChange} />
  ) : (
    <TextInput {...common(field)} type={type} value={text} onChange={onChange} />
  );
}

/** A list of words or numbers as tokens. */
function WordsField({
  field,
  areNumbers,
  value,
  onChange,
}: Edit & { field: SchemaField; areNumbers?: boolean }) {
  const t = useLabels();
  const separators = numberSeparators(useLocale());
  const held: unknown[] = Array.isArray(value) ? value : [];
  return (
    <Tokenizer
      {...common(field)}
      value={listWords(held).map((label, index) => ({ id: `${String(index)}:${label}`, label }))}
      searchSource={NO_SUGGESTIONS}
      hasCreate
      debounceMs={0}
      placeholder={t('@theorem.decision.add_value')}
      onChange={(items) =>
        onChange(
          listValues(
            items.map((item) => item.label),
            held,
            separators,
            areNumbers,
          ),
        )
      }
    />
  );
}

/** The shapes to pick from: segments when they are few and short, else a menu. */
function BranchPicker({
  label,
  labels,
  isMenu,
  value,
  onPick,
}: {
  label: string;
  labels: string[];
  isMenu: boolean;
  value: string | undefined;
  onPick: (label: string) => void;
}) {
  if (isMenu) {
    return <Selector label={label} size="sm" options={labels} value={value} onChange={onPick} />;
  }
  return (
    <HStack>
      <SegmentedControl label={label} size="sm" value={value ?? ''} onChange={onPick}>
        {labels.map((each) => (
          <SegmentedControlItem key={each} value={each} label={each} />
        ))}
      </SegmentedControl>
    </HStack>
  );
}

/** A field that holds other fields, under its label and description. */
function FieldGroup({ field, children }: { field: SchemaField; children: ReactNode }) {
  return (
    <Group
      label={field.label}
      isRequired={field.isRequired}
      description={field.description && <Description text={field.description} />}
    >
      {children}
    </Group>
  );
}

/** Which shape a value takes, then what that shape asks for. Picking one starts it at its sample. */
function BranchFields({
  label,
  branches,
  isMenu,
  value,
  onChange,
}: Edit & { label: string; branches: SchemaBranch[]; isMenu: boolean }) {
  const nameOf = keyNamer(useLabels());
  // why: An empty object cannot say which shape it is in, so the one whose only field was emptied is kept.
  const [emptied, setEmptied] = useState<string>();
  const isEmpty = isRow(value) && Object.keys(value).length === 0;
  const chosen =
    chosenBranch(branches, value) ??
    (isEmpty ? branches.find((branch) => branch.label === emptied) : undefined);
  const pick = (next: string) => {
    const branch = branches.find((each) => each.label === next);
    if (branch && branch !== chosen) onChange(branchSample(branch));
  };
  const picker = (
    <BranchPicker
      label={label}
      labels={branches.map((branch) => branch.label)}
      isMenu={isMenu}
      value={chosen?.label}
      onPick={pick}
    />
  );
  if (!chosen) return picker;
  const body = branchField(chosen, nameOf);
  const edit = (next: unknown) => {
    setEmptied(chosen.label);
    onChange(inBranch(chosen, next));
  };
  const current = branchValue(chosen, value);
  return (
    <VStack gap={3}>
      {picker}
      {/* why: The picker already names the shape, so its fields sit under it without a second heading. */}
      {body.control.kind === 'group' ? (
        <ObjectFields
          schema={body.control.schema}
          value={isRow(current) ? current : {}}
          onChange={edit}
        />
      ) : (
        <Field field={body} value={current} onChange={edit} />
      )}
    </VStack>
  );
}

type ControlKind = SchemaControl['kind'];
type ControlProps<K extends ControlKind> = Edit & {
  field: SchemaField;
  control: Extract<SchemaControl, { kind: K }>;
};

/** Each control's input, as the schema asks for it. */
const CONTROLS: { [K in ControlKind]: (props: ControlProps<K>) => ReactNode } = {
  choice: ({ field, control, value, onChange }) => (
    <ChoiceField
      field={field}
      options={control.options}
      isMenu={control.isMenu}
      value={value}
      onChange={onChange}
    />
  ),
  range: ({ field, control, value, onChange }) => (
    <Slider
      label={field.label}
      isRequired={field.isRequired}
      min={control.min}
      max={control.max}
      step={1}
      value={typeof value === 'number' ? value : control.min}
      valueDisplay="text"
      onChange={onChange}
    />
  ),
  number: ({ field, control, value, onChange }) => (
    <NumberInput
      {...common(field)}
      value={typeof value === 'number' ? value : undefined}
      min={control.min}
      max={control.max}
      isIntegerOnly={control.isInteger}
      isWheelEnabled={false}
      hasClear={!field.isRequired}
      onChange={(next: number | null) => onChange(next ?? undefined)}
    />
  ),
  switch: ({ field, value, onChange }) => (
    <Switch label={field.label} value={value === true} onChange={onChange} />
  ),
  date: ({ field, value, onChange }) => (
    <DateInput
      {...common(field)}
      value={typeof value === 'string' ? (value as ISODateString) : undefined}
      onChange={onChange}
    />
  ),
  text: ({ field, control, value, onChange }) => (
    <TextField
      field={field}
      isLong={control.isLong}
      type={control.type}
      value={value}
      onChange={onChange}
    />
  ),
  choices: ({ field, control, value, onChange }) => (
    <CheckboxList
      label={field.label}
      isRequired={field.isRequired}
      value={
        Array.isArray(value)
          ? value.filter((entry): entry is string => typeof entry === 'string')
          : []
      }
      onChange={onChange}
    >
      {control.options.map((option) => (
        <CheckboxListItem key={option} label={option} value={option} />
      ))}
    </CheckboxList>
  ),
  words: ({ field, control, value, onChange }) => (
    <WordsField field={field} areNumbers={control.areNumbers} value={value} onChange={onChange} />
  ),
  rows: ({ field, control, value, onChange }) => (
    <RowsField field={field} item={control.item} value={value} onChange={onChange} />
  ),
  group: ({ field, control, value, onChange }) => (
    <FieldGroup field={field}>
      <ObjectFields schema={control.schema} value={isRow(value) ? value : {}} onChange={onChange} />
    </FieldGroup>
  ),
  branches: ({ field, control, value, onChange }) => (
    <FieldGroup field={field}>
      <BranchFields
        label={field.label}
        branches={control.branches}
        isMenu={control.isMenu}
        value={value}
        onChange={onChange}
      />
    </FieldGroup>
  ),
  json: ({ field, value, onChange }) => (
    <JsonField field={field} value={value} onChange={onChange} />
  ),
};

function Field({ field, value, onChange }: Edit & { field: SchemaField }) {
  if (field.isNullable) return <NullableField field={field} value={value} onChange={onChange} />;
  return <FieldInput field={field} value={value} onChange={onChange} />;
}

function FieldInput({ field, value, onChange }: Edit & { field: SchemaField }) {
  const control = CONTROLS[field.control.kind] as (props: ControlProps<ControlKind>) => ReactNode;
  const input = control({ field, control: field.control, value, onChange });
  // why: A group already says its description under its name.
  const isGroup =
    field.control.kind === 'rows' ||
    field.control.kind === 'group' ||
    field.control.kind === 'branches';
  if (!field.description || isGroup) return input;
  return (
    <VStack gap={1}>
      {input}
      <Description text={field.description} />
    </VStack>
  );
}

/**
 * A field that also takes null: its own input, and a switch that sends null instead. Turning the
 * switch off leaves the field out, so null is sent only when asked for.
 */
function NullableField({ field, value, onChange }: Edit & { field: SchemaField }) {
  const t = useLabels();
  const isNull = value === null;
  const toggle = (
    <Switch
      label={t('@theorem.decision.send_null')}
      value={isNull}
      onChange={(on) => onChange(on ? null : undefined)}
    />
  );
  if (isNull) {
    return (
      <Labelled label={field.label} isRequired={field.isRequired}>
        {toggle}
      </Labelled>
    );
  }
  return (
    <VStack gap={1}>
      <FieldInput field={field} value={value} onChange={onChange} />
      {toggle}
    </VStack>
  );
}

/** Room a short field takes: numbers, dates, menus, and one-line text sit side by side. */
const SHORT_FIELD_PX = 200;
/** Segments whose labels run this long in all still fit a short field's width. */
const SHORT_SEGMENT_CHARS = 18;

/** A field that reads in a column's width; the rest take the whole row. */
function isShort({ control }: SchemaField): boolean {
  switch (control.kind) {
    case 'number':
    case 'switch':
    case 'date':
      return true;
    case 'choice':
      return control.isMenu || control.options.join('').length <= SHORT_SEGMENT_CHARS;
    case 'text':
      return !control.isLong;
    default:
      return false;
  }
}

function ObjectFields({
  schema,
  value,
  onChange,
}: Edit<Record<string, unknown>> & { schema: JsonSchema }) {
  const nameOf = keyNamer(useLabels());
  return (
    <Grid columns={{ minWidth: SHORT_FIELD_PX, repeat: 'fill' }} gap={3}>
      {schemaFields(schema, nameOf).map((field) => (
        // why: Short fields start level: label, then input, then what the field is for.
        <div
          key={field.key}
          style={
            isShort(field)
              ? { minWidth: 0, alignSelf: 'start' }
              : { gridColumn: '1 / -1', minWidth: 0 }
          }
        >
          <Field
            field={field}
            value={value[field.key]}
            onChange={(next) => onChange(withField(value, field.key, next))}
          />
        </div>
      ))}
    </Grid>
  );
}

/**
 * A tool's request as a form drawn from its input schema: each field the
 * input its type asks for, labelled by its title or key and described by its
 * description. Optional fields left empty aren't sent.
 */
export function SchemaFields({
  schema,
  value,
  onChange,
}: StateEdit<Record<string, unknown>> & { schema: JsonSchema }) {
  const t = useLabels();
  const control = schemaControl(schema, keyNamer(t));
  if (control.kind === 'branches') {
    return (
      <BranchFields
        label={t('@theorem.decision.shape')}
        branches={control.branches}
        isMenu={control.isMenu}
        value={value}
        onChange={(next) => onChange(isRow(next) ? next : {})}
      />
    );
  }
  return <ObjectFields schema={schema} value={value} onChange={onChange} />;
}
