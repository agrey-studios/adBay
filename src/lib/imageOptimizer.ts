export const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB strictly
export const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB for PDF docs

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function isEditableImageFile(file: File): boolean {
  return (
    file.type === 'image/jpeg' ||
    file.type === 'image/png' ||
    file.type === 'image/webp' ||
    file.type === 'image/gif'
  );
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read image file.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function replaceExtension(name: string, mimeType: string): string {
  const ext = mimeType === 'image/webp' ? '.webp' : mimeType === 'image/png' ? '.png' : '.jpg';
  const stem = name.replace(/\.[^.]+$/, '') || 'image';
  return `${stem}${ext}`;
}

let cachedWebpSupport: boolean | null = null;
function supportsWebpEncode(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    cachedWebpSupport = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

export async function compressCanvasUnderLimit(
  sourceCanvas: HTMLCanvasElement,
  targetMaxBytes: number = MAX_IMAGE_BYTES,
  preferredMime?: 'image/webp' | 'image/jpeg'
): Promise<{ blob: Blob; mimeType: string }> {
  const primaryMime = preferredMime || (supportsWebpEncode() ? 'image/webp' : 'image/jpeg');
  const mimeCandidates: string[] = primaryMime === 'image/webp' ? ['image/webp', 'image/jpeg'] : ['image/jpeg'];
  const qualitySteps = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38, 0.3];
  const scaleSteps = [1, 0.85, 0.72, 0.6, 0.5, 0.4];

  let smallest: { blob: Blob; mimeType: string } | null = null;

  for (const scale of scaleSteps) {
    const targetW = Math.max(240, Math.round(sourceCanvas.width * scale));
    const targetH = Math.max(240, Math.round(sourceCanvas.height * scale));
    const canvas =
      scale === 1
        ? sourceCanvas
        : (() => {
            const c = document.createElement('canvas');
            c.width = targetW;
            c.height = targetH;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
            }
            return c;
          })();

    for (const mime of mimeCandidates) {
      for (const q of qualitySteps) {
        const blob = await canvasToBlob(canvas, mime, q);
        if (!blob) continue;
        if (!smallest || blob.size < smallest.blob.size) {
          smallest = { blob, mimeType: blob.type || mime };
        }
        if (blob.size <= targetMaxBytes) {
          return { blob, mimeType: blob.type || mime };
        }
      }
    }
  }

  if (smallest && smallest.blob.size <= targetMaxBytes) {
    return smallest;
  }

  // Last-resort tiny JPEG pass for extremely noisy images
  const emergency = document.createElement('canvas');
  emergency.width = Math.min(sourceCanvas.width, 480);
  emergency.height = Math.max(
    120,
    Math.round((sourceCanvas.height / Math.max(1, sourceCanvas.width)) * emergency.width)
  );
  const ctx = emergency.getContext('2d');
  if (ctx) {
    ctx.drawImage(sourceCanvas, 0, 0, emergency.width, emergency.height);
  }
  const fallbackBlob = await canvasToBlob(emergency, 'image/jpeg', 0.35);
  if (fallbackBlob && fallbackBlob.size <= targetMaxBytes) {
    return { blob: fallbackBlob, mimeType: 'image/jpeg' };
  }
  if (smallest) return smallest;
  throw new Error('Could not optimize image under 1 MB.');
}

