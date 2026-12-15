import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { type ChangeEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ANOTHER_DEVICE_READ_EVERY_MS,
  type AnotherDeviceSendHost,
  type AnotherDeviceSendRefusal,
  type AnotherDeviceSendState,
} from '../client/another-device-capture.ts';
import { Icons } from './icons.ts';
import { useLabels } from './labels-provider.tsx';
import type { AppMark } from './QrCode.tsx';

/** What the page shows: the session as it reads it, plus what this page is doing. */
type PageView =
  | { phase: 'opening' }
  | { phase: 'session'; session: AnotherDeviceSendState }
  /** The person ended it here. */
  | { phase: 'disconnected' };

type Sending = { fraction: number } | null;

/**
 * Reads the session while the page is open: the composer's yes, and its end. It stops once the
 * session is closed, or the page ends it.
 */
function useSendSession(host: AnotherDeviceSendHost) {
  const [view, setView] = useState<PageView>({ phase: 'opening' });
  const stop = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    stop.current = controller;
    const { signal } = controller;
    // why: The page keeps reading so it learns of the yes and of the end; a dropped read is
    // ridden out by the next one, since the session itself is the host's to close.
    async function follow() {
      let session = await host.open(signal);
      for (;;) {
        setView({ phase: 'session', session });
        if (session.state === 'closed') return;
        await new Promise((resolve) => setTimeout(resolve, ANOTHER_DEVICE_READ_EVERY_MS));
        if (signal.aborted) return;
        session = await host.read(signal).catch(() => session);
      }
    }
    follow().catch(() => {
      if (!signal.aborted)
        setView({ phase: 'session', session: { state: 'closed', reason: 'ended' } });
    });
    return () => controller.abort();
  }, [host]);
  const disconnect = () => {
    stop.current.abort();
    host.end();
    setView({ phase: 'disconnected' });
  };
  return { view, disconnect };
}

/** A hidden file input and the button that opens it. */
function PickButton({
  label,
  icon,
  accept,
  capture,
  variant,
  isDisabled,
  onFile,
}: {
  label: string;
  icon: ReactNode;
  accept: string;
  /** Opens the camera straight away, where the browser can. */
  capture?: 'environment';
  variant: 'primary' | 'secondary';
  isDisabled: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement | null>(null);
  const changed = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) onFile(file);
  };
  return (
    <>
      <input ref={input} type="file" hidden accept={accept} capture={capture} onChange={changed} />
      <Button
        label={label}
        icon={icon}
        variant={variant}
        size="lg"
        isDisabled={isDisabled}
        onClick={() => input.current?.click()}
      />
    </>
  );
}

/**
 * The page's pieces, for an app that draws them in its own frame. Each is null where its state has
 * none: `status` until the page can send, `picks`, `notice` and `end` while it can.
 */
export type AnotherDeviceCapturePageParts = {
  title: string;
  /** Where the session stands while nothing can be sent; `isWaiting` while an answer is due. */
  status: { words: string; isWaiting: boolean } | null;
  /** The buttons that take or choose a photo or video, one under the next. */
  picks: ReactNode;
  /** How far a send has got, why one was refused, or how many were attached. */
  notice: ReactNode;
  /** The button that ends the session from this page. */
  end: ReactNode;
  /** That this page never asks for a sign-in. */
  note: string;
};

/** Theorem's own frame: one column, every piece on its start edge. */
function defaultFrame(mark: AppMark | undefined) {
  return ({ title, status, picks, notice, end, note }: AnotherDeviceCapturePageParts) => (
    <VStack gap={5} padding={5} hAlign="stretch">
      <VStack gap={2} hAlign="start">
        {mark ? <Icon icon={mark} size="lg" /> : null}
        <Heading level={1}>{title}</Heading>
      </VStack>
      {status ? (
        <HStack gap={2} vAlign="center">
          {status.isWaiting ? <Spinner size="sm" /> : null}
          <Text>{status.words}</Text>
        </HStack>
      ) : null}
      {picks ? (
        <VStack gap={3} hAlign="stretch">
          {picks}
        </VStack>
      ) : null}
      {notice}
      {end}
      <Text color="secondary" size="sm">
        {note}
      </Text>
    </VStack>
  );
}

