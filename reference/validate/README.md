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
   C:/Klayout/klayout_app.exe -b -r reference/validate/compare_grid.rb -rd ours=x2_ours.gds -rd ref=C:/Users/benla/EM_Grid_Wafer_Mask2.gds -rd ref_cell=GRID_X2 -rd r_split=1295
   ```

`r_split = 1295` is just outside the mesh radius (1289.5). Inside it the two
must match. Outside it, expect differences in the rim: the TECHNION text is
drawn in a different font (it is compared by block, see "Institution name in
the rim" below), and the Ruby X2 grid has design-ID dots, which our
single-design spec doesn't (see "Sectors and design ID dots").

## Mask 1, designs D2 and D3 (elongated film holes, both layers)

D2: hexagonal mesh (60 µm centre spacing, 9 µm bar) with 2 × 6 µm slots at
5 × 9 µm, offset columns and 35 µm hole-free window centres. D3: 200 mesh
(125 / 35 µm) with 2 × 8 µm slots at 5 × 11 µm, offset columns.
```
node scripts/export-gds.ts reference/validate/specs/mask1-D2.json d2_ours.gds --grid-only
node scripts/export-gds.ts reference/validate/specs/mask1-D3.json d3_ours.gds --grid-only
C:/Klayout/klayout_app.exe -b -r reference/validate/compare_grid.rb -rd ours=d2_ours.gds -rd ref=C:/Users/benla/EM_Grid_Wafer_Mask1.gds -rd ref_cell=GRID_D2 -rd r_split=1250
C:/Klayout/klayout_app.exe -b -r reference/validate/compare_grid.rb -rd ours=d3_ours.gds -rd ref=C:/Users/benla/EM_Grid_Wafer_Mask1.gds -rd ref_cell=GRID_D3 -rd r_split=1250
```

## Expected small differences

- Our mesh lattice steps are snapped to 1 nm, so positions can be a few nm
  away from the Ruby positions near the edge. `tol=0.01` (the default) removes XOR
  slivers narrower than 20 nm.
- Circles: the engine puts n vertices at angles 2πk/n on the radius, like
  KLayout's `DPolygon.ellipse`. Confirmed: the holes and the rim edge XOR to
  zero at 2 nm.

## Results (2026-12-01, KLayout 0.30.5, fresh Ruby output)

| Comparison | Inside mesh radius | Outside (rim) |
|---|---|---|
| Mask 2 X2, layer 1 (holes) | identical, even at 2 nm tolerance | 14 pieces = logo (8 letters) + 6 ID dots |
| Mask 2 X2, layer 2 (mesh) | identical after the 20 nm filter (4–10 nm slivers from the 1 nm-snapped hex lattice) | the same 14 pieces |
| Mask 1 D3, layer 2 (mesh) | identical, even at 2 nm (rim edge too) | 8 pieces = logo |
| Mask 1 D2 and D3, both layers, elongated film holes (2026-12-16) | identical after the 20 nm filter; slot counts equal the Ruby log (D2 126 812 with the hole-free centres, D3 132 145), windows 1495 and 285 | only the rim text block, plus the 6 design-ID dots of the Ruby D2 (our single-design spec has none) |
| Wafer sites, mask 1 and 2 | 596 = 596, every id and position identical to the Ruby `_grids.csv` | |

To regenerate the Ruby references without overwriting the files in
`C:/Users/benla/`, copy a script, change `OUTPUT_GDS` and set
`SHOW_IN_VIEWER = false`, then run it with `klayout_app.exe -b -r`.

## Alignment marks (4" wafer)

```
node scripts/export-gds.ts reference/validate/specs/mask2-X2.json x2_wafer.gds
C:/Klayout/klayout_app.exe -b -r reference/validate/compare_marks.rb -rd ours=x2_wafer.gds -rd ref=C:/Users/benla/EM_Grid_Wafer_Mask2.gds
```

The script finds our six `ALIGN_*` windows and builds the region to compare
on its own: the window squares minus a keep-out around every grid of our wafer
(256-gon, radius 1525 µm, grown by 100 µm, as in the Ruby script). Both wafers
are clipped to that region, and layers 1 and 2 are XORed.

Result (2026-12-07), against both mask 1 and mask 2: **match**. All 87 + 95
raw XOR pieces vanish at a 1 nm filter. They are 1 nm rounding steps along the
curved cut-outs around the grids. Mark positions match the Ruby log
(±43925, 0), (±32566, 32566), (±32021, −32021).

## Parallel bar grids

There is no Ruby bar-grid script, so `compare_bars.rb` builds the reference in
KLayout with booleans (disc minus slots, using the same slot rule, written
independently) and XORs it against our merged layer 2:

```
node scripts/export-gds.ts reference/validate/specs/bars-50-80.json bars_ours.gds --grid-only
C:/Klayout/klayout_app.exe -b -r reference/validate/compare_bars.rb -rd ours=bars_ours.gds -rd bar=50 -rd slot=80
```

Result (2026-12-07): bar 50 / slot 80 (19 slots) and bar 20 / slot 43 (41 slots):
XOR **0.0000 µm², 0 pieces** with no filter. Our layer 2 merges to a single polygon.

## Wafer level: field, bridges, spokes, frame, marks

```
node scripts/export-gds.ts reference/validate/specs/mask2-X2.json x2_wafer.gds
C:/Klayout/klayout_app.exe -b -r reference/validate/compare_wafer.rb -rd ours=x2_wafer.gds -rd ref=C:/Users/benla/EM_Grid_Wafer_Mask2.gds -rd exclude=-48500,-47500,-17000,-42000
```

The region compared is everything inside our frame except the grids themselves.
The `exclude` box is the Ruby plate-label block in the bottom-left corner;
plate labels belong to the planned Photomask route.

Result (2026-12-07), against mask 1 and mask 2 (same wafer layout):

- Counts are identical to the Ruby log: **1129 bridges, 186 spokes
  (1625–2730 µm), 0 skipped**.
- **Layer 2 (frame, windows): match.** All XOR pieces are narrower than 20 nm.
- **Layer 1 (field with bridges and spokes): match except 26 slivers**
  (2.15 µm² in total) next to the alignment windows. All are narrower than
  2 µm. They are the red slivers that the Ruby script removes with its
  anti-sliver step (`sized(-1).sized(1)`), which we do not reproduce yet. The
  design checks will flag slivers below the minimum feature size.

## Sectors and design ID dots

`specs/mask2-sectors.json` is the mask-2 layout as three designs: A = X4,
B = X2, C = X3. Our rule gives design B 2 dots and design C 3 dots, the same
as the Ruby X2 and X3 grids, so their rims can be compared directly:

```
node scripts/export-gds.ts reference/validate/specs/mask2-sectors.json sec_b.gds --grid-only --design=1
C:/Klayout/klayout_app.exe -b -r reference/validate/compare_grid.rb -rd ours=sec_b.gds -rd ours_cell=GRID_B -rd ref=C:/Users/benla/EM_Grid_Wafer_Mask2.gds -rd ref_cell=GRID_X2 -rd layers=2
```

Result (2026-12-07): over the whole disc, B vs X2 and C vs X3 differ only by
the 8 logo letters (12550 µm², the logo we don't draw). The 2- and 3-dot rims
are identical. The sector split on 4" is 201 / 195 / 200 grids, as in the
Ruby masks, and the assignment matches the Ruby grid CSV.

## Frame ring and layer labels

`compare_wafer.rb` now compares the region inside our frame **plus the ring**,
and finds the label zone itself from our `LABEL` cell (no `exclude` needed):

```
node scripts/export-gds.ts reference/validate/specs/mask2-X2.json x2_wafer.gds
C:/Klayout/klayout_app.exe -b -r reference/validate/compare_wafer.rb -rd ours=x2_wafer.gds -rd ref=C:/Users/benla/EM_Grid_Wafer_Mask2.gds
```

The spec uses the Ruby label texts. Result (2026-12-08):

- **Ring:** identical (part of the layer-1 XOR, no differences).
- **Labels:** these are compared by block, because the fonts differ (Hershey
  Simplex here, KLayout's own font in the Ruby scripts). The left edge
  (−47220 µm), the capital-line bottoms (−44694 / −46194 µm), the 1000 µm
  capital height (stroke included) and the 1500 µm line spacing are identical.
  Hershey is about 12 % narrower (26.2 mm vs 29.6 mm for line 1), and its
  descenders hang about 290 µm below the capital line. Clearance to the field
  is ≥ 3150 µm here and ≥ 1900 µm in the Ruby mask.
- The rest of the wafer is unchanged: layer 2 matches, and layer 1 shows only
  the 26 known sub-2 µm slivers.

## Institution name in the rim (replaces the orientation notches)

`compare_grid.rb` also reports the text at the top of the rim, as a block (the
fonts differ): the part of the top of the rim that is not gold, its box, and
its clearance to both rim edges. Pass `-rd rim=<width>` for a rim other than
215 µm.

Result (2026-12-08), our "TECHNION" vs the Ruby logo:

| Grid | Ours | Ruby |
|---|---|---|
| X2 (mask 2) | y 1362–1432 µm, 430 × 70 µm, 8 letters | y 1362–1432 µm, 470 × 70 µm, 8 letters |
| D3 (mask 1, rim 260) | y 1339.5–1409.5 µm, 430 × 70 µm | y 1339.5–1409.5 µm, 470 × 70 µm |

The vertical position, the 70 µm letter height and the centring are identical;
Hershey is about 9 % narrower. Inside the mesh radius the grids still match
exactly.

## Anti-sliver step

The engine now applies the Ruby scripts' anti-sliver step to the layer-1 field
(`sized(-1).sized(1)`, profile `waferField.antiSliver` = 1 µm). That step cuts
the tip off every acute corner, using KLayout's corner rule, and removes bands
narrower than 2 µm.

Result (2026-12-09), `compare_wafer.rb` against mask 1 and mask 2: **match on
both layers**. The 26 corner slivers are gone, and every remaining XOR piece is
narrower than 20 nm. On the 4" wafer, 54 corners are trimmed (2.16 µm² in all)
and no thin bands occur.

## Radial grids

There is no Ruby radial-grid script either, so `compare_radial.rb` rebuilds the
reference in KLayout from the definition (disc minus the window sectors, arcs
with 2 nm sag, the doubling rule written again in Ruby) and XORs it against our
merged layer 2. The specs have no institution name, so only the mesh is compared.

```
node scripts/export-gds.ts reference/validate/specs/radial-40-150-100.json radial_ours.gds --grid-only
C:/Klayout/klayout_app.exe -b -r reference/validate/compare_radial.rb -rd ours=radial_ours.gds -rd bar=40 -rd spacing=150 -rd hub=100
```

Result (2026-12-09), KLayout 0.30.5:

| Spec (bar / ring spacing / hub, µm) | Rings | Spokes per band | Windows | XOR after 20 nm filter |
|---|---|---|---|---|
| 40 / 150 / 100 (default) | 250 … 1150 (7) | 8 8 16 16 16 32 32 32 | 160 | 0 pieces |
| 20 / 90 / 60 | 150 … 1230 (13) | 8 8 16 16 16 32 ×5 64 ×4 | 480 | 0 pieces |
| 60 / 300 / 200 | 500, 800, 1100 | 8 8 16 16 | 48 | 0 pieces |

Our layer 2 merges to one polygon in every case. The raw XOR (166–506 µm², all
thinner than 10 nm) is intended: curved gold edges are polygons that never fall
short of the nominal circle (chords within 10 nm), so the gold is up to 10 nm
wider than the reference along every curved edge.

### Bare radial mesh

With "Bare mesh (no foil)" at offset 0, the layer-1 openings should equal the
mesh disc minus the gold. Checked in KLayout (2026-12-09) on the default radial
grid: 160 openings, 3 238 146 µm² vs 3 237 903 µm² for disc − gold. The XOR
is empty after an 11 nm filter. At the 20 nm filter, 8 pieces remain (0.04 µm²),
because two 10 nm chord sags add up there: a ring vertex sits just outside
r = 420 µm, and the opening's chord dips just inside it. So an opening and the
gold overlap by at most about 20 nm, which is intended (the gold is never
short of its nominal width).

## KLayout layer properties (.lyp)

`check_lyp.rb` loads a GDSII and a `.lyp` in a KLayout layout view, prints
what KLayout reads back for each layer and saves a PNG:
```
node scripts/export-gds.ts reference/validate/specs/mask2-X2.json x2_wafer.gds
C:/Klayout/klayout_app.exe -b -r reference/validate/check_lyp.rb -rd gds=x2_wafer.gds -rd lyp=untitled-grid.lyp -rd png=lyp.png -rd box=-1720,-200,-1220,300
```

Result (2026-12-23, KLayout 0.30.5), coral + blue and the default red + teal:
`load_layer_props` succeeds; layer 1/0@1 "1/0 film holes" fill and frame
#b8462e (#aa0000), stipple 2 (dotted); layer 2/0@1 "2/0 mesh" #2f6aab
(#2f8a85), stipple 8 (right-hatched). The image shows the dotted holes and the
hatched mesh in the chosen colours.

## Grid spacing (bridges, spokes)

Bridges and spokes now start `strutDepth` (149.5 µm) inside each gold disc, so
bridges span the actual gap at any spacing. At 3440 µm the exported wafers
(mask2-X2, mask2-sectors) are byte-identical to the previous version apart
from the GDS timestamps, and `compare_wafer.rb` still matches mask 1 and
mask 2 (no XOR piece wider than 20 nm; 2026-12-23).
