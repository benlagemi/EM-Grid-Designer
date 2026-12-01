// GDSII 8-byte real: sign bit, 7-bit exponent (power of 16, excess 64), and a
// 56-bit mantissa m with 1/16 <= m < 1, value = m * 16^(exp-64).
//
// A double's 53-bit mantissa always fits in 56 bits after base-16
// normalisation, so the conversion is exact (no rounding).

export function encodeReal8(value: number): Uint8Array {
  const out = new Uint8Array(8);
  if (value === 0) return out;
  if (!Number.isFinite(value)) throw new Error('GDS real8: value must be finite');
  let sign = 0;
  let v = value;
  if (v < 0) {
    sign = 0x80;
    v = -v;
  }
  let exp = 64;
  // Multiplying or dividing by 16 is exact in binary floating point.
  while (v >= 1) {
    v /= 16;
    exp++;
  }
  while (v < 1 / 16) {
    v *= 16;
    exp--;
  }
  if (exp < 0 || exp > 127) throw new Error('GDS real8: value out of range');
  let mant = BigInt(v * 2 ** 56); // exact integer < 2^56
  out[0] = sign | exp;
  for (let i = 7; i >= 1; i--) {
    out[i] = Number(mant & 0xffn);
    mant >>= 8n;
  }
  return out;
}

export function decodeReal8(bytes: Uint8Array, offset = 0): number {
  const b0 = bytes[offset];
  const sign = b0 & 0x80 ? -1 : 1;
  const exp = (b0 & 0x7f) - 64;
  let mant = 0n;
  for (let i = 1; i < 8; i++) mant = (mant << 8n) | BigInt(bytes[offset + i]);
  if (mant === 0n) return 0;
  return sign * (Number(mant) / 2 ** 56) * 16 ** exp;
}
