import {writeClient} from "../../sanity/write-client.ts";
import type {PendingImage} from "./blocks.ts";
import {SyncError} from "./errors.ts";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
]);

export async function uploadImage(
  client: ReturnType<typeof writeClient>,
  image: PendingImage,
  kind: "hero" | "body",
) {
  let url: URL;
  try {
    url = new URL(image.url);
  } catch {
    throw new SyncError(`The ${kind} image URL is invalid.`, "asset");
  }
  if (url.protocol !== "https:") {
    throw new SyncError(`The ${kind} image must use https.`, "asset");
  }

  const response = await fetch(url, {signal: AbortSignal.timeout(20_000)});
  if (!response.ok) {
    throw new SyncError(`The ${kind} image could not be downloaded.`, "asset");
  }
  if (response.url && !response.url.startsWith("https:")) {
    throw new SyncError(`The ${kind} image must use https.`, "asset");
  }

  const contentType = (response.headers.get("content-type") ?? "").split(";")[0]?.trim();
  if (!contentType || !IMAGE_TYPES.has(contentType)) {
    throw new SyncError(`The ${kind} image type is not supported.`, "asset");
  }

  const length = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_IMAGE_BYTES) {
    throw new SyncError(`The ${kind} image is too large.`, "asset");
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new SyncError(`The ${kind} image is too large.`, "asset");
  }

  const asset = await client.assets.upload("image", bytes, {
    filename: image.filename,
    contentType,
  });
  return asset._id;
}
