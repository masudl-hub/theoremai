import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Grid } from '@astryxdesign/core/Grid';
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
import { useSecondTicker } from '../hooks/use-second-ticker.ts';
import { anotherDeviceStatusWords } from './another-device-status.ts';
import { Icons } from './icons.ts';
import { useLabels } from './labels-provider.tsx';
import { type AppMark, QrCode, type QrCodeLook } from './QrCode.tsx';

/** The code's side in the dialog. */
const CODE_SIDE = '15rem';
const DIALOG_WIDTH = 400;
/** The room the words keep, in each line's own line height (`lh`). */
const WORDS_ROOM = { line: { minHeight: '2lh' }, under: { minHeight: '1lh' } } as const;

/** What a composer needs to take photos and videos on another device. */
export type AnotherDeviceCaptureOptions = {
  host: AnotherDeviceCaptureHost;
  /** How the code is drawn; `dots` when absent. */
  look?: QrCodeLook;
  /** The app's mark, at the code's centre. */
  mark?: AppMark;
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

/**
 * What fills the code's square: the spinner while a code is made, the code while it is shown, and
 * the device's glyph while it asks or is connected. Null once the session is over: the square then
 * keeps the last of the code or glyph, ended.
 */
type CodeAreaShows = 'spinner' | 'code' | 'glyph';

function codeAreaShows(view: AnotherDeviceCaptureView): CodeAreaShows | null {
  switch (view.phase) {
    case 'starting':
      return 'spinner';
    case 'showing':
      return 'code';
    case 'asking':
    case 'connected':
      return 'glyph';
    default:
      return null;
  }
}

/**
 * How an ended piece looks: dimmed, and blurred by a twenty-fourth of its own side. On the code that
 * is wider than one of its modules, so no camera reads a code that no longer works; the glyph stays
 * a phone.
 */
const ENDED_OPACITY = 0.4;
const endedBlur = (side: string): string => `blur(calc(${side} / 24))`;
/** The device's glyph, in pixels as Icons take it. */
const GLYPH_SIZE = 48;

/** A piece of the square: hidden, shown, or shown ended. */
type PieceLook = 'hidden' | 'shown' | 'ended';

/** In, and into the ended look, on the theme's entrance. */
const PIECE_ARRIVES =
  'opacity var(--duration-medium) var(--ease-entrance), filter var(--duration-medium) var(--ease-entrance)';
/** Out on the theme's exit. */
const PIECE_LEAVES =
  'opacity var(--duration-exit) var(--ease-exit), filter var(--duration-exit) var(--ease-exit)';
/** Under Reduce Motion and a finger: a cross-fade, opacity only, within Astryx's 200 ms cap. */
const PIECE_CROSS_FADES = 'opacity min(var(--duration-fast), 200ms) var(--ease-standard)';
/** Under Reduce Motion and a mouse: at once. */
const PIECE_STILL = 'none';

/** How the square moves, by the person's Reduce Motion setting and pointer (`npx astryx docs motion`). */
type SquareMotion = 'full' | 'cross-fade' | 'still';

function squareMotion(): SquareMotion {
  const reduces = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (!reduces) return 'full';
  const isTouch = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
  return isTouch ? 'cross-fade' : 'still';
}

/** How see-through a piece is in each look. */
const PIECE_OPACITY = { hidden: 0, shown: 1, ended: ENDED_OPACITY } as const;

/** How a piece moves into a look: each answer is one of the named values above. */
const pieceTransition = (motion: SquareMotion, look: PieceLook): string =>
  motion === 'full'
    ? look === 'hidden'
      ? PIECE_LEAVES
      : PIECE_ARRIVES
    : motion === 'cross-fade'
      ? PIECE_CROSS_FADES
      : PIECE_STILL;

/** The piece's blur: only an ended piece blurs. */
const pieceFilter = (look: PieceLook, side: string): string =>
  look === 'ended' ? endedBlur(side) : 'none';

/** One piece of the square, laid in the square's one cell, centred, in its look. */
function CodeAreaPiece({
  look,
  motion,
  side,
  children,
}: {
  look: PieceLook;
  motion: SquareMotion;
  /** The piece's own side, which its ended blur is a fraction of. */
  side: string;
  children: ReactNode;
}) {
  const isShown = look === 'shown';
  return (
    <VStack
      hAlign="center"
      vAlign="center"
      // why: a hidden piece and an ended one, whose code no longer works, are not read out.
      aria-hidden={!isShown}
      style={{
        gridArea: '1 / 1',
        opacity: PIECE_OPACITY[look],
        filter: pieceFilter(look, side),
        transition: pieceTransition(motion, look),
        pointerEvents: isShown ? undefined : 'none',
      }}
    >
      {children}
    </VStack>
  );
}

/**
 * The code's square, the same size in every phase, so the dialog keeps one height from open to
 * close. The spinner, the code and the device's glyph sit in it together and cross-fade. Once the
 * session is over, whichever of the code and the glyph it showed last stays, ended; a session that
 * never showed either leaves the square empty.
 */
function CodeArea({
  view,
  options,
}: {
  view: AnotherDeviceCaptureView;
  options: AnotherDeviceCaptureOptions;
}) {
  const t = useLabels();
  const shows = codeAreaShows(view);
  const motion = squareMotion();
  const [lastAddress, setLastAddress] = useState<string | null>(null);
  // why: an ended session keeps whichever of the code and the glyph the square showed last.
  const [lastShown, setLastShown] = useState<'code' | 'glyph' | null>(null);
  if (view.phase === 'showing' && view.address !== lastAddress) setLastAddress(view.address);
  if ((shows === 'code' || shows === 'glyph') && shows !== lastShown) setLastShown(shows);
  const lookOf = (piece: CodeAreaShows): PieceLook => {
    if (shows === null) return lastShown === piece ? 'ended' : 'hidden';
    return shows === piece ? 'shown' : 'hidden';
  };
  return (
    <Grid columns={1} width={CODE_SIDE} height={CODE_SIDE}>
      <CodeAreaPiece look={lookOf('spinner')} motion={motion} side={CODE_SIDE}>
        <Spinner size="xl" />
      </CodeAreaPiece>
      <CodeAreaPiece look={lookOf('code')} motion={motion} side={CODE_SIDE}>
        {lastAddress === null ? null : (
          <QrCode
            text={lastAddress}
            label={t('@theorem.capture.code')}
            look={options.look}
            mark={options.mark}
            size={CODE_SIDE}
          />
        )}
      </CodeAreaPiece>
      <CodeAreaPiece look={lookOf('glyph')} motion={motion} side={`${GLYPH_SIZE}px`}>
        <Icons.anotherDevice size={GLYPH_SIZE} aria-hidden />
      </CodeAreaPiece>
    </Grid>
  );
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
  // why: The time the code still lasts goes down while the dialog shows it.
  const now = useSecondTicker(isOpen && (view.phase === 'showing' || view.phase === 'refused'));
  const words = anotherDeviceStatusWords(t, view, now);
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
        {/* why: The words keep room for their longest phase, two lines and one under, so a phase
            that wraps differently leaves the dialog's height alone. */}
        <VStack gap={1} hAlign="center">
          <Text justify="center" style={WORDS_ROOM.line} aria-live="polite">
            {words.line}
          </Text>
          <Text justify="center" color="secondary" size="sm" style={WORDS_ROOM.under}>
            {words.under ?? ''}
          </Text>
        </VStack>
        <HStack gap={2} hAlign="center">
          <DialogActions view={view} capture={capture} onClose={close} />
        </HStack>
      </VStack>
    </Dialog>
  );
}
