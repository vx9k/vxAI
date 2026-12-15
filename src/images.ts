const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif"]);

export interface ImageAttachment {
  name: string;
  url: string;
}

export interface ImageExtraction {
  text: string;
  images: ImageAttachment[];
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

  // Integer/hex-ish host forms and anything without a dot that is not a normal name.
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

/** Only allow direct https image URLs on public hosts. */
export function isSafeImageUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }

  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (isPrivateHost(url.hostname)) return false;
  return imageExtension(url) !== null;
}

function attachmentName(raw: string, index: number): string {
  const url = new URL(raw);
  return `image-${index}.${imageExtension(url) ?? "jpg"}`;
}

function attachment(raw: string, index: number): ImageAttachment {
  return { name: attachmentName(raw, index), url: raw };
}

/**
 * Pull direct image URLs out of a model reply.
 * The model is instructed to use `image: <url>` lines, but markdown images work too.
 */
export function extractImages(content: string, maxImages = 1): ImageExtraction {
  const images: ImageAttachment[] = [];
  const kept: string[] = [];
  const limit = Math.max(0, maxImages);

  for (const line of content.split("\n")) {
    const marker = /^\s*image:\s*(\S+)\s*$/i.exec(line);
    if (marker?.[1]) {
      const raw = marker[1];
      if (isSafeImageUrl(raw)) {
        if (images.length < limit) images.push(attachment(raw, images.length + 1));
        continue;
      }
      kept.push(line);
      continue;
    }

    const replaced = line.replace(
      /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g,
      (full: string, raw: string) => {
        if (!isSafeImageUrl(raw)) return full;
        if (images.length < limit) images.push(attachment(raw, images.length + 1));
        return "";
      },
    );
    kept.push(replaced);
  }

  return {
    text: kept.join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(),
    images,
  };
}
