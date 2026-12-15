/**
 * A video's first frame as a picture's object URL, or null when the browser cannot play the video
 * (a QuickTime file in some browsers). The video is let go once the frame is read; the caller
 * revokes the URL it gets.
 */
export function videoPoster(file: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const source = URL.createObjectURL(file);
    const video = document.createElement('video');
    const finish = (poster: string | null) => {
      URL.revokeObjectURL(source);
      video.removeAttribute('src');
      resolve(poster);
    };
    video.muted = true;
    video.preload = 'auto';
    video.onerror = () => finish(null);
    video.onloadeddata = () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (context === null || canvas.width === 0) return finish(null);
      context.drawImage(video, 0, 0);
      canvas.toBlob((frame) => finish(frame === null ? null : URL.createObjectURL(frame)));
    };
    video.src = source;
  });
}
