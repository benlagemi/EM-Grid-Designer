// Database unit: 1 nm, i.e. 0.001 µm (DBU = 0.001 in the Ruby scripts).
export const DBU_UM = 0.001;
export const DBU_METERS = 1e-9;

/**
 * µm -> integer database units, rounding half away from zero. This matches
 * Ruby's Float#round and KLayout's DPolygon#to_itype, so our coordinates land on
 * the same nanometre as the reference scripts'.
 */
export function toDbu(um: number): number {
  const v = um / DBU_UM;
  return v >= 0 ? Math.floor(v + 0.5) : -Math.floor(-v + 0.5);
}

/** Snap a µm value to the 1 nm grid (still in µm). */
export function snapUm(um: number): number {
  return toDbu(um) * DBU_UM;
}