/**
 * The page another device opens from the composer's code. It reads nothing of the person's: it
 * waits for their yes on the composer's side, then sends each photo or video taken here until
 * either side ends the session. The host gives it its credential; the page never sees one.
 * `renderFrame` draws its pieces in the app's own frame; without one, Theorem's column draws them.
 *
 * why: The photo and video buttons ask for `image/*` and `video/*`, never a named type such as
 * `image/heic`; probed 2026-12-14: Safari on iOS converts a capture to HEIC when the accept list
 * names it (WebKit bug 303803). The host judges what arrives by its contents either way.
 */
export function AnotherDeviceCapturePage({
  host,
  mark,
  renderFrame,
}: {
  host: AnotherDeviceSendHost;
  /** The app's mark, above the heading in Theorem's frame, at the theme's large icon size. */
  mark?: AppMark;
  /** Draws the page's pieces in the app's own frame. */
  renderFrame?: (parts: AnotherDeviceCapturePageParts) => ReactNode;
}) {
  const t = useLabels();
  const { view, disconnect } = useSendSession(host);
  const [sending, setSending] = useState<Sending>(null);
  const [sent, setSent] = useState(0);
  const [refusal, setRefusal] = useState<AnotherDeviceSendRefusal | null>(null);

  const send = async (file: File) => {
    setRefusal(null);
    setSending({ fraction: 0 });
    const answer = await host
      .send(file, (fraction) => setSending({ fraction }), new AbortController().signal)
      .catch(() => ({ ok: false as const, reason: 'failed' as const }));
    setSending(null);
    if (answer.ok) setSent((n) => n + 1);
    else setRefusal(answer.reason);
  };

  const pieces = (): Omit<AnotherDeviceCapturePageParts, 'title' | 'note'> => {
    const none = { picks: null, notice: null, end: null };
    if (view.phase === 'opening')
      return { status: { words: t('@theorem.capture_page.opening'), isWaiting: true }, ...none };
    if (view.phase === 'disconnected')
      return { status: { words: t('@theorem.capture_page.ended'), isWaiting: false }, ...none };
    const { session } = view;
    if (session.state === 'asking')
      return { status: { words: t('@theorem.capture_page.asking'), isWaiting: true }, ...none };
    if (session.state === 'closed') {
      const words = t(`@theorem.capture_page.${session.reason}`);
      return { status: { words, isWaiting: false }, ...none };
    }
    const busy = sending !== null;
    const photos = session.accept.some((mime) => mime.startsWith('image/'));
    const videos = session.accept.some((mime) => mime.startsWith('video/'));
    const picks = (
      <>
        {photos ? (
          <PickButton
            label={t('@theorem.capture_page.photo')}
            icon={<Icons.camera size={18} />}
            accept="image/*"
            capture="environment"
            variant="primary"
            isDisabled={busy}
            onFile={send}
          />
        ) : null}
        {videos ? (
          <PickButton
            label={t('@theorem.capture_page.video')}
            icon={<Icons.videoOn size={18} />}
            accept="video/*"
            capture="environment"
            variant="secondary"
            isDisabled={busy}
            onFile={send}
          />
        ) : null}
        <PickButton
          label={t('@theorem.capture_page.library')}
          icon={<Icons.attachThisDevice size={18} />}
          accept={[photos ? 'image/*' : '', videos ? 'video/*' : ''].filter(Boolean).join(',')}
          variant="secondary"
          isDisabled={busy}
          onFile={send}
        />
      </>
    );
    const notice = sending ? (
      <ProgressBar
        label={t('@theorem.capture_page.sending', { percent: Math.round(sending.fraction * 100) })}
        value={Math.round(sending.fraction * 100)}
      />
    ) : refusal ? (
      <Banner status="warning" role="status" title={t(`@theorem.capture_page.${refusal}`)} />
    ) : sent > 0 ? (
      <Banner
        status="success"
        role="status"
        title={t('@theorem.capture_page.sent', { count: sent })}
      />
    ) : null;
    const end = (
      <Button
        label={t('@theorem.capture_page.end')}
        variant="ghost"
        size="lg"
        onClick={disconnect}
      />
    );
    return { status: null, picks, notice, end };
  };

  const draw = renderFrame ?? defaultFrame(mark);
  return draw({
    title: t('@theorem.capture_page.title'),
    note: t('@theorem.capture_page.never_sign_in'),
    ...pieces(),
  });
}
