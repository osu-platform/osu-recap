import assert from "node:assert/strict";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { cleanPng } from "../../../services/recap-images/png.mjs";
import { encodeRGB } from "./cardPng.js";

test("opaque canvas keeps every RGB sample after export and service validation", async () => {
  const width = 1080, height = 1920;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = (i >> 2) & 255;
    pixels[i + 1] = (i >> 8) & 255;
    pixels[i + 2] = (i >> 14) & 255;
    pixels[i + 3] = 255;
  }
  const blob = await encodeRGB(pixels, width, height);
  assert.equal(blob.type, "image/png");
  const png = cleanPng(Buffer.from(await blob.arrayBuffer()));
  assert.ok(png);
  assert.equal(png.toString("ascii", 37, 41), "IDAT");
  const rows = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
  let pos = 0, index = 0;
  for (let y = 0; y < height; y++) {
    assert.equal(rows[pos++], 1);
    const prev = new Uint8Array(3);
    for (let x = 0; x < width; x++, index += 4) {
      for (let channel = 0; channel < 3; channel++) {
        prev[channel] += rows[pos++];
        if (prev[channel] !== pixels[index + channel]) assert.fail("RGB mismatch");
      }
    }
  }
});
