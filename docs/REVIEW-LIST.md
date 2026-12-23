# REVIEW list

Every `// REVIEW` marker in the repo on 2026-12-09 (39 items), grouped by file, with the current value and a note.
When an item is settled, change the value if needed and remove its `// REVIEW` marker.
This file is a snapshot: the markers in the code are the source of truth.

## `src/config/process-profile.json` (Fabrication limits)

- [ ] **Process limits (whole profile)**: min feature 1 µm, min spacing 1 µm, ranges for every parameter; "provisional": true. Placeholders until the real process limits are in (photomask or maskless route). Every check and range in the Designer depends on them.
- [ ] **Institution name in the rim**: 70 µm letters, 10 µm stroke, 20 µm clearance to rim edges and ID dots. Height matches the Ruby logo; the clearance is a first proposal.

## `src/engine/params.ts` (Defaults per type)

- [ ] **Hexagonal mesh default**: centre spacing 59 µm, bar 9 µm (hexagon 50 µm across flats). Taken from the "standard" hexagon of the mask 2 script.
- [ ] **Radial grid default**: bars 40 µm, rings 150 µm apart, hub radius 100 µm. Gives 7 rings and 8 → 16 → 32 spokes on the standard grid.
- [ ] **Round holes default**: R2/1: 2 µm holes, 1 µm spacing, triangular lattice. Triangular matches the Ruby scripts (lattice :rows).
- [ ] **Square holes default**: 2 µm side, 2 µm spacing (4 µm pitch), square lattice. On the triangular lattice the gap between rows would be 1.46 µm.

## `src/engine/geometry/radial.ts` (Radial definition, mirrored in compare_radial.rb)

- [ ] **Ring positions**: centres at hub + k × spacing; none closer than spacing/2 to the mesh edge. Approved as (a) and (c). The last band ends on the rim.
- [ ] **Spoke doubling**: 8 spokes; double when the next band is wider than 2 × spacing at its outer edge. Approved as (b). New spokes start on the ring centre line.
- [ ] **Spoke orientation**: first spoke at 0° (pointing right); spokes at 0°, 45°, 90° …. Not discussed yet: one spoke points up to the institution name. Rotate by half a step if you want a window there instead.

## `src/engine/geometry/bars.ts` (Parallel bar layout)

- [ ] **What sits on the grid centre**: a slot is centred on the grid. The alternative is a bar on the centre line.
- [ ] **Which slots stay open**: inside the mesh radius and at least as long as wide. Shorter edge slots are left solid, like cut windows of a mesh.

## `src/engine/geometry/polygon.ts` (Circle vertices)

- [ ] **Circle vertex angles**: n vertices at 2πk/n, as KLayout DPolygon.ellipse. Already confirmed by the validation XOR (2026-12-01): the marker can be removed.

## `src/engine/build.ts` (Design ID dots)

- [ ] **Dots per design**: design k gets k + 1 dots at each of three angles, only when the wafer has 2–3 designs. Matches the Ruby X2 / X3 rims.

## `src/engine/wafer.ts` (Wafer sectors)

- [ ] **Two designs on one wafer**: left and right halves, split by a vertical line. Three sectors follow the Ruby scripts (330°, 90°, 210°); two has no Ruby precedent.

## `src/engine/export/bundle.ts` (Methods paragraph)

- [ ] **Methods text wording**: generated paragraph. The last sentence reads "[Adapt to your process:] Both layers were patterned by two-layer UV photolithography (lift-off of a Ti/Au foil for layer 1, gold electroplating through a thick resist for layer 2) following the fabrication protocol at …/#/protocol". The bracket stays so users who fabricate differently adapt it. Wording.

## `src/content/mesh-presets.ts` (Catalog presets)

- [ ] **Parallel bar presets**: R100 250/200/50, R200 125/85/40 (default), R300 83/45/38 µm (pitch/slot/bar). From the EMS / Veco listing; R100 is listed as HDR100.
- [ ] **R300 pitch**: pitch 83 µm (slot 45 + bar 38). Veco lists 85 µm, which does not add up; the note shows in the Designer.

## `src/content/catalog.ts` ((i) texts)

