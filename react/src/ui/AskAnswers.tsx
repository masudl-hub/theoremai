import { HStack } from '@astryxdesign/core/HStack';
import { useLocale } from '@astryxdesign/core/i18n';
import { Text } from '@astryxdesign/core/Text';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { VStack } from '@astryxdesign/core/VStack';
import {
  type AskAnswer,
  type AskCard,
  type AskQuestion,
  type AskResponse,
  type AskUpload,
  askAnswered,
  askAnswerText,
  type LabelOverrides,
} from '@theoremjs/agents';
import { askDaysText, askDayText } from './ask-rules.ts';
import { useLabels } from './labels-provider.tsx';
import { type MediaViewerItem, useMediaViewer } from './media-viewer.tsx';
import type { ChatAskDateSlot } from './reply-slot.ts';
import { type SentFile, useSentFileSrcs } from './sent-files.ts';

/** How a picked date reads to the person: `dateText`, or the locale's, read as a calendar day. */
function useAskDateText(dateText: ChatAskDateSlot | undefined): ChatAskDateSlot {
  const locale = useLocale();
  return dateText ?? ((day) => askDayText(locale, day));
}

/**
 * The person's answers under the call that asked: each question, quiet, over its answer in the
 * words the model reads (`askAnswerText`), save a date, which reads as people read dates
 * (`dateText`); photos and videos as thumbnails from the message's `files`; or one line that
 * they skipped.
 */
export function AskAnswersList({
  card,
  response,
  files,
  labels,
  dateText,
}: {
  card: AskCard;
  response: AskResponse;
  files: readonly SentFile[];
  labels?: LabelOverrides;
  /** How a picked date reads; see `ChatAskDateSlot`. Default: the locale's. */
  dateText?: ChatAskDateSlot;
}) {
  const t = useLabels();
  const readDate = useAskDateText(dateText);
  const words = (question: AskQuestion, answer: AskAnswer): string => {
    if (answer.mode !== 'answered' || answer.kind !== 'date')
      return askAnswerText(question, answer, labels);
    const { start, end } = answer.value;
    return askDaysText(t, answer.value, { start: readDate(start), end: readDate(end) });
  };
  if (response.status === 'skipped') {
    return (
      <VStack data-ask-answers="">
        <Text type="supporting" color="secondary">
          {t('@theorem.ask.skipped')}
        </Text>
      </VStack>
    );
  }
  return (
    <VStack data-ask-answers="" gap={2}>
      {askAnswered(card, response.answers).map(({ question, answer }) => {
        const uploads =
          answer.mode === 'answered' && answer.kind === 'media_upload' ? answer.value : undefined;
        return (
          <VStack key={question.id} gap={0.5}>
            <Text type="supporting" color="secondary">
              {question.label}
            </Text>
            {uploads ? (
              <AnsweredFiles uploads={uploads} files={files} label={question.label} />
            ) : (
              <Text>{words(question, answer)}</Text>
            )}
          </VStack>
        );
      })}
    </VStack>
  );
}

/** The files an upload answer names, as thumbnails that open the viewer; a video shows its name. */
function AnsweredFiles({
  uploads,
  files,
  label,
}: {
  uploads: readonly AskUpload[];
  files: readonly SentFile[];
  label: string;
}) {
  // invariant: each file keeps the place its upload names, which is its key: an answer names a file once.
  const named = uploads.flatMap(({ attachment }) => {
    const file = files[attachment];
    return file ? [{ file, attachment }] : [];
  });
  const { srcs, references } = useSentFileSrcs(named.map(({ file }) => file));
  const shown = named.flatMap(({ file }, index): { item: MediaViewerItem; index: number }[] => {
    const src = srcs[index];
    const type = file.mimeType.startsWith('video/') ? 'video' : 'image';
    const reference = references[index];
    if (!src) return [];
    return [
      { item: { type, src, alt: file.name || label, ...(reference ? { reference } : {}) }, index },
    ];
  });
  const viewer = useMediaViewer(shown.map(({ item }) => item));
  return (
    <HStack gap={2}>
      {named.map(({ file, attachment }, index) => {
        const src = srcs[index];
        const photo = file.mimeType.startsWith('image/');
        return (
          <Thumbnail
            key={attachment}
            {...(photo && src ? { src } : {})}
            alt={file.name || label}
            label={file.name || label}
            isLoading={src === undefined}
            {...(src
              ? { onClick: () => viewer.open(shown.findIndex((item) => item.index === index)) }
              : {})}
          />
        );
      })}
      {viewer.element}
    </HStack>
  );
}
