// Minimal GDSII stream writer: HEADER, BGNLIB, LIBNAME, UNITS (1 nm database
// unit, µm user unit), and per cell BGNSTR/STRNAME, BOUNDARY, SREF, AREF.
// No rotation, mirroring or magnification is ever written.
import type { Library, Pt } from '../types.ts';
import { GDS_LAYERS } from '../types.ts';
import { DBU_METERS, DBU_UM, toDbu } from '../units.ts';
import { encodeReal8 } from './real8.ts';
import { MAX_RECORD, MAX_XY_POINTS, REC } from './records.ts';

class ByteWriter {
  private buf = new Uint8Array(1 << 16);
  private view = new DataView(this.buf.buffer);
  length = 0;

  private ensure(n: number) {
    if (this.length + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.length + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.length));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }

  header(type: number, dataBytes: number) {
    const len = 4 + dataBytes;
    if (len > MAX_RECORD) throw new Error(`GDS record too long (${len} bytes)`);
    this.ensure(len);
    this.view.setUint16(this.length, len);
    this.view.setUint16(this.length + 2, type);
    this.length += 4;
  }

  int16(v: number) {
    if (!Number.isInteger(v) || v < -32768 || v > 32767) throw new Error(`GDS int16 out of range: ${v}`);
    this.view.setInt16(this.length, v);
    this.length += 2;
  }

  int32(v: number) {
    if (!Number.isInteger(v) || v < -2147483648 || v > 2147483647) throw new Error(`GDS int32 out of range: ${v}`);
    this.view.setInt32(this.length, v);
    this.length += 4;
  }

  bytes(b: Uint8Array) {
    this.buf.set(b, this.length);
    this.length += b.length;
  }

  result(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}

export interface GdsWriteOptions {
  /** Timestamp written into BGNLIB/BGNSTR (fixed in tests for reproducible bytes). */
  date?: Date;
}

export function writeGds(lib: Library, opt: GdsWriteOptions = {}): Uint8Array {
  const w = new ByteWriter();
  const d = opt.date ?? new Date();
  const stamp = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()];

  const noData = (type: number) => w.header(type, 0);
  const int16s = (type: number, vals: number[]) => {
    w.header(type, vals.length * 2);
    vals.forEach((v) => w.int16(v));
  };
  const str = (type: number, s: string) => {
    if (!/^[\x20-\x7e]*$/.test(s)) throw new Error(`GDS string must be printable ASCII: ${s}`);
    const bytes = new TextEncoder().encode(s);
    const padded = new Uint8Array(bytes.length + (bytes.length % 2));
    padded.set(bytes);
    w.header(type, padded.length);
    w.bytes(padded);
  };
  const xy = (pts: number[]) => {
    w.header(REC.XY, pts.length * 4);
    pts.forEach((v) => w.int32(v));
  };

  int16s(REC.HEADER, [600]);
  int16s(REC.BGNLIB, [...stamp, ...stamp]);
  str(REC.LIBNAME, lib.name);
  w.header(REC.UNITS, 16);
  w.bytes(encodeReal8(DBU_UM)); // database unit in user units (µm)
  w.bytes(encodeReal8(DBU_METERS)); // database unit in metres

  const names = new Set(lib.cells.map((c) => c.name));
  if (!names.has(lib.top)) throw new Error(`top cell ${lib.top} is missing`);

  for (const cell of lib.cells) {
    int16s(REC.BGNSTR, [...stamp, ...stamp]);
    str(REC.STRNAME, cell.name);

    for (const b of cell.boundaries) {
      const pts = roundRing(b.pts);
      if (pts.length < 3) continue; // collapsed to nothing at 1 nm
      if (pts.length + 1 > MAX_XY_POINTS) {
        throw new Error(`polygon with ${pts.length} vertices in ${cell.name} exceeds the GDS record limit`);
      }
      const L = GDS_LAYERS[b.layer];
      noData(REC.BOUNDARY);
      int16s(REC.LAYER, [L.layer]);
      int16s(REC.DATATYPE, [L.datatype]);
      xy([...pts.flat(), pts[0][0], pts[0][1]]);
      noData(REC.ENDEL);
    }

    for (const r of cell.refs) {
      if (!names.has(r.cell)) throw new Error(`${cell.name} references missing cell ${r.cell}`);
      noData(REC.SREF);
      str(REC.SNAME, r.cell);
      xy([toDbu(r.at[0]), toDbu(r.at[1])]);
      noData(REC.ENDEL);
    }

    for (const a of cell.arrays) {
      if (!names.has(a.cell)) throw new Error(`${cell.name} references missing cell ${a.cell}`);
      // Origin and steps are rounded separately (like KLayout's CellInstArray),
      // so instance k sits exactly at origin + k * step on the 1 nm grid.
      const ox = toDbu(a.origin[0]);
      const oy = toDbu(a.origin[1]);
      const cx = toDbu(a.colStep[0]);
      const cy = toDbu(a.colStep[1]);
      const rx = toDbu(a.rowStep[0]);
      const ry = toDbu(a.rowStep[1]);
      noData(REC.AREF);
      str(REC.SNAME, a.cell);
      int16s(REC.COLROW, [a.cols, a.rows]);
      xy([ox, oy, ox + a.cols * cx, oy + a.cols * cy, ox + a.rows * rx, oy + a.rows * ry]);
      noData(REC.ENDEL);
    }

    noData(REC.ENDSTR);
  }
  noData(REC.ENDLIB);
  return w.result();
}

/** Round to database units and drop repeated points (incl. a repeated first point). */
function roundRing(pts: readonly Pt[]): [number, number][] {
  const out: [number, number][] = [];
  for (const [x, y] of pts) {
    const p: [number, number] = [toDbu(x), toDbu(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  return out;
}
