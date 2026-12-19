/**
 * Avatar choice made when a teammate is onboarded: a generated face, an uploaded image,
 * or initials. Client-safe, so the onboard form and the server share one validator.
 */

export type AvatarChoice =
  | { mode: "generate"; seed: string }
  | { mode: "upload"; image: string }
  | { mode: "initials" };

/** Upper bound for the stored data URL. Uploads are resized to 256 px, so real files stay far below it. */
export const AVATAR_IMAGE_MAX_CHARS = 400_000;

/** Largest source file accepted before resizing. */
export const AVATAR_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;

const SEED_PATTERN = /^[a-z0-9]{4,24}$/;
const IMAGE_PATTERN = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export const DEFAULT_AVATAR_SEEDS = [
  "aurora",
  "bramble",
  "cedar",
  "dune",
  "ember",
  "fable",
  "glimmer",
  "harbor",
];

export function randomAvatarSeeds(count = DEFAULT_AVATAR_SEEDS.length): string[] {
  return Array.from({ length: count }, () =>
    Math.random().toString(36).slice(2, 10).padEnd(8, "x"),
  );
}

/** Returns a safe choice from untrusted input, or null when the value is missing or malformed. */
export function sanitizeAvatarChoice(raw: unknown): AvatarChoice | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (value.mode === "initials") return { mode: "initials" };
  if (value.mode === "generate" && typeof value.seed === "string" && SEED_PATTERN.test(value.seed)) {
    return { mode: "generate", seed: value.seed };
  }
  if (
    value.mode === "upload" &&
    typeof value.image === "string" &&
    value.image.length <= AVATAR_IMAGE_MAX_CHARS &&
    IMAGE_PATTERN.test(value.image)
  ) {
    return { mode: "upload", image: value.image };
  }
  return null;
}

/** Two-letter initials from a display name, e.g. "Moiz Khan" → "MK". */
export function avatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/**
 * Reads an image file, crops it to a centred square and returns a small data URL.
 * Browser only: call from event handlers.
 */
export async function avatarFileToDataUrl(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG, JPG or WebP image.");
  }
  if (file.size > AVATAR_UPLOAD_MAX_BYTES) {
    throw new Error("Image is larger than 2 MB. Choose a smaller file.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("This image could not be read."));
      img.src = objectUrl;
    });

    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const sx = (image.naturalWidth - side) / 2;
    const sy = (image.naturalHeight - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This image could not be processed.");
    ctx.drawImage(image, sx, sy, side, side, 0, 0, 256, 256);

    let dataUrl = canvas.toDataURL("image/webp", 0.9);
    if (dataUrl.length > AVATAR_IMAGE_MAX_CHARS) dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    if (dataUrl.length > AVATAR_IMAGE_MAX_CHARS) throw new Error("This image is too detailed. Try another.");
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
