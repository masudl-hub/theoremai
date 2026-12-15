import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { HStack } from '@astryxdesign/core/HStack';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  type AnotherDeviceCaptureHost,
  type AnotherDeviceCaptureRun,
  type AnotherDeviceCaptureView,
  startAnotherDeviceCapture,
} from '../client/another-device-capture.ts';
import { Icons } from './icons.ts';
import type { LabelText } from './labels.ts';
import { useLabels } from './labels-provider.tsx';
import { QrCode, type QrCodeLook } from './QrCode.tsx';

/** The code's side in the dialog. */
const CODE_SIDE = '15rem';
const DIALOG_WIDTH = 400;
const MS_PER_MINUTE = 60_000;

/** What a composer needs to take photos and videos on another device. */
export type AnotherDeviceCaptureOptions = {
  host: AnotherDeviceCaptureHost;
  /** How the code is drawn; `dots` when absent. */
  look?: QrCodeLook;
  /** The app's mark, at the code's centre. */
  mark?: ReactNode;
};

/** The composer's session with another device: what it shows, and the person's controls. */
export type AnotherDeviceCapture = {
  /** Null while no session runs. */
  view: AnotherDeviceCaptureView | null;
  /** Starts a session with a new code; one running before it ends. */
  start: () => void;
  /** Ends the session, if one runs. */
  stop: () => void;
  connect: () => void;
  decline: () => void;
};

/**
 * Runs the composer's session with another device. Each shot goes to `onFile`, the same staging a
 * picked file takes. The session ends when the composer goes away or its host changes.
 */
export function useAnotherDeviceCapture(
  host: AnotherDeviceCaptureHost | undefined,
  onFile: (file: File) => void,
): AnotherDeviceCapture {
  const [view, setView] = useState<AnotherDeviceCaptureView | null>(null);
  const running = useRef<{ run: AnotherDeviceCaptureRun; stop: AbortController } | null>(null);
  // why: A shot lands seconds after the run started; it is staged with the composer's files as
  // they are then, not as they were when the run began.
  const stage = useEffectEvent((file: File) => onFile(file));
  const stop = () => {
    running.current?.stop.abort();
    running.current = null;
    setView(null);
  };
  const start = () => {
    if (!host) return;
    running.current?.stop.abort();
    const controller = new AbortController();
    const run = startAnotherDeviceCapture({
      host,
      onView: setView,
      onFile: stage,
      signal: controller.signal,
    });
    running.current = { run, stop: controller };
  };
  useEffect(() => {
    if (!host) return;
    // invariant: A composer that goes away, or changes host, leaves no session open.
    return () => {
      running.current?.stop.abort();
      running.current = null;
      setView(null);
    };
  }, [host]);
  return {
    view,
    start,
    stop,
    connect: () => running.current?.run.connect(),
    decline: () => running.current?.run.decline(),
  };
}

/** Whether the session can take shots: a device is connected. */
export function isAnotherDeviceConnected(
  view: AnotherDeviceCaptureView | null,
): view is Extract<AnotherDeviceCaptureView, { phase: 'connected' }> {
  return view?.phase === 'connected';
}

function minutesLeft(expiresAt: number): number {
  return Math.max(1, Math.round((expiresAt - Date.now()) / MS_PER_MINUTE));
}

/** The dialog's words for where the session stands: a line, and a quieter one under it. */
function statusWords(
  t: LabelText,
  view: AnotherDeviceCaptureView,
): { line: string; under?: string } {
  switch (view.phase) {
    case 'starting':
      return { line: t('@theorem.capture.starting') };
    case 'showing':
      return {
        line: t('@theorem.capture.waiting'),
        under: t('@theorem.capture.lasts', {
          minutes: minutesLeft(view.expiresAt),
        }),
      };
    case 'asking':
      return {
        line: t('@theorem.capture.asking', { device: view.device }),
        under: t('@theorem.capture.asking.under'),
      };
    case 'connected':
      return {
        line: t('@theorem.capture.connected', { device: view.device }),
        under: t('@theorem.capture.received', { count: view.received }),
      };
    case 'ended':
      return {
        line: t(`@theorem.capture.ended.${view.reason}`),
        under:
          view.received > 0 ? t('@theorem.capture.received', { count: view.received }) : undefined,
      };
    case 'refused':
      return {
        line: t('@theorem.capture.too_many_codes', { minutes: minutesLeft(view.retryAt) }),
      };
    case 'failed':
      return { line: t('@theorem.capture.failed') };
  }
}