- [ ] **Square mesh: use**: "The standard support for single-particle cryo-EM …". Claim about typical use.
- [ ] **Square mesh: mesh numbers**: "mesh = 25000 / pitch … finer mesh supports the film better but leaves less open area". Convention and trade-off.
- [ ] **Hexagonal mesh**: "distributes stress evenly and gives a higher open-area fraction …". Both claims.
- [ ] **Radial: description**: "windows are ring sectors, size grows little from centre to rim; the hub marks the centre". Describes our definition.
- [ ] **Radial: our definition**: rings, 8 spokes, doubling rule, last band ends at the rim. Catalog radial grids differ in detail; say so or adjust.
- [ ] **Parallel bars: use**: "with the tilt axis along the bars, the bars do not block the beam at high tilt". Tomography claim.
- [x] **Type D**: removed from the catalog (2026-12-16) with folding grids and random holey films; reasons in catalog.ts.
- [ ] **Hole grid**: use (serial sections, large flat samples), Veco presets 600 / 1000 / 1500 / 2000 µm, default 1000 µm (params.ts), starts bare.
- [ ] **Slot grid**: use (serial-section ribbons), presets L2X1 2000 × 1000 µm and 2000 × 600 µm (catalog code of the 2 × 0.6 mm slot unknown, mesh-presets.ts), long axis horizontal, starts bare.
- [ ] **Elongated holes (film)**: capsule-shaped (rounded ends); "can guide how cells settle and align"; no presets, starts at 2 × 6 µm at a 5 × 9 µm pitch, offset columns, "matches our reference masks".
- [ ] **Hole-free window centres**: text on round, square and elongated holes; switching on starts at about 2/3 of the window (Designer.tsx).
- [ ] **Foil span limit**: 200 µm (process-profile.json maxFoilSpan, Film section (i)). Widest opening a 50 nm Au foil is expected to survive.
- [ ] **Round holes: R notation**: "R2/1 = 2 µm holes with 1 µm between hole edges (3 µm pitch)". Notation.
- [ ] **Round holes: lattice**: triangular default "as in our reference masks". Check which lattice commercial holey films use before calling either standard.
- [ ] **Bare mesh: what it does**: "Layer 1 opens every mesh window (every slot of a bar grid)". Use case: add your own film later.
- [ ] **Bare mesh: plating seed**: "Under the bars and the rim layer 1 stays closed: the Ti/Au there is the plating seed". Process claim.
- [ ] **Bare mesh: opening offset**: default 0 µm; positive grows the openings. Is a small positive default better for misalignment?
- [ ] **Continuous foil**: "e.g. for negative stain or as a base for your own film". Use cases.
- [ ] **Square holes: description**: side + edge-to-edge spacing; pitch = side + spacing. Same convention as round holes.
- [ ] **Square holes: default lattice text**: square lattice default; triangular rows offset by half a pitch. Matches the params.ts default.

## `src/content/pages.ts` (Page texts)

- [ ] **Home intro**: "Design a custom electron-microscopy grid in your browser and download a fabrication-ready GDSII (.gds) file for photolithography (photomask or maskless). Everything runs locally: no account, no upload." Wording.
- [ ] **Help me choose intro**: "Answer what you know; the suggestions update as you go." Wording.
- [ ] **About / Cite**: short text; paper, DOI and citation are [placeholders]. Fill in when the paper is out.

## `src/content/questionnaire.ts` (Help me choose questions)

- [ ] **The questions**: sample (6 options incl. Not sure), cells on the grid (only for whole cells), then FIB milling and controlling where cells settle (only if cells grow on the grid), cryo / RT / Not sure, data (SPA / tomography / 2D imaging or screening / Not sure), CLEM (yes / no / Not sure). Wording and options.
- [ ] **"Not sure" defaults**: temperature → cryo; sample, data and FIB → 200 mesh R2/1; CLEM → no. "Not sure" only adds points.

## `src/content/recommendations.ts` (Help me choose suggestions)

- [ ] **The twelve candidate designs**: 200 mesh R1.2/1.3 · 200 mesh R2/1 (also the FIB pick) · R200 bars R2/2 · 100 mesh R2/2 · hex 60/9 + 2 × 6 µm elongated holes, 35 µm clear centres · 200 mesh + 2 × 8 µm elongated holes · 75 mesh R2/2 (CLEM) · slot grid L2X1 bare · hole grid 1000 µm bare · 400 mesh continuous · 200 mesh bare · hexagonal R2/1. Which designs to offer at all.
- [ ] **Scoring rules, reasons and sources**: points per answer, the reason shown, and a source note for each rule. The whole file is unreviewed.

## `src/content/experiences-config.ts` (User experiences form)

- [ ] **Form link**: placeholder `https://forms.example.org/em-grid-designer-experiences`. While it is the placeholder, the "Share your experience" button is disabled and reads "Form coming soon". Replace it with your form's link; the button then opens the form in a new tab. Suggested form fields (match `src/content/experiences.ts`): title, date, name and institution (optional, with "may we show it?"), grid type, film type, photomask or maskless (direct write), what worked, what did not, imaging results, image uploads with credit and licence, design spec (.json), consent to publication.

## `src/content/pages.ts` (User experiences page texts)

