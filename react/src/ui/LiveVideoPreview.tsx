import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import type { LiveFacingMode } from '../client/live/live-video.ts';
import type { LiveVideoFit, LiveVideoOverlay } from '../client/live/live-video-view.ts';
import { useLabels } from './labels-provider.tsx';

export type LiveVideoPreviewProps = {
  video: HTMLVideoElement;
  facingMode: LiveFacingMode;
  /** The box's width over its height. Default `4 / 3`. */
  aspectRatio?: number;
  /** How the picture fills the box. Default `cover`. */
  fit?: LiveVideoFit;
  /** `false` never mirrors the user-facing camera. Default `true`. */
  mirrorUserCamera?: boolean;
  /** Drawn over the picture; see {@link LiveVideoOverlay}. */
  overlay?: LiveVideoOverlay;
};

const FILL: CSSProperties = { position: 'relative', width: '100%', height: '100%' };
const HOST: CSSProperties = { width: '100%', height: '100%' };
const OVER: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };

/**
 * The camera preview: atop the call's captions, or in its tile. The capture element comes
 * from the session client, so it is mounted imperatively; it carries its own fill and mirror
 * styles. The overlay is a sibling of its host, so mounting the element never removes it.
 */
export function LiveVideoPreview({
  video,
  facingMode,
  aspectRatio = 4 / 3,
  fit = 'cover',
  mirrorUserCamera = true,
  overlay,
}: LiveVideoPreviewProps) {
  const t = useLabels();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mirrored = mirrorUserCamera && facingMode === 'user';
  const frame = useFrameSize(video);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    Object.assign(video.style, { width: '100%', height: '100%', display: 'block' });
    host.replaceChildren(video);
    return () => {
      if (video.parentElement === host) host.removeChild(video);
    };
  }, [video]);

  useEffect(() => {
    video.style.objectFit = fit;
  }, [video, fit]);

  useEffect(() => {
    video.style.transform = mirrored ? 'scaleX(-1)' : '';
  }, [video, mirrored]);

  return (
    <AspectRatio ratio={aspectRatio} fit="cover">
      <div style={FILL}>
        <div ref={hostRef} style={HOST} aria-label={t('@theorem.live.camera_preview')} role="img" />
        {overlay ? (
          <div style={OVER}>
            {overlay({ video, ...frame, facingMode, mirrored, fit, aspectRatio })}
          </div>
        ) : null}
      </div>
    </AspectRatio>
  );
}

/** The camera picture's size, kept current when the first picture comes and when it changes, as on a flip. */
function useFrameSize(video: HTMLVideoElement) {
  const [size, setSize] = useState({
    frameWidth: video.videoWidth,
    frameHeight: video.videoHeight,
  });
  useEffect(() => {
    const read = () => setSize({ frameWidth: video.videoWidth, frameHeight: video.videoHeight });
    read();
    video.addEventListener('loadedmetadata', read);
    video.addEventListener('resize', read);
    return () => {
      video.removeEventListener('loadedmetadata', read);
      video.removeEventListener('resize', read);
    };
  }, [video]);
  return size;
}
