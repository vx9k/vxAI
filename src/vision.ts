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
    images.push({ url, contentType, filename: attachment.filename });
  }

  return images;
}
