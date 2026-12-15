const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif"]);
const MAX_PAGE_BYTES = 2_000_000;
const PAGE_TIMEOUT_MS = 10_000;

export interface ImageAttachment {
  name: string;
  filename: string;
  data: Uint8Array;
}

export interface ImageCandidate {
  url: string;
  direct: boolean;
}

export interface ImageExtraction {
  text: string;
  candidates: ImageCandidate[];
}

function imageExtension(url: URL): string | null {
  const lastSegment = url.pathname.split("/").pop() ?? "";
  const fromPath = lastSegment.includes(".") ? lastSegment.split(".").pop()?.toLowerCase() : undefined;
  if (fromPath && IMAGE_EXTENSIONS.has(fromPath)) return fromPath;

  const fromQuery = url.searchParams.get("format")?.toLowerCase();
  if (fromQuery && IMAGE_EXTENSIONS.has(fromQuery)) return fromQuery;
  return null;
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }

  if (/^\d+$/.test(host)) return true;

  if (host.includes(":")) {
    return (
      host === "::1" ||
      host === "::" ||
      host.startsWith("::ffff:") ||
      /^f[cd]/.test(host) ||
      /^fe[89ab]/.test(host)
    );
  }

  const parts = host.split(".");
  if (parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part))) {
    const [a = 0, b = 0] = parts.map(Number);
    if (a > 255 || b > 255) return true;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }

  return false;
}

/** Allow only plain HTTPS URLs on public hosts (no credentials, no private IPs). */
export function isSafeHttpUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }

  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  return !isPrivateHost(url.hostname);
}

/** Allow only direct HTTPS image URLs with a known extension. */
export function isSafeImageUrl(raw: string): boolean {
  if (!isSafeHttpUrl(raw)) return false;
  return imageExtension(new URL(raw)) !== null;
}

function contentTypeExtension(contentType: string): string | null {
  const type = contentType.split(";")[0]?.trim().toLowerCase();
  switch (type) {
    case "image/png":
      return "png";
    case "image/jpeg":
    case "image/jpg":
      return "jpg";
    case "image/gif":
      return "gif";
    case "image/webp":
      return "webp";
    case "image/avif":
      return "avif";
    default:
      return null;
  }
}

/**
 * Pull image references out of a model reply.
 * The model is instructed to use `image: <url>` lines, but markdown images work too.
 * A reference can be a direct image URL or a page that may contain an image.
 */
export function extractImageCandidates(content: string, maxCandidates = 1): ImageExtraction {
  const candidates: ImageCandidate[] = [];
  const kept: string[] = [];
  const limit = Math.max(0, maxCandidates);

  const add = (raw: string): void => {
    if (candidates.length < limit) {
      candidates.push({ url: raw, direct: isSafeImageUrl(raw) });
    }
  };

  for (const line of content.split("\n")) {
    const marker = /^\s*image:\s*(\S+)\s*$/i.exec(line);
    if (marker?.[1]) {
      const raw = marker[1];
      if (isSafeHttpUrl(raw)) {
        add(raw);
        continue;
      }
      kept.push(line);
      continue;
    }

    const replaced = line.replace(
      /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g,
      (full: string, raw: string) => {
        if (!isSafeHttpUrl(raw)) return full;
        add(raw);
        return "";
      },
    );
    kept.push(replaced);
  }

  return {
    text: kept.join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(),
    candidates,
  };
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x([0-9a-f]+);/gi, (full: string, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    })
    .replace(/&#(\d+);/g, (full: string, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    });
}

function parseAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(tag))) {
    const name = match[1]?.toLowerCase();
    if (!name) continue;
    attributes[name] = decodeHtml(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

function extractPageImage(html: string, baseUrl: string): string | null {
  const metaKeys = new Set([
    "og:image",
    "og:image:url",
    "og:image:secure_url",
    "twitter:image",
    "twitter:image:src",
  ]);
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = parseAttributes(tag);
    const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
    const content = attrs.content;
    if (content && metaKeys.has(key)) {
      const resolved = resolveImageUrl(content, baseUrl);
      if (resolved) return resolved;
    }
  }

  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attrs = parseAttributes(tag);
    const rels = (attrs.rel ?? "").toLowerCase().split(/\s+/);
    if (rels.includes("image_src") && attrs.href) {
      const resolved = resolveImageUrl(attrs.href, baseUrl);
      if (resolved) return resolved;
    }
  }

  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    const attrs = parseAttributes(tag);
    if (attrs.src) {
      const resolved = resolveImageUrl(attrs.src, baseUrl);
      if (resolved) return resolved;
    }
  }

  return null;
}

function resolveImageUrl(raw: string, baseUrl: string): string | null {
  if (!raw || raw.startsWith("data:")) return null;
  try {
    const resolved = new URL(decodeHtml(raw), baseUrl).toString();
    return isSafeImageUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

async function readLimitedBytes(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) return null;

  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    return buffer.byteLength <= maxBytes ? buffer : null;
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (size < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      size += value.byteLength;
      if (size > maxBytes) return null;
      chunks.push(Buffer.from(value));
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
  }

  return new Uint8Array(Buffer.concat(chunks, size));
}

async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) return "";
  if (!response.body) return (await response.text()).slice(0, maxBytes);

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (size < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(Buffer.from(value));
      size += value.byteLength;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
  }
  return Buffer.concat(chunks, Math.min(size, maxBytes)).toString("utf8");
}

/** Fetch a regular page and return its primary image URL (og:image/twitter:image/img). */
export async function resolvePageImage(
  pageUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = PAGE_TIMEOUT_MS,
): Promise<string | null> {
  if (!isSafeHttpUrl(pageUrl)) return null;

  try {
    const response = await fetchImpl(pageUrl, {
      headers: { "user-agent": "vxAI (image attachment resolver)" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;

    const finalUrl = response.url || pageUrl;
    if (!isSafeHttpUrl(finalUrl)) return null;

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !/text\/html|application\/xhtml\+xml/i.test(contentType)) return null;

    const html = await readLimitedText(response, MAX_PAGE_BYTES);
    return html ? extractPageImage(html, finalUrl) : null;
  } catch {
    return null;
  }
}

/** Resolve references into ready-to-send Fluxer attachments. */
export async function resolveImageAttachments(
  candidates: ImageCandidate[],
  maxImages = 1,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageAttachment[]> {
  const images: ImageAttachment[] = [];
  const limit = Math.max(0, maxImages);

  for (const candidate of candidates) {
    if (images.length >= limit) break;
    const resolved = candidate.direct ? candidate.url : await resolvePageImage(candidate.url, fetchImpl);
    if (!resolved || !isSafeImageUrl(resolved)) continue;

    const image = await downloadImage(resolved, images.length + 1, fetchImpl);
    if (image) images.push(image);
  }

  return images;
}

/** Download image bytes so Fluxer receives a valid attachment instead of a hotlink. */
export async function downloadImage(
  url: string,
  index: number,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = PAGE_TIMEOUT_MS,
  maxBytes = 10_000_000,
): Promise<ImageAttachment | null> {
  if (!isSafeImageUrl(url)) return null;

  try {
    const response = await fetchImpl(url, {
      headers: { "user-agent": "vxAI (image attachment fetcher)" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;

    const finalUrl = response.url || url;
    if (!isSafeHttpUrl(finalUrl)) return null;

    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    if (!contentType.startsWith("image/")) return null;

    const data = await readLimitedBytes(response, maxBytes);
    if (!data || data.byteLength === 0) return null;

    const extension = contentTypeExtension(contentType) ?? imageExtension(new URL(finalUrl)) ?? "jpg";
    const name = `image-${index}.${extension}`;
    return { name, filename: name, data };
  } catch {
    return null;
  }
}