/** The code while one is shown, the device's glyph while it asks, a spinner while one is made. */
function CodeArea({
  view,
  options,
}: {
  view: AnotherDeviceCaptureView;
  options: AnotherDeviceCaptureOptions;
}) {
  const t = useLabels();
  if (view.phase === 'showing') {
    return (
      <QrCode
        text={view.address}
        label={t('@theorem.capture.code')}
        look={options.look}
        mark={options.mark}
        size={CODE_SIDE}
      />
    );
  }
  if (view.phase === 'starting') return <Spinner size="xl" />;
  if (view.phase === 'asking' || view.phase === 'connected') {
    return <Icons.anotherDevice size={48} aria-hidden />;
  }
  return null;
}

/** The dialog's buttons, by where the session stands. */
function DialogActions({
  view,
  capture,
  onClose,
}: {
  view: AnotherDeviceCaptureView;
  capture: AnotherDeviceCapture;
  onClose: () => void;
}) {
  const t = useLabels();
  const endAndClose = () => {
    capture.stop();
    onClose();
  };
  switch (view.phase) {
    case 'asking':
      return (
        <>
          <Button label={t('@theorem.capture.decline')} onClick={capture.decline} />
          <Button
            label={t('@theorem.capture.connect')}
            variant="primary"
            onClick={capture.connect}
          />
        </>
      );
    case 'connected':
      return (
        <>
          <Button label={t('@theorem.capture.end')} onClick={endAndClose} />
          <Button label={t('@theorem.capture.done')} variant="primary" onClick={onClose} />
        </>
      );
    case 'ended':
    case 'failed':
      return (
        <>
          <Button label={t('@theorem.capture.close')} onClick={endAndClose} />
          <Button
            label={t('@theorem.capture.new_code')}
            variant="primary"
            onClick={capture.start}
          />
        </>
      );
    case 'refused':
      return <Button label={t('@theorem.capture.close')} onClick={endAndClose} />;
    default:
      return <Button label={t('@theorem.capture.cancel')} onClick={endAndClose} />;
  }
}

export type AnotherDeviceCaptureDialogProps = {
  isOpen: boolean;
  /** The dialog closed. A connected device stays connected; the composer shows it. */
  onClose: () => void;
  capture: AnotherDeviceCapture;
  options: AnotherDeviceCaptureOptions;
};

/**
 * The dialog for taking photos and videos on another device: the code to scan, the person's yes
 * to the device that opened it, then the connected device and what it has sent. Closing it before
 * a device connects ends the session; after, the session runs on until the person ends it.
 */
export function AnotherDeviceCaptureDialog({
  isOpen,
  onClose,
  capture,
  options,
}: AnotherDeviceCaptureDialogProps) {
  const t = useLabels();
  const view = capture.view ?? { phase: 'starting' };
  const words = statusWords(t, view);
  const close = () => {
    if (!isAnotherDeviceConnected(capture.view)) capture.stop();
    onClose();
  };
  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      width={DIALOG_WIDTH}
    >
      <DialogHeader
        title={t('@theorem.capture.title')}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      />
      <VStack gap={4} hAlign="center" paddingBlock={2}>
        <CodeArea view={view} options={options} />
        <VStack gap={1} hAlign="center">
          <Text justify="center">{words.line}</Text>
          {words.under ? (
            <Text justify="center" color="secondary" size="sm">
              {words.under}
            </Text>
          ) : null}
        </VStack>
        <HStack gap={2} hAlign="center">
          <DialogActions view={view} capture={capture} onClose={close} />
        </HStack>
      </VStack>
    </Dialog>
  );
}
