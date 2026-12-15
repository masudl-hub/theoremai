import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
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
 * The page another device opens from the composer's code. It reads nothing of the person's: it
 * waits for their yes on the composer's side, then sends each photo or video taken here until
 * either side ends the session. The host gives it its credential; the page never sees one.
 *
 * why: The photo and video buttons ask for `image/*` and `video/*`, never a named type such as
 * `image/heic`; probed 2026-12-14: Safari on iOS converts a capture to HEIC when the accept list
 * names it (WebKit bug 303803). The host judges what arrives by its contents either way.
 */
export function AnotherDeviceCapturePage({
  host,
  mark,
}: {
  host: AnotherDeviceSendHost;
  /** The app's mark, above the heading, at the theme's large icon size. */
  mark?: AppMark;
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

  const body = (): ReactNode => {
    if (view.phase === 'opening')
      return <Spinner size="xl" label={t('@theorem.capture_page.opening')} />;
    if (view.phase === 'disconnected') return <Text>{t('@theorem.capture_page.ended')}</Text>;
    const { session } = view;
    if (session.state === 'asking') {
      return (
        <VStack gap={2} hAlign="center">
          <Spinner size="lg" />
          <Text justify="center">{t('@theorem.capture_page.asking')}</Text>
        </VStack>
      );
    }
    if (session.state === 'closed') {
      return <Text justify="center">{t(`@theorem.capture_page.${session.reason}`)}</Text>;
    }
    const busy = sending !== null;
    const photos = session.accept.some((mime) => mime.startsWith('image/'));
    const videos = session.accept.some((mime) => mime.startsWith('video/'));
    return (
      <VStack gap={3} hAlign="stretch">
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
        {sending ? (
          <ProgressBar
            label={t('@theorem.capture_page.sending', {
              percent: Math.round(sending.fraction * 100),
            })}
            value={Math.round(sending.fraction * 100)}
          />
        ) : null}
        {refusal ? (
          <Banner status="warning" role="status" title={t(`@theorem.capture_page.${refusal}`)} />
        ) : null}
        {sent > 0 && !busy && !refusal ? (
          <Banner
            status="success"
            role="status"
            title={t('@theorem.capture_page.sent', { count: sent })}
          />
        ) : null}
        <Button label={t('@theorem.capture_page.end')} variant="ghost" onClick={disconnect} />
      </VStack>
    );
  };

  return (
    <VStack gap={5} padding={5} hAlign="stretch">
      <VStack gap={2} hAlign="center">
        {mark ? <Icon icon={mark} size="lg" /> : null}
        <Heading level={1}>{t('@theorem.capture_page.title')}</Heading>
      </VStack>
      {body()}
      <Text color="secondary" size="sm" justify="center">
        {t('@theorem.capture_page.never_sign_in')}
      </Text>
    </VStack>
  );
}
