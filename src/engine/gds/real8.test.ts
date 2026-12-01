import { describe, expect, it } from 'vitest';
import { decodeReal8, encodeReal8 } from './real8.ts';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();

describe('GDS 8-byte real', () => {
  it('encodes known bit patterns', () => {
    expect(hex(encodeReal8(0))).toBe('0000000000000000');
    expect(hex(encodeReal8(1))).toBe('4110000000000000');
    expect(hex(encodeReal8(0.5))).toBe('4080000000000000');
    expect(hex(encodeReal8(-1))).toBe('C110000000000000');
    expect(hex(encodeReal8(16))).toBe('4210000000000000');
    expect(hex(encodeReal8(0.0625))).toBe('4010000000000000');
    // UNITS record values. The exact base-16 form of the double 0.001
    // (writers that truncate instead print ...A7EF).
    expect(hex(encodeReal8(0.001))).toBe('3E4189374BC6A7F0');
  });

  it('round-trips exactly', () => {
    for (const v of [1e-9, 1e-3, 1e-6, 3.14159, -2.5e7, 123456.789, 2 ** -200, 1 / 3]) {
      expect(decodeReal8(encodeReal8(v))).toBe(v);
    }
  });

  it('normalises the mantissa to [1/16, 1)', () => {
    for (const v of [1e-9, 0.001, 7, 1e12]) {
      const b = encodeReal8(v);
      expect(b[1] >> 4).toBeGreaterThan(0); // top nibble non-zero
    }
  });
});
