import { describe, expect, it } from "vitest";
import {
  IMAGE_UPLOAD_MAX_BYTES,
  validateClientImageFile,
} from "./image-requirements";
import { parseImageUpload } from "./image-upload";

function makeFile(name: string, type: string, size: number): File {
  const bytes = new Uint8Array(size);
  return new File([bytes], name, { type });
}

describe("image upload requirements & validation", () => {
  it("accepts PNG, JPEG, and WebP files within the 5MB limit", async () => {
    for (const [ext, mime] of [
      ["png", "image/png"],
      ["jpg", "image/jpeg"],
      ["webp", "image/webp"],
    ] as const) {
      const file = makeFile(`photo.${ext}`, mime, 1024);
      expect(validateClientImageFile(file, "Logo")).toBeNull();
      const parsed = await parseImageUpload(file, { fieldLabel: "Logo" });
      expect(parsed.ok).toBe(true);
    }
  });

  it("rejects unsupported file types such as SVG or GIF", async () => {
    const svg = makeFile("logo.svg", "image/svg+xml", 512);
    expect(validateClientImageFile(svg, "Logo")).toBe(
      "Logo must be a PNG, JPEG, or WebP image."
    );
    const parsed = await parseImageUpload(svg, { fieldLabel: "Logo" });
    expect(parsed).toEqual({
      ok: false,
      message: "Logo must be a PNG, JPEG, or WebP image",
    });
  });

  it("rejects empty files and files exceeding 5MB", async () => {
    const empty = makeFile("empty.png", "image/png", 0);
    expect(validateClientImageFile(empty, "Headshot photo")).toBe(
      "Headshot photo file cannot be empty."
    );

    const oversized = makeFile(
      "large.jpg",
      "image/jpeg",
      IMAGE_UPLOAD_MAX_BYTES + 1
    );
    expect(validateClientImageFile(oversized, "Headshot photo")).toBe(
      "Headshot photo must be 5 MB or smaller."
    );
    const parsed = await parseImageUpload(oversized, {
      fieldLabel: "Headshot photo",
    });
    expect(parsed).toEqual({
      ok: false,
      message: "Headshot photo must be 5MB or smaller",
    });
  });
});
