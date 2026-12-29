// Lossless RGB PNG for the opaque 1080 × 1920 export canvas. A horizontal
// predictor makes adjacent sky and wall pixels cheap to compress.
const table = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

function chunk(type, bytes = []) {
  const part = new Uint8Array(bytes.length + 12);
  const view = new DataView(part.buffer);
  view.setUint32(0, bytes.length);
  for (let i = 0; i < 4; i++) part[i + 4] = type.charCodeAt(i);
  part.set(bytes, 8);
  let crc = -1;
  for (let i = 4; i < part.length - 4; i++) crc = table[(crc ^ part[i]) & 255] ^ (crc >>> 8);
  view.setUint32(part.length - 4, ~crc);
  return part;
}

export async function encodeRGB(pixels, width, height) {
  const rows = new Uint8Array((width * 3 + 1) * height);
  let off = 0, pos = 0;
  for (let y = 0; y < height; y++) {
    rows[off++] = 1; // PNG Sub filter
    let r = 0, g = 0, b = 0;
    for (let x = 0; x < width; x++, pos += 4) {
      rows[off++] = pixels[pos] - r;
      rows[off++] = pixels[pos + 1] - g;
      rows[off++] = pixels[pos + 2] - b;
      r = pixels[pos];
      g = pixels[pos + 1];
      b = pixels[pos + 2];
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2], 8);
  const stream = new Blob([rows]).stream().pipeThrough(new CompressionStream("deflate"));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  return new Blob([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", header),
    chunk("IDAT", compressed), chunk("IEND"),
  ], { type: "image/png" });
}

export async function encodeCard(canvas, compress) {
  if (compress && typeof CompressionStream === "function") {
    try {
      const { width, height } = canvas;
      const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
      return await encodeRGB(data, width, height);
    } catch {
      // Older WebViews can expose streams without supporting deflate.
    }
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG")), "image/png"));
}
