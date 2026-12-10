import {
  ALLOWED_IMAGE_MIME_TYPES,
  IMAGE_UPLOAD_MAX_BYTES,
} from "@/lib/storage/image-requirements";

const ALLOWED_MIME = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);
const MAX_BYTES = IMAGE_UPLOAD_MAX_BYTES;

const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export type ParsedImageUpload =
  | { ok: true; buffer: Buffer; contentType: string; extension: string }
  | { ok: false; message: string };

export async function parseImageUpload(
  file: File | null,
  options?: { maxBytes?: number; fieldLabel?: string }
): Promise<ParsedImageUpload> {
  const label = options?.fieldLabel ?? "Image";
  const maxBytes = options?.maxBytes ?? MAX_BYTES;

  if (!file || !(file instanceof File) || file.size === 0) {
    return { ok: false, message: `${label} file is required` };
  }

  if (!ALLOWED_MIME.has(file.type)) {
    return {
      ok: false,
      message: `${label} must be a PNG, JPEG, or WebP image`,
    };
  }

  if (file.size > maxBytes) {
    return {
      ok: false,
      message: `${label} must be ${Math.round(maxBytes / (1024 * 1024))}MB or smaller`,
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  return {
    ok: true,
    buffer,
    contentType: file.type,
    extension: EXT_BY_MIME[file.type] ?? "png",
  };
}
