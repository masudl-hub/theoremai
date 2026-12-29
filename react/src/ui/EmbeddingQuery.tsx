import { TextArea } from '@astryxdesign/core/TextArea';
import { base64Bytes, type EmbeddingInput } from '@theoremjs/agents';
import {
  checkInputs,
  type EmbeddingFields,
  encodeFiles,
  fieldsInput,
  inputFields,
  readEmbeddingInput,
} from '@theoremjs/web/client';
import { useState } from 'react';
import { type ConsoleView, JsonRequest, RequestCard, RunBar, useBytes } from './ConsoleFrame.tsx';
import { type IndexState, inputIssue, searchStanding } from './console-rules.ts';
import { EmbeddingFileDrop, FileTile, type Rules, TextBesideFile } from './EmbeddingDocuments.tsx';
import { useLabels } from './labels-provider.tsx';
import { textRows } from './StateFields.tsx';

/** The query, held as the JSON of the one input it sends, and the view it is edited in. */
export function useEmbeddingQuery(defaultQuery: string, rules: Rules) {
  const t = useLabels();
  const [json, setJson] = useState(() => JSON.stringify(defaultQuery));
  const input = readEmbeddingInput(json);
  const fields = input === undefined ? null : inputFields(input);
  const [view, setView] = useState<ConsoleView>('fields');
  const issue =
    input === undefined
      ? t('@theorem.embedding.query_invalid_json')
      : inputIssue(t, checkInputs([input], rules), t('@theorem.embedding.query'));
  return {
    json,
    setJson,
    input,
    fields,
    issue,
    shown: fields === null ? ('json' as const) : view,
    setView,
    /** Changes the fields as they stand now, so a file that took time to read keeps the words typed since. */
    editFields: (change: Partial<EmbeddingFields>) => {
      setJson((held) => {
        const now = readEmbeddingInput(held);
        const current = now === undefined ? null : inputFields(now);
        return current ? JSON.stringify(fieldsInput({ ...current, ...change }), null, 2) : held;
      });
    },
  };
}

export type EmbeddingQueryForm = ReturnType<typeof useEmbeddingQuery>;

/** The query's one file, or a drop for it when the profile takes files. */
function QueryFile({
  fields,
  accept,
  onChange,
}: {
  fields: EmbeddingFields;
  accept: readonly string[] | undefined;
  onChange: (change: Partial<EmbeddingFields>) => void;
}) {
  const t = useLabels();
  const bytes = useBytes();
  const part = fields.media[0];
  if (part) {
    const size =
      part.type === 'media' ? bytes(base64Bytes(part.data)) : t('@theorem.embedding.held_file');
    return (
      <FileTile
        part={part}
        label={[part.mimeType, size].join(' · ')}
        onRemove={() => {
          onChange({ media: [] });
        }}
      />
    );
  }
  if (!accept) return null;
  return (
    <EmbeddingFileDrop
      label={t('@theorem.embedding.query_file')}
      placeholder={t('@theorem.embedding.query_file')}
      accept={accept}
      onFiles={async (files) => {
        const encoded = await encodeFiles(files);
        onChange({
          media: encoded.map(({ mimeType, data }) => ({
            type: 'media' as const,
            mimeType,
            data,
          })),
        });
      }}
    />
  );
}

/** The query's words, and one file to search with when the profile takes files. */
function QueryFields({
  fields,
  rules,
  onChange,
}: {
  fields: EmbeddingFields;
  rules: Rules;
  onChange: (change: Partial<EmbeddingFields>) => void;
}) {
  const t = useLabels();
  const accept = rules.attachments?.accept;
  const text = rules.text ? (
    <TextArea
      label={t('@theorem.embedding.query')}
      isLabelHidden
      value={fields.text}
      placeholder={t('@theorem.embedding.query_placeholder')}
      rows={textRows(fields.text, 2, 6)}
      onChange={(next) => {
        onChange({ text: next });
      }}
    />
  ) : null;
  const hasFile = fields.media.length > 0 || accept !== undefined;
  const file = hasFile ? <QueryFile fields={fields} accept={accept} onChange={onChange} /> : null;
  return <TextBesideFile text={text} file={file} />;
}

/** The query card: its words and file, or its input as JSON, and Search. */
export function EmbeddingQuery({
  form,
  rules,
  index,
  isRunning,
  onRun,
  onStop,
}: {
  form: EmbeddingQueryForm;
  rules: Rules;
  index: IndexState;
  isRunning: boolean;
  onRun: (input: EmbeddingInput) => void;
  onStop: () => void;
}) {
  const t = useLabels();
  const { input } = form;
  const standing = searchStanding(t, index, form.issue ?? undefined);
  // why: What blocks a search is said only once someone tries one, not before they have started.
  const [tried, setTried] = useState(false);
  const run = () => {
    setTried(true);
    if (standing.isReady && input !== undefined) onRun(input);
  };
  return (
    <RequestCard
      title={t('@theorem.embedding.query')}
      view={form.shown}
      hasFields={form.fields !== null}
      onView={form.setView}
      onRun={run}
      onStop={isRunning ? onStop : undefined}
    >
      {form.shown === 'fields' && form.fields !== null ? (
        <QueryFields fields={form.fields} rules={rules} onChange={form.editFields} />
      ) : (
        <JsonRequest
          label={t('@theorem.embedding.query')}
          text={form.json}
          isInvalid={input === undefined}
          onChange={form.setJson}
        />
      )}
      <RunBar
        note={tried ? (standing.note ?? null) : null}
        isReady={standing.isReady || !tried}
        isRunning={isRunning}
        runLabel={t('@theorem.embedding.search')}
        runningLabel={t('@theorem.embedding.searching')}
        stopLabel={t('@theorem.embedding.stop')}
        onRun={run}
        onStop={onStop}
      />
    </RequestCard>
  );
}
