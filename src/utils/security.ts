const SAFE_RASTER_DATA_IMAGE_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

const SAFE_RELATIVE_ASSET_RE =
  /^\/(api\/media\/files\/[a-zA-Z0-9_-]{1,128}\/[a-zA-Z0-9._-]{1,140}|src\/assets\/[a-zA-Z0-9._/-]+)$/;

/**
 * Validates and normalizes an external or internal media/navigation URL.
 * Blocks javascript:, vbscript:, data:text/html, protocol-relative // links, and directory traversal.
 */
export function sanitizeSafeUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  // Block control chars, whitespace injection inside scheme, or protocol-relative redirects
  if (/[\u0000-\u001F\u007F]/.test(trimmed) || trimmed.startsWith('//')) {
    return null;
  }

  if (SAFE_RELATIVE_ASSET_RE.test(trimmed) && !trimmed.includes('..')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Allows only safe http(s) URLs, validated internal media paths, or raster data:image URIs for <img> tags.
 * Never permits SVG data URIs or executable schemes.
 */
export function sanitizeImageSrc(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (SAFE_RASTER_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }

  return sanitizeSafeUrl(trimmed);
}