- [ ] **Title and intro**: "User experiences" · "How custom grids from this designer worked in other labs."
- [ ] **Moderation line**: "Submissions are reviewed before they appear here."
- [ ] **(i) text**: what to share (grid, film, photomask or maskless (direct write), what worked, what did not, imaging, the design .json); images only with the author's licence, shown with credit; the form runs outside the site, the site stores nothing; every submission is read before publication; name and institution only with consent.
- [ ] **Empty state**: "No experiences yet" · "Made grids with this designer? Tell others how they worked, so the next lab can start from your results."
- [ ] **Labels**: "Share your experience" / "Form coming soon", filters "Grid type" and "Fabrication" (All, Photomask (mask aligner), Maskless (direct write)), sections "What worked", "What didn’t", "Imaging", buttons "Open this design" and "Design spec (.json)", "The attached design could not be loaded.", "No experiences match these filters."

## `src/content/protocol.ts` (Fabrication protocol)

The whole file is a draft: the general descriptions, the (i) texts (image reversal, alignment, exposure cycles, current density, the 1.23 V limit, pre-warming) and the layer mapping. Values marked "to be confirmed" show a tag on the page; `src/content/protocol.test.ts` checks that each one is listed here by name.

To be confirmed:

- [ ] **Layer 1 developer (for AZ5214E)**: step 1, develop 60 s.
- [ ] **Plasma de-scum settings before evaporation**: step 2.
- [ ] **Gold evaporation rate**: step 2, Au 50 nm.
- [ ] **AZ4562 resist thickness**: step 4, spin 1250 rpm, 60 s. Also sets the maximum plated thickness (step 5).
- [ ] **Layer 2 developer (for AZ4562)**: step 4, develop 9 min.
- [ ] **Plasma de-scum settings before plating**: step 4.
- [ ] **Gold plating solution name**: step 5.
- [ ] **Plating current density**: step 5. Our 0.158 A is for our plated area; the density lets other designs scale the current.
- [ ] **Second resist stripper name**: step 6, after NMP.
- [ ] **Maskless (MLA) exposure parameters**: steps 1 and 4, "Parameters not yet established", pending the MLA test exposure.

Also check:

- [ ] **Exposure times**: 1.2–1.4 s (layer 1) and 8 × 7 s with 80 s pauses (layer 2) are for our MA6, lamp intensity not measured; the page says to calibrate.
- [ ] **Layer 2 baseline**: values suit aged resist (shown as a note).
- [ ] **Plating example**: "e.g. 5 µm ≈ 20 min" at about 0.25 µm/min.
- [ ] **Notes**: the short note at the top and the closing note at the end; the HF safety box text.

## `src/content/check-info.ts` (Check (i) texts)

- [ ] **"Every grid connected to the frame by bridges and spokes"**: (i) says bridges join diagonal neighbours and spokes join edge grids to the surrounding film and the frame; the check follows real contact (bridge into both gold discs, spoke into its grid and out onto the film); bridges and spokes hold the grids until release and carry the plating current, so a disconnected grid will not plate. Wording.

## `src/content/layer-colours.ts` (Layer colours and the .lyp)

- [ ] **Colours**: layer 1 red (default), coral, orange, amber, rose, magenta; layer 2 teal (default), blue, green, cyan, indigo, olive; each with a light and a dark value, all at least 3:1 against the wafer and the canvas. Names and values.
- [ ] **Pair rule**: pairs closer than ΔE 40 (CIELAB, both themes, including the lighter layer-1 field under the mesh) are disabled: amber + olive, magenta + blue, magenta + indigo, orange + olive.
- [ ] **.lyp (i) text**: GDSII stores only shapes and layer numbers, not colours; the file sets the chosen colours, the patterns (holes dotted, mesh hatched) and the layer names; load it in KLayout with File > Load Layer Properties. The .lyp uses the light-theme colours, stipples I2 (dotted) and I8 (right-hatched), names "1/0 film holes" and "2/0 mesh".

## `src/content/sections.ts` (Fabrication route)

- [ ] **Route names**: "Photomask (mask aligner)" / "Maskless (direct write)"; default photomask.
- [ ] **Fabrication (i)**: the same GDSII for both routes; photomask is the route our grids were made with, maskless is waiting for its test exposure; the choice sets the frame defaults, the methods text and the protocol tab.
- [ ] **Frame section**: titled "Mask plate options" (photomask) or "Frame and labels" (maskless); ring and labels on by default for photomask, off for maskless; (i) text per route.
- [ ] **Methods sentence**: "two-layer UV photolithography with photomasks on a mask aligner" / "two-layer maskless (direct-write) UV lithography"; "The plates are labelled" / "The layers are labelled".
- [ ] **Process warning**: "Process limits are placeholders. Set your own limits before fabricating."
