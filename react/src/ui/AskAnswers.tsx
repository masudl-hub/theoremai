import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { VStack } from '@astryxdesign/core/VStack';
import {
  type AskCard,
  type AskImage,
  type AskResponse,
  askAnswerText,
  type LabelOverrides,
} from '@theoremjs/agents';
import type { ComposerPendingMessage, TranscriptBlock } from '@theoremjs/agents/interface';
import type { OutgoingMessage } from '@theoremjs/web/client';
import { useLabels } from './labels-provider.tsx';
import { type MediaViewerItem, useMediaViewer } from './media-viewer.tsx';
import type { ChatAskAnswers } from './reply-slot.ts';
import { useResolvedMediaList } from './tool-media.tsx';

/** A card's answers as the transcript has them: sent, or still on their way. */
export type AskSent = {
  response: AskResponse;
  delivery: ChatAskAnswers['delivery'];
  /** The message that carries them, for Retry while they are not sent. */
  messageId?: string;
  /** Why they were not sent. */
  reason?: string;
  /** Why the turn they began stopped short before any reply, worded. */
  stopped?: string;
};

/** The answers a message carries, when the message is nothing but a card's answers. */
export function answersOf(blocks: readonly TranscriptBlock[]): AskResponse | undefined {
  const [only, ...rest] = blocks;
  return rest.length === 0 && only?.kind === 'user-text' ? only.answers : undefined;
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
    const response = answersOf(blocks);
    if (!response) continue;
    sent.set(response.callId, {
      response,
      delivery: 'sent',
      ...(stopped !== undefined ? { stopped } : {}),
    });
  }
  for (const message of outgoing) {
    const response = message.draft.answers;
    if (!response || sent.has(response.callId)) continue;
    sent.set(
      response.callId,
      message.status === 'sending'
        ? { response, delivery: 'sending', messageId: message.id }
        : {
            response,
            delivery: 'not_sent',
            messageId: message.id,
            reason: message.failure.error,
          },
    );
  }
  for (const message of pending) {
    const response = message.draft.answers;
    if (!response || sent.has(response.callId)) continue;
    sent.set(response.callId, { response, delivery: 'sending', messageId: message.id });
  }
  return sent;
}

/**
 * The person's answers under the call that asked: each question, quiet, over its answer in the
 * words the model reads (`askAnswerText`), pictures as thumbnails; or one line that they skipped.
 */
export function AskAnswersList({
  card,
  response,
  labels,
}: {
  card: AskCard;
  response: AskResponse;
  labels?: LabelOverrides;
}) {
  const t = useLabels();
  if (response.status === 'skipped') {
    return (
      <VStack data-ask-answers="">
        <Text color="secondary">{t('@theorem.ask.skipped')}</Text>
      </VStack>
    );
  }
  const byQuestion = new Map(response.answers.map((answer) => [answer.questionId, answer]));
  return (
    <VStack data-ask-answers="" gap={2}>
      {card.questions.flatMap((question) => {
        const answer = byQuestion.get(question.id);
        if (!answer) return [];
        const images =
          answer.mode === 'answered' && answer.kind === 'image_upload' ? answer.value : undefined;
        return [
          <VStack key={question.id} gap={0.5}>
            <Text type="supporting" color="secondary">
              {question.label}
            </Text>
            {images ? (
              <AnsweredImages images={images} label={question.label} />
            ) : (
              <Text>{askAnswerText(question, answer, labels)}</Text>
            )}
          </VStack>,
        ];
      })}
    </VStack>
  );
}

/** The pictures an answer holds, as thumbnails that open the viewer. */
function AnsweredImages({ images, label }: { images: readonly AskImage[]; label: string }) {
  const srcs = useResolvedMediaList(
    images.map((image) => ({ type: 'image', mimeType: image.mimeType, uri: image.uri })),
  );
  const shown = images.flatMap((image, index): { item: MediaViewerItem; index: number }[] => {
    const src = srcs[index];
    return src ? [{ item: { type: 'image', src, alt: image.name ?? label }, index }] : [];
  });
  const viewer = useMediaViewer(shown.map(({ item }) => item));
  return (
    <HStack gap={2}>
      {images.map((image, index) => {
        const src = srcs[index];
        return (
          <Thumbnail
            key={image.uri}
            {...(src ? { src } : {})}
            alt={image.name ?? label}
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
