// Garmin's FIT decoder creates a TextDecoder; React Native's JavaScript engine may not provide one.
// This minimal UTF-8 decoder is installed only when the global is missing.

class Utf8Decoder {
  readonly encoding = 'utf-8';
  decode(input?: ArrayBuffer | ArrayBufferView): string {
    if (!input) return '';
    const bytes =
      input instanceof Uint8Array
        ? input
        : ArrayBuffer.isView(input)
          ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
          : new Uint8Array(input);
    let out = '';
    for (let i = 0; i < bytes.length; ) {
      const b = bytes[i++];
      let code: number;
      if (b < 0x80) code = b;
      else if (b >= 0xc0 && b < 0xe0) code = ((b & 0x1f) << 6) | (bytes[i++] & 0x3f);
      else if (b >= 0xe0 && b < 0xf0) code = ((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      else if (b >= 0xf0) {
        code = ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      } else code = 0xfffd;
      out += String.fromCodePoint(code);
    }
    return out;
  }
}

const g = globalThis as unknown as { TextDecoder?: unknown };
if (typeof g.TextDecoder === 'undefined') g.TextDecoder = Utf8Decoder;

export {};
