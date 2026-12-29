import { crc32, inflateSync } from "node:zlib";

const signature = Buffer.from("89504e470d0a1a0a", "hex");

// Accept the canvas exporter’s 8-bit RGB/RGBA, non-interlaced PNG subset.
// Retain only structural chunks and pixels, never embedded text or profiles.
export function cleanPng(input) {
  if (!input.subarray(0, 8).equals(signature)) return null;
  let stride = 0;
  let endedData = false;
  const parts = [signature], data = [];
  for (let pos = 8, count = 0; pos + 12 <= input.length && ++count <= 2048;) {
    const size = input.readUInt32BE(pos);
    const end = pos + 8 + size;
    if (end + 4 > input.length ||
        crc32(input.subarray(pos + 4, end)) !== input.readUInt32BE(end)) return null;
    const type = input.toString("latin1", pos + 4, pos + 8);
    const body = input.subarray(pos + 8, end);
    const chunk = input.subarray(pos, end + 4);
    pos = end + 4;
    if (count === 1) {
      if (type !== "IHDR" || size !== 13 || body.readUInt32BE() !== 1080 ||
          body.readUInt32BE(4) !== 1920 || body[8] !== 8 || ![2, 6].includes(body[9]) ||
          body[10] || body[11] || body[12]) return null;
      stride = 1 + 1080 * (body[9] === 6 ? 4 : 3);
    } else if (type === "IDAT" && !endedData) {
      data.push(body);
    } else if (type === "IEND") {
      if (size || !data.length || pos !== input.length) return null;
      const compressed = Buffer.concat(data);
      try {
        const { buffer, engine } = inflateSync(compressed, { info: true, maxOutputLength: stride * 1920 });
        if (engine.bytesWritten !== compressed.length || buffer.length !== stride * 1920) return null;
        for (let i = 0; i < buffer.length; i += stride) if (buffer[i] > 4) return null;
      } catch {
        return null;
      }
      return Buffer.concat([...parts, chunk]);
    } else {
      if (!/^[a-z][a-zA-Z][A-Z][a-zA-Z]$/.test(type) ||
          ["acTL", "fcTL", "fdAT", "tRNS"].includes(type)) return null;
      if (data.length) endedData = true;
      continue;
    }
    parts.push(chunk);
  }
  return null;
}
