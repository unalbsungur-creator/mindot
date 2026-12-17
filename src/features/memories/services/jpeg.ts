import { encode } from "jpeg-js";
import { decodePng } from "@/lib/assets/png";

/** High enough that card text and the artwork's gradients show no visible artefacts. */
export const MEMORY_IMAGE_JPEG_QUALITY = 90;

/**
 * Satori/resvg only writes PNG, and a Worker has no native image library, so
 * the memory image is re-encoded in JavaScript. The page is opaque (it has a
 * background colour), so dropping the alpha channel loses nothing.
 */
export function pngToJpeg(png: ArrayBuffer): Uint8Array<ArrayBuffer> {
  const { header, rgba } = decodePng(Buffer.from(png));
  const jpeg = encode({ width: header.width, height: header.height, data: rgba }, MEMORY_IMAGE_JPEG_QUALITY);
  return new Uint8Array(jpeg.data);
}
