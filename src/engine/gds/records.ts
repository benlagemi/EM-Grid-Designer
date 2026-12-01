// GDSII record types (high byte) and data types (low byte) we use.
export const REC = {
  HEADER: 0x0002,
  BGNLIB: 0x0102,
  LIBNAME: 0x0206,
  UNITS: 0x0305,
  ENDLIB: 0x0400,
  BGNSTR: 0x0502,
  STRNAME: 0x0606,
  ENDSTR: 0x0700,
  BOUNDARY: 0x0800,
  SREF: 0x0a00,
  AREF: 0x0b00,
  LAYER: 0x0d02,
  DATATYPE: 0x0e02,
  XY: 0x1003,
  ENDEL: 0x1100,
  SNAME: 0x1206,
  COLROW: 0x1302,
} as const;

/** Longest record (bytes, incl. the 4-byte header). */
export const MAX_RECORD = 0xffff & ~1;
/** BOUNDARY XY holds at most this many points including the closing one. */
export const MAX_XY_POINTS = Math.floor((MAX_RECORD - 4) / 8);