export async function optimizeImageUnder1MB(
  file: File,
  options?: { maxDimension?: number; maxBytes?: number; keepSmallOriginal?: boolean }
): Promise<File> {
  if (!isEditableImageFile(file)) {
    return file;
  }
  const maxBytes = options?.maxBytes ?? MAX_IMAGE_BYTES;
  const maxDimension = options?.maxDimension ?? 1600;

  // Preserve small animated GIFs already within 1 MB
  if (file.type === 'image/gif' && file.size <= maxBytes) {
    return file;
  }

  // Keep already-compact files if explicitly requested
  if (options?.keepSmallOriginal && file.size <= Math.min(maxBytes, 350 * 1024)) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) {
      throw new Error('Invalid image dimensions.');
    }

    const ratio = Math.min(1, maxDimension / Math.max(natW, natH));
    const drawW = Math.max(1, Math.round(natW * ratio));
    const drawH = Math.max(1, Math.round(natH * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = drawW;
    canvas.height = drawH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image editor is unavailable in this browser.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, drawW, drawH);

    // If PNG/WebP is already <= 1 MB and wasn't resized, preserve transparency if WebP supports it
    const { blob, mimeType } = await compressCanvasUnderLimit(canvas, maxBytes);

    // If the original was already smaller than compressed AND <= 1 MB, keep the original file
    if (file.size <= maxBytes && file.size <= blob.size && ratio === 1) {
      return file;
    }

    if (blob.size > maxBytes) {
      throw new Error('Image must be 1 MB or less. Please crop or use a smaller photo.');
    }

    return new File([blob], replaceExtension(file.name, mimeType), {
      type: mimeType,
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface ImageEditState {
  crop: { x: number; y: number; w: number; h: number }; // normalized 0..1 of rotated image bounds
  rotation: 0 | 90 | 180 | 270;
  flipX: boolean;
  flipY: boolean;
  brightness: number; // 50..150
  contrast: number; // 50..150
  saturation: number; // 0..200
}

export function renderTransformedBaseCanvas(
  img: HTMLImageElement,
  rotation: 0 | 90 | 180 | 270,
  flipX: boolean,
  flipY: boolean,
  brightness: number,
  contrast: number,
  saturation: number,
  maxSide: number = 1600
): HTMLCanvasElement {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const rotated = rotation === 90 || rotation === 270;
  const rawW = rotated ? natH : natW;
  const rawH = rotated ? natW : natH;
  const scale = Math.min(1, maxSide / Math.max(rawW, rawH));
  const outW = Math.max(1, Math.round(rawW * scale));
  const outH = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  const drawW = natW * scale;
  const drawH = natH * scale;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  return canvas;
}

export async function renderEditedImageFile(
  img: HTMLImageElement,
  originalName: string,
  state: ImageEditState,
  targetMaxBytes: number = MAX_IMAGE_BYTES,
  maxOutputDimension: number = 1400
): Promise<File> {
  const baseCanvas = renderTransformedBaseCanvas(
    img,
    state.rotation,
    state.flipX,
    state.flipY,
    state.brightness,
    state.contrast,
    state.saturation,
    Math.max(1800, maxOutputDimension)
  );

  const sx = Math.max(0, Math.min(baseCanvas.width - 1, Math.round(state.crop.x * baseCanvas.width)));
  const sy = Math.max(0, Math.min(baseCanvas.height - 1, Math.round(state.crop.y * baseCanvas.height)));
  const sw = Math.max(1, Math.min(baseCanvas.width - sx, Math.round(state.crop.w * baseCanvas.width)));
  const sh = Math.max(1, Math.min(baseCanvas.height - sy, Math.round(state.crop.h * baseCanvas.height)));

  const ratio = Math.min(1, maxOutputDimension / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * ratio));
  const dh = Math.max(1, Math.round(sh * ratio));

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = dw;
  cropCanvas.height = dh;
  const ctx = cropCanvas.getContext('2d');
  if (!ctx) throw new Error('Image editor is unavailable.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(baseCanvas, sx, sy, sw, sh, 0, 0, dw, dh);

  const { blob, mimeType } = await compressCanvasUnderLimit(cropCanvas, targetMaxBytes);
  if (blob.size > targetMaxBytes) {
    throw new Error('Image must be 1 MB or less. Try cropping tighter.');
  }

  return new File([blob], replaceExtension(originalName, mimeType), {
    type: mimeType,
    lastModified: Date.now(),
  });
}
