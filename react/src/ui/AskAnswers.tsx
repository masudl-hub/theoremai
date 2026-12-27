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
  askAnswerText,
  type LabelOverrides,
} from '@theoremjs/agents';
import type {
  ComposerPendingMessage,
  PendingAttachment,
  TranscriptBlock,
} from '@theoremjs/agents/interface';
import type { OutgoingMessage } from '@theoremjs/web/client';
import { useMemo } from 'react';
import { useLabels } from './labels-provider.tsx';
import { type MediaViewerItem, useMediaViewer } from './media-viewer.tsx';
import type { ChatAskAnswers, ChatAskDateSlot } from './reply-slot.ts';
import { type SentFile, useSentFileSrcs } from './sent-files.ts';

/** A card's answers as the transcript has them: sent, or still on their way. */
export type AskSent = {
  response: AskResponse;
  /** The message's files, which the response's uploads name by place. */
  files: readonly SentFile[];
  delivery: ChatAskAnswers['delivery'];
  /** The message that carries them, for Retry while they are not sent. */
  messageId?: string;
  /** Why they were not sent. */
  reason?: string;
  /** Why the turn they began stopped short before any reply, worded. */
  stopped?: string;
};

/**
 * The answers a message carries, and its files, when the message is nothing but a card's answers
 * and the photos and videos they name.
 */
export function answersOf(
  blocks: readonly TranscriptBlock[],
): { response: AskResponse; files: SentFile[] } | undefined {
  const [first, ...rest] = blocks;
  const response = first?.kind === 'user-text' ? first.answers : undefined;
  if (!response) return undefined;
  const files = rest.flatMap((block) => (block.kind === 'user-attachment' ? [block] : []));
  return files.length === rest.length ? { response, files } : undefined;
}

/** A draft's files as the answers row draws them: their bytes, while the page has them. */
function draftFiles(attachments: readonly PendingAttachment[] = []): SentFile[] {
  return attachments.map(({ name, mimeType, data }) => ({
    name,
    mimeType,
    ...(data === undefined ? {} : { data }),
  }));
}

/**
 * Each card's answers by the call that asked: the person's messages the host has first, then those
 * on their way that it does not have yet, sent or waiting (`pending`) to steer the reply.
 * invariant: A card is answered once, so a call has at most one such message.
 */
export function askSentByCall(
  messages: readonly { blocks: readonly TranscriptBlock[]; stopped?: string | undefined }[],
  outgoing: readonly OutgoingMessage[] = [],
  pending: readonly Pick<ComposerPendingMessage, 'id' | 'draft'>[] = [],
): ReadonlyMap<string, AskSent> {
  const sent = new Map<string, AskSent>();
  for (const { blocks, stopped } of messages) {
    const answered = answersOf(blocks);
    if (!answered) continue;
    const { response, files } = answered;
    sent.set(response.callId, {
      response,
      files,
      delivery: 'sent',
      ...(stopped !== undefined ? { stopped } : {}),
    });
  }
  for (const message of outgoing) {
    const response = message.draft.answers;
    if (!response || sent.has(response.callId)) continue;
    const files = draftFiles(message.draft.attachments);
    sent.set(
      response.callId,
      message.status === 'sending'
        ? { response, files, delivery: 'sending', messageId: message.id }
        : {
            response,
            files,
            delivery: 'not_sent',
            messageId: message.id,
            reason: message.failure.error,
          },
    );
  }
  for (const message of pending) {
    const response = message.draft.answers;
    if (!response || sent.has(response.callId)) continue;
    sent.set(response.callId, {
      response,
      files: draftFiles(message.draft.attachments),
      delivery: 'sending',
      messageId: message.id,
    });
  }
  return sent;
}

/** How a picked date reads to the person: `dateText`, or the locale's, read as a calendar day. */
function useAskDateText(dateText: ChatAskDateSlot | undefined): ChatAskDateSlot {
  const locale = useLocale();
  return useMemo(() => {
    if (dateText) return dateText;
    // why: A bare date is a calendar day, parsed at UTC midnight: read it in UTC, or it slips a day west of Greenwich.
    const format = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return (date) => format.format(new Date(date));
  }, [dateText, locale]);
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
    return start === end
      ? readDate(start)
      : t('@theorem.ask.answer_date_range', { start: readDate(start), end: readDate(end) });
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
  const byQuestion = new Map(response.answers.map((answer) => [answer.questionId, answer]));
  return (
    <VStack data-ask-answers="" gap={2}>
      {card.questions.flatMap((question) => {
        const answer = byQuestion.get(question.id);
        if (!answer) return [];
        const uploads =
          answer.mode === 'answered' && answer.kind === 'media_upload' ? answer.value : undefined;
        return [
          <VStack key={question.id} gap={0.5}>
            <Text type="supporting" color="secondary">
              {question.label}
            </Text>
            {uploads ? (
              <AnsweredFiles uploads={uploads} files={files} label={question.label} />
            ) : (
              <Text>{words(question, answer)}</Text>
            )}
          </VStack>,
        ];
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
    return [{ item: { type, src, alt: file.name, ...(reference ? { reference } : {}) }, index }];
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
            onClick={() =>
              viewer.open(
                Math.max(
                  0,
                  shown.findIndex((item) => item.index === index),
                ),
              )
            }
          />
        );
      })}
      {viewer.element}
    </HStack>
  );
}
