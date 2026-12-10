export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export const IMAGE_UPLOAD_ACCEPT = ALLOWED_IMAGE_MIME_TYPES.join(",");
export const IMAGE_UPLOAD_MAX_MB = 5;
export const IMAGE_UPLOAD_MAX_BYTES = IMAGE_UPLOAD_MAX_MB * 1024 * 1024;

const ALLOWED_IMAGE_MIME_SET = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);

export function validateClientImageFile(
  file: File,
  fieldLabel = "Image"
): string | null {
  if (file.size === 0) {
    return `${fieldLabel} file cannot be empty.`;
  }
  if (!ALLOWED_IMAGE_MIME_SET.has(file.type)) {
    return `${fieldLabel} must be a PNG, JPEG, or WebP image.`;
  }
  if (file.size > IMAGE_UPLOAD_MAX_BYTES) {
    return `${fieldLabel} must be ${IMAGE_UPLOAD_MAX_MB} MB or smaller.`;
  }
  return null;
}
