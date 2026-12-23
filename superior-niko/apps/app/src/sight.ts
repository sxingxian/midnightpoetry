// Show Niko: the camera, a shared screen or a photo. Niko looks at one still each time a question is asked; nothing is
// sent while it just shows, and nothing is kept.
export type SightKind = 'camera' | 'screen' | 'photo';
export interface Sight { kind: SightKind; stream?: MediaStream; url?: string; label: string }

/** Screen sharing exists in desktop browsers only; phone browsers don't offer it. */
export const canShareScreen = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia && !/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
export const canUseCamera = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

export async function startSight(kind: SightKind, file?: File): Promise<Sight> {
  if (kind === 'photo') {
    if (!file || !/^image\/(jpeg|png|webp|gif|heic|heif|avif)$/.test(file.type)) throw new Error('Pick a photo (JPEG, PNG or WebP).');
    return { kind, url: URL.createObjectURL(file), label: 'Photo' };
  }
  const stream = kind === 'camera'
    ? await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
    : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  const label = kind === 'camera' ? 'Camera' : `Screen · ${stream.getVideoTracks()[0]?.label?.slice(0, 40) || 'shared'}`;
  return { kind, stream, label };
}
export function stopSight(s: Sight | null) {
  s?.stream?.getTracks().forEach((t) => t.stop());
  if (s?.url) URL.revokeObjectURL(s.url);
}

const MAX_SIDE = 1024, MAX_CHARS = 780_000; // the server takes up to 600 KB of picture
/** One JPEG still of what Niko is being shown, as a data: URL, small enough for the server. */
export async function stillOf(s: Sight, video: HTMLVideoElement | null): Promise<string> {
  let src: CanvasImageSource, w: number, h: number;
  if (s.url) { const img = new Image(); img.src = s.url; await img.decode(); src = img; w = img.naturalWidth; h = img.naturalHeight; }
  else { if (!video || !video.videoWidth) throw new Error('The picture isn’t ready yet.'); src = video; w = video.videoWidth; h = video.videoHeight; }
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  for (const q of [0.8, 0.65, 0.5, 0.35]) { const url = c.toDataURL('image/jpeg', q); if (url.length <= MAX_CHARS) return url; }
  throw new Error('That picture is too detailed to send. Try a closer, simpler view.');
}
