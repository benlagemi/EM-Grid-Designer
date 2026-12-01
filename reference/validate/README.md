# Validating our GDS against the Ruby scripts

`compare_grid.rb` loads one grid cell from our GDS and one from the Ruby output,
merges each layer (our layer 2 is built from overlapping shapes), XORs them, and
reports any differences larger than the 1 nm rounding noise.

## Mask 2, design X2 (full comparison, both layers)

1. Run `reference/klayout/enlarged windows example` in KLayout as usual
   (writes `EM_Grid_Wafer_Mask2.gds` with cells `GRID_X2`, `GRID_X3`, `GRID_X4`).
2. Export our grid:
   ```
   node scripts/export-gds.ts reference/validate/specs/mask2-X2.json x2_ours.gds --grid-only
   ```
3. Compare:
   ```
   klayout -b -r reference/validate/compare_grid.rb -rd ours=x2_ours.gds -rd ref=C:/Users/benla/EM_Grid_Wafer_Mask2.gds -rd ref_cell=GRID_X2 -rd r_split=1295
   ```

`r_split = 1295` is just outside the mesh radius (1289.5). Inside it the two
must match. Outside it, expect differences: the Ruby grids have the "TECHNION"
logo and the design-ID dots in the rim, and our engine has none yet. Our
orientation notches are switched off in these specs, so they don't show up as
differences.

## Mask 1, design D3 (layer 2 only)

D3 uses 2 × 8 µm slots, which our engine doesn't make yet, so compare only the mesh:
```
node scripts/export-gds.ts reference/validate/specs/mask1-D3.json d3_ours.gds --grid-only
klayout -b -r reference/validate/compare_grid.rb -rd ours=d3_ours.gds -rd ref=C:/Users/benla/EM_Grid_Wafer_Mask1.gds -rd ref_cell=GRID_D3 -rd layers=2 -rd r_split=1250
```

## Expected small differences

- Our mesh lattice steps are snapped to 1 nm, so positions can be a few nm
  away from the Ruby positions near the edge. `tol=0.01` (the default) removes XOR
  slivers narrower than 20 nm.
- We assume KLayout's `DPolygon.ellipse` puts its vertices at angles 2πk/n,
  with no radius correction. If the rim edge or the holes show a uniform thin
  ring in the XOR, that assumption is wrong. Tell Claude and the engine's
  `circle()` will be adjusted.
