/** @module The camera of a live call, over the one the host opens. */

import type {
  LiveFacingMode,
  LiveVideoCapture,
  LiveVideoFrame,
  LiveVideoOptions,
} from '../../web/src/client/index.ts';
import { resolveVideoOptions } from '../../web/src/client/live/live-video.ts';
import type { TheoremHost } from './host.ts';

/** The number a constraint asks for: `640`, `{ ideal: 640 }` or `{ exact: 640 }`. */
function asked(size: ConstrainULong | undefined, missing: number): number {
  const { exact, ideal, max } = typeof size === 'object' ? size : { exact: size };
  return [exact, ideal, max].find((given) => given !== undefined) ?? missing;
}

/**
 * `startLiveVideoCapture` for the host's camera. `ended` is told when the camera stops by itself.
 * invariant: a camera that opens after `stop` is let go by the host, which tells nothing after it.
 */
export function cameraOver(host: TheoremHost, ended: () => void) {
  return (
    send: (data: string, mimeType: string) => boolean,
    options: LiveVideoOptions,
  ): Promise<LiveVideoCapture> => {
    const resolved = resolveVideoOptions(options);
    return new Promise((resolve, reject) => {
      let facing: LiveFacingMode = resolved.initialFacingMode;
      let every = resolved.frameIntervalMs;
      let timer: ReturnType<typeof setInterval> | undefined;
      let stopped = false;

      const grab = (): LiveVideoFrame | null => {
        const picture = stopped ? null : camera.grab();
        if (!picture) return null;
        return {
          ...picture,
          id: crypto.randomUUID(),
          // why: Swift reads `data`, so the same bytes are decoded only for one that asks for them.
          get bytes() {
            return Uint8Array.from(atob(picture.data), (char) => char.charCodeAt(0));
          },
          capturedAt: Date.now(),
          facingMode: facing,
        };
      };
      const run = () => {
        clearInterval(timer);
        timer = setInterval(() => {
          const frame = grab();
          if (frame && send(frame.data, frame.mimeType)) options.onFrame?.(frame);
        }, every);
      };
      const stop = () => {
        stopped = true;
        clearInterval(timer);
        camera.stop();
      };

      const camera = host.openCamera(
        {
          facing,
          width: asked(resolved.camera.width, 640),
          height: asked(resolved.camera.height, 480),
          mimeType: resolved.mimeType,
          quality: resolved.quality,
        },
        {
          opened(on) {
            facing = on;
            run();
            resolve({
              // why: The app draws the preview from the camera itself; the core only asks if there is one.
              video: {} as HTMLVideoElement,
              grab,
              facingMode: () => facing,
              flip: () =>
                new Promise((flipped, refused) => {
                  if (stopped) return flipped(facing);
                  camera.flip({
                    opened(now) {
                      facing = now;
                      flipped(now);
                    },
                    refused: (name, message) => refused(new DOMException(message, name)),
                  });
                }),
              setFrameIntervalMs(ms) {
                const next = resolveVideoOptions({ ...options, frameIntervalMs: ms });
                if (next.frameIntervalMs === every) return;
                every = next.frameIntervalMs;
                if (!stopped) run();
              },
              stop,
            });
          },
          refused: (name, message) => reject(new DOMException(message, name)),
          ended,
        },
      );
    });
  };
}
