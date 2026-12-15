const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/avif",
]);

export interface AttachmentLike {
  filename: string;
  contentType: string | null;
  size: number;
  url: string | null;
  proxyUrl: string | null;
  expired: boolean;
}

export interface ImageInput {
  url: string;
  contentType: string;
  filename: string;
}

function isHttpsUrl(raw: string): boolean {
  try {
    return new URL(raw).protocol === "https:";
  } catch {
    return false;
  }
}

/** Fluxer Media Proxy can resize stored attachments and signed external media. */
const VISION_MAX_EDGE = 1024;

/**
 * Ask the Fluxer Media Proxy for a smaller image before sending it to a vision
 * model. Only paths the media proxy serves are touched; signed third-party
 * URLs are left alone because adding a query parameter can break them.
 */
export function withVisionTransform(raw: string, maxEdge = VISION_MAX_EDGE): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }

  if (url.protocol !== "https:") return raw;
  const servedByMediaProxy =
    url.pathname.startsWith("/attachments/") || url.pathname.startsWith("/external/");
  if (!servedByMediaProxy) return raw;
  if (url.searchParams.has("width") || url.searchParams.has("height") || url.searchParams.has("size")) {
    return raw;
  }

  const edge = Math.max(1, Math.min(16_384, Math.floor(maxEdge)));
  url.searchParams.set("width", String(edge));
  return url.toString();
}

/**
 * Collect image attachments that can be sent to a vision model.
 * Uses the direct URL first, then proxyUrl, and only accepts https image URLs.
 */
export function collectImageAttachments(
  attachments: Iterable<AttachmentLike>,
  maxImages: number,
  maxBytes: number,
): ImageInput[] {
  if (maxImages <= 0 || maxBytes <= 0) return [];

  const images: ImageInput[] = [];
  const seen = new Set<string>();

  for (const attachment of attachments) {
    if (images.length >= maxImages) break;
    if (attachment.expired) continue;
    if (!attachment.contentType) continue;

    const contentType = attachment.contentType.toLowerCase();
    if (!IMAGE_TYPES.has(contentType)) continue;
    if (attachment.size <= 0 || attachment.size > maxBytes) continue;

    const url = attachment.url ?? attachment.proxyUrl;
    if (!url || !isHttpsUrl(url) || seen.has(url)) continue;

    seen.add(url);
    images.push({ url: withVisionTransform(url), contentType, filename: attachment.filename });
  }

  return images;
}
