// Small GDSII reader for tests and sanity checks: reads back exactly the records
// our writer produces. Not a general-purpose parser.
import { decodeReal8 } from './real8.ts';
import { REC } from './records.ts';

export interface GdsBoundary {
  layer: number;
  datatype: number;
  /** Flat x, y list in database units, closing point included. */
  xy: number[];
}

export interface GdsSref {
  sname: string;
  xy: number[];
}

export interface GdsAref {
  sname: string;
  cols: number;
  rows: number;
  xy: number[];
}

export interface GdsStructure {
  name: string;
  boundaries: GdsBoundary[];
  srefs: GdsSref[];
  arefs: GdsAref[];
}

export interface GdsFile {
  version: number;
  libName: string;
  userUnit: number;
  dbuMeters: number;
  structures: GdsStructure[];
  /** Record types in file order (for structure tests). */
  recordTypes: number[];
}

export function readGds(bytes: Uint8Array): GdsFile {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const file: GdsFile = { version: 0, libName: '', userUnit: 0, dbuMeters: 0, structures: [], recordTypes: [] };
  let pos = 0;
  let struct: GdsStructure | null = null;
  let element: { kind: number; layer?: number; datatype?: number; sname?: string; colrow?: number[]; xy?: number[] } | null = null;

  const str = (start: number, len: number) => {
    let s = '';
    for (let i = 0; i < len && bytes[start + i] !== 0; i++) s += String.fromCharCode(bytes[start + i]);
    return s;
  };
  const int16s = (start: number, len: number) => {
    const out: number[] = [];
    for (let i = 0; i < len; i += 2) out.push(view.getInt16(start + i));
    return out;
  };
  const int32s = (start: number, len: number) => {
    const out: number[] = [];
    for (let i = 0; i < len; i += 4) out.push(view.getInt32(start + i));
    return out;
  };

  while (pos < bytes.length) {
    const len = view.getUint16(pos);
    const type = view.getUint16(pos + 2);
    if (len < 4) throw new Error(`bad record length ${len} at ${pos}`);
    const data = pos + 4;
    const dlen = len - 4;
    file.recordTypes.push(type);
    switch (type) {
      case REC.HEADER:
        file.version = int16s(data, dlen)[0];
        break;
      case REC.LIBNAME:
        file.libName = str(data, dlen);
        break;
      case REC.UNITS:
        file.userUnit = decodeReal8(bytes, data);
        file.dbuMeters = decodeReal8(bytes, data + 8);
        break;
      case REC.BGNSTR:
        struct = { name: '', boundaries: [], srefs: [], arefs: [] };
        break;
      case REC.STRNAME:
        struct!.name = str(data, dlen);
        break;
      case REC.ENDSTR:
        file.structures.push(struct!);
        struct = null;
        break;
      case REC.BOUNDARY:
      case REC.SREF:
      case REC.AREF:
        element = { kind: type };
        break;
      case REC.LAYER:
        element!.layer = int16s(data, dlen)[0];
        break;
      case REC.DATATYPE:
        element!.datatype = int16s(data, dlen)[0];
        break;
      case REC.SNAME:
        element!.sname = str(data, dlen);
        break;
      case REC.COLROW:
        element!.colrow = int16s(data, dlen);
        break;
      case REC.XY:
        element!.xy = int32s(data, dlen);
        break;
      case REC.ENDEL: {
        const e = element!;
        if (e.kind === REC.BOUNDARY) struct!.boundaries.push({ layer: e.layer!, datatype: e.datatype!, xy: e.xy! });
        else if (e.kind === REC.SREF) struct!.srefs.push({ sname: e.sname!, xy: e.xy! });
        else struct!.arefs.push({ sname: e.sname!, cols: e.colrow![0], rows: e.colrow![1], xy: e.xy! });
        element = null;
        break;
      }
      case REC.ENDLIB:
        return file;
      default:
        break; // BGNLIB and anything else: ignored
    }
    pos += len;
  }
  throw new Error('GDS stream ended without ENDLIB');
}
