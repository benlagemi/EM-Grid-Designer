# EM Grid Designer — project context

## Goal
A free, static website that lets structural biologists design custom EM grids and
download a fabrication-ready GDS file for photolithography, by photomask or
maskless (direct write). It
accompanies a technical paper on lowering the barrier to custom EM grid fabrication.
Author: Ben Lagemi (master's thesis work on fabricated EM grids).

## Core architecture (do not change without asking)
- **Static site, no server, no backend, no API keys.** Everything runs in the browser.
  Deployed to GitHub Pages via GitHub Actions.
- **Stack:** Vite + TypeScript + React. Plain CSS (variables, light + dark theme).
- **One geometry engine** in `src/engine/` — pure TypeScript, no DOM. The UI, the
  preview, the GDS export and (later) a Claude skill / CLI all call this same code.
- **Design spec** = a JSON object (grid type + film type + parameters + wafer layout).
  It is the single input to the engine, is downloadable, and can be loaded back.
- Ben's existing KLayout **Ruby** scripts (in `reference/klayout/`, files without an
  extension: mask 1 "contact guidance example", mask 2 "enlarged windows example") are
  the reference implementation and an independent validator. Read them for geometry
  conventions. Do not port them line by line; reimplement cleanly in the engine.
- `reference/validate/` holds a KLayout script that loads our exported GDS, merges each
  layer and XORs it against the Ruby scripts' output for the same parameters.

## Decisions (agreed with Ben, keep unless he changes them)
1. **Layer 2 mesh is built from overlapping simple shapes**, not "disc minus windows":
   rim arc pieces, one shape per mesh bar (placed with AREFs), filled cells where a
   window is cut by the mesh edge. No polygon boolean library (no Clipper2) for now.
   Ben is confirming with the cleanroom that the MLA conversion accepts overlaps;
   the `reference/validate/` XOR is how we prove equivalence with the Ruby output.
2. **Commit directly on `main`.**
3. **Film hole lattice:** offer square and triangular. The default must match the
   Ruby scripts (`lattice: :rows` = triangular: rows offset by half a pitch, row
   spacing pitch·√3/2). Keep the `// REVIEW` marker on the default.
4. Vite base path is `/`: the site is the organisation site
   https://em-grid-designer.github.io (repo em-grid-designer/em-grid-designer.github.io).
6. **Grid diameter = the physical gold disc (3009 µm)**; the UI calls it "grid
   diameter". The film hole field (3050 µm) is NOT a user parameter: it is grid
   diameter + 2 × `holeFieldMargin` (20.5 µm) from the process profile, so holes
   reach the rim despite layer misalignment.
7. **4" wafer uses the Ruby scripts' usable outline** (`WAFER_PTS`, stored as
   `usableOutline` in the process profile) with the Ruby rule "grid centre inside
   the outline" → 596 grids, identical to the real masks. Wafer sizes without an
   outline use footprint inside (radius − `edgeExclusion`).
8. **Grid catalog rule:** only grid types that appear in the standard commercial
   catalog: square mesh (75–400), hexagonal, radial, parallel bars, hole grids,
   slot grids. No invented types. Removed (2026-12-16, notes in catalog.ts):
   Type D (undefined), folding grids (need a hinge the two-layer process can't
   make), random "holey" films (add nothing over a regular lattice).
9. **Mesh number convention:** commercial catalogs use mesh = 25000 / pitch (µm),
   not 25400. Catalog presets: 75 → 333, 100 → 250, 150 → 167, 200 → 125,
   400 → 63 µm (table in `src/content/mesh-presets.ts`). Custom pitch and the
   hexagonal "equivalent mesh" (25000 / centre spacing) use the same convention.
10. **Wafer field (bridges, spokes, moat) without Clipper2:** layer 1 between the
    grids is "red" (removed). Each grid connects to its 4 diagonal neighbours by
    white bridges (no layer), width from the Ruby scripts; edge grids get spokes
    to the surrounding material. Built with our own strip (slab) decomposition.
    Bridges and spokes start `strutDepth` (149.5 µm) inside each gold disc, so
    bridges span the actual gap at any grid spacing (3100-6000 µm) and grid
    diameter; at 3440 µm this is exactly the Ruby midpoint ± 365 µm.
11. **Wafer sectors:** 1, 2 or 3 designs per wafer. Design ID dots in the rim
    only when the wafer has more than one design; none for a single design.
12. **Grid text = the institution name only** (Hershey font, like the Ruby logo);
    it replaces the earlier rim notches as the side indicator.

13. **Standing rule: everything matches the selected type.** Controls, labels,
    units, (i) text, checks and methods text must match the selected grid and
    film type (e.g. "side" instead of "diameter" for square holes; no mesh-size
    dropdown for radial). Switching types must not leave stale controls or values
    of the previous type. `src/engine/params.ts` is the single list per type
    (defaults, Designer controls, named values for the manifest and methods);
    `src/engine/params.test.ts` checks each type exposes only its own parameters.
    Add every new type there.
14. **Less text in the Designer.** At most one short helper line under a
    control, and only for a computed value the user needs (e.g. "Pitch 3 µm",
    open area). Explanations, allowed ranges and process notes go in the (i)
    popovers: each grid/film card's (i) ends with its own "Allowed: …" line
    (`src/designer/allowed.ts`, from the process profile), and the Grid, Film,
    Wafer and Mask plate sections have their own (i) (`src/content/sections.ts`).
    Out-of-range input still shows an error under the field. Applies to every
    grid and film type.
15. **Designer layout** (`.designer` in `src/styles.css`): three columns on wide
    screens (>= 1500 px): design + Grid, then Design checks | preview | Film,
    Wafer, then Summary and downloads. 900-1499 px: two columns (design +
    Grid, checks, Film, Wafer, Summary, downloads | preview). Only the page
    scrolls: no panel has its own scroll box.
    The preview column holds only the preview, sticky and window-tall, so it
    stays in view and nothing slides behind it. Its toolbar has the compact
    check status (click: scroll to the checks) and the GDSII download.
    Phones (< 900 px): one column in the order design + Grid, preview,
    Film + Wafer, Summary and downloads, checks. Preset dropdowns show only the name (e.g.
    "R200"); the dimensions go in the helper line.
16. **Light and dark theme.** Sun/moon toggle in the header
    (`src/components/ThemeToggle.tsx`, `src/theme.ts`). First visit follows
    the system setting; a click saves the choice in localStorage (try/catch).
    `index.html` sets `data-theme` before the first paint. All theme colours
    are CSS variables in one place at the top of `src/styles.css`: light
    (warm cream) in `:root`, dark in `[data-theme='dark']`. Both meet WCAG
    AA (text 4.5:1, borders and preview layers 3:1). Red and teal have
    similar lightness, so the preview also separates the layers by pattern,
    as in KLayout: layer 2 mesh hatched, layer 1 holes dotted (legend
    swatches match). Layer colours can be changed with a swatch picker next
    to each layer toggle (6 colours per layer in `src/content/layer-colours.ts`,
    each with a light and a dark value, 3:1 against wafer and canvas; pairs
    closer than ΔE 40 are disabled); saved in localStorage with a reset, and
    written to the KLayout `.lyp` download (light values; GDSII has no
    colours). The header logo follows the theme; the favicon follows
    the system only; the GDS never depends on the theme.
17. **Engine in a Web Worker** (`src/designer/worker/`). Building the design,
    the wafer field, the checks, the preview data (`preview/sceneData.ts`, flat
    typed arrays, transferred) and the download files run in
    `engine.worker.ts`; field validation stays on the main thread. One build
    at a time; a newer change waits as the single pending build and the
    stale result is discarded (the worker is not terminated: it keeps the
    wafer-field cache). Busy > 300 ms shows the spinner (logo grid,
    "Updating…") over the previous preview. Preview paths are chunked
    (about 1,500 points per Path2D, `preview/scene.ts`): one huge Path2D is
    very slow in Chrome. Layers drawn in chunks must be opaque.
18. **Both fabrication routes; photomask is validated.** The site supports
    photomask (mask aligner) and maskless (direct-write, e.g. MLA) lithography
    with the same GDSII. The photomask route is validated: our grids were
    fabricated with MA6 photomasks. Maskless is pending its test exposure. The Fabrication
    protocol page (`src/content/protocol.ts`, data only) gives per step a
    general description plus "Our recipe"; exposure steps have the two
    route tabs (one shared choice, photomask first). Unknown values are
    "to be confirmed" rows, each listed in `docs/REVIEW-LIST.md` (a test
    checks it). No facility UI steps, recipe or folder names, people's
    names, or HF handling steps (a safety box instead). The methods
    paragraph's process sentence starts with "[Adapt to your process:]".
19. **Fabrication route choice** (the former planned "fabrication target"):
    `spec.fabrication` = `photomask` (default) or `maskless`, chosen under
    "Designs on this wafer" and saved in the spec .json (older specs load as
    photomask). UI names are generic: "Photomask (mask aligner)" / "Maskless
    (direct write)"; tool names (MA6, MLA) only in the protocol recipe. It
    sets: frame ring and plate labels (on for photomask, off for maskless,
    reset on each switch, still editable); the frame section title ("Mask
    plate options" / "Frame and labels"); the protocol tab
    (`#/protocol?route=…`, else the Designer's choice this visit); the
    methods paragraph and the manifest `fabrication` column. The
    process-limits warning is route-neutral.

## Planned features (not built yet, do not drop)
- **Mask-shop options for the photomask route** (decision 19): polarity,
  mirroring, plate size.
- Orientation arrow on the wafer (as in the Ruby scripts), later.
- **Merged export:** if the cleanroom says the MLA converter does not merge
  overlapping shapes, add an export that merges each layer into non-overlapping
  polygons (the strip method can do this).

- KLayout is at `C:\Klayout\klayout_app.exe` (batch: `-b -r script.rb -rd name=value`).
5. **Alignment marks are the first item after the first version.**

## Domain model
- A design has two layers:
  - **Layer 1 — film/foil holes** (perforated support film: regular round holes like
    Quantifoil "R2/1" = 2 µm holes with 1 µm spacing, square holes, elongated
    holes (capsule-shaped, film type `elongated`; old specs with `slots` still load), a bare mesh with the foil removed in the windows, or continuous foil).
  - **Layer 2 — grid/mesh** (gold support structure: square mesh 75–400 defined as
    pitch/hole/bar in µm, hexagonal, radial, parallel bars, single hole, slot, finder).
- Standard grid outer diameter: 3.05 mm, with a solid rim.
- Every grid gets a side indicator: the editable institution name (default
  "TECHNION") in the top of the rim, drawn on layer 1 and cut out of layer 2;
  it reads mirrored from the back. No rim notches (removed, Ben's masks have none).
- Wafer: 2", 4", 6". Grids are tiled on the wafer; the wafer can be split into
  sectors holding different designs so labs can test variants in one run.
- Alignment marks between the two layers must be large enough to find on the
  mask aligner or the direct-write tool.

## Hard engineering rules
- **GDS must use hierarchy**: define a hole once, place it with arrays (AREF/SREF);
  define a grid once, place it per wafer position. A wafer can hold millions of
  holes — flattening is not acceptable.
- Write our own minimal GDSII binary writer in `src/engine/gds/` (BOUNDARY, SREF,
  AREF, units in µm with 1 nm database unit). Unit-test it.
- **Preview uses level of detail**: wafer view draws grid outlines only; holes are
  drawn only when zoomed in enough to see them. Canvas 2D.
- **Design checks** (in `src/engine/checks/`) run on every change and show pass/fail:
  min feature and min spacing vs the process profile, mesh connected to rim (no
  floating islands), slivers, grid count, open-area fraction.

## Lessons from the KLayout work (avoid repeating these bugs)
- Clipping spokes/bars with a plain boolean AND left thin white slivers. Clip with a
  margin and check for slivers below the min feature size.
- Count grids by placed instances, never by counting polygons (gave 596 vs 594).
- Alignment marks were too small to use — size them from the process profile.

## Process profile
Fabrication limits live in `src/config/process-profile.json`, never hardcoded.
**Current values are placeholders** until Ben supplies the real process limits:
min feature, min spacing, wafer sizes, which grid types the process supports.
Mark placeholder values visibly in the UI ("provisional").

## Pages
1. Home — two entries: "I know what I want" → Designer; "Help me choose" → Questionnaire.
2. Help me choose — questions about the experiment (sample type, cryo or RT,
   cells grown on grid, tomography vs single particle, correlative LM) → 2–3
   recommended designs with reasons → opens Designer prefilled.
3. Designer — grid catalog cards (with an (i) info popover each), film catalog cards
   (with (i)), parameter controls limited by the process profile, wafer setup,
   live preview (wafer / grid / close-up, layer toggles), checks panel, download.
4. Fabrication protocol — two-layer process, steps from Ben (placeholder for now).
5. About / Cite — paper, DOI, GitHub, how to cite.

Download bundle: `.gds`, manifest `.csv` (grid positions + parameters), spec `.json`,
an auto-generated methods paragraph `.txt` and a KLayout layer-properties `.lyp`
(the chosen layer colours, stipples and names; File > Load Layer Properties).

## How to add an experience (User experiences page)
Submissions come in through the external form (link in
`src/content/experiences-config.ts`); the site never collects data itself.
To publish one:
1. Copy the form answer into a new entry at the top of `EXPERIENCES` in
   `src/content/experiences.ts` (fields and an example are in that file).
   Leave `name` and `institution` out unless the submitter agreed to show them.
2. Check consent: publish only if the consent box is ticked; set `consent: true`.
   Check that the submitter owns the images and gave a licence.
3. Add images to `public/experiences/` (e.g. `public/experiences/<id>-1.jpg`,
   resized to about 1600 px wide) and list them with alt text, credit and licence.
4. If they sent a design spec, save it as `src/content/experiences/<id>.json`
   and import it as the entry's `spec` (then "Open this design" appears).
5. Run `npm test`: `src/content/experiences.test.ts` checks every entry, its
   images and that its spec loads. Then commit and push.

## Content
Info (i) texts, recommendation rules and the protocol are drafts until Ben reviews
them. Keep them in `src/content/` as data files, separate from code, so he can edit
them without touching components. Mark unverified statements with `// REVIEW`.

## Working style
- Small, reviewable steps; commit after each working step with a clear message.
- Unit tests (Vitest) for the engine: geometry, GDS writer, checks.
- Ask before adding dependencies beyond Vite, React, TypeScript, Vitest.
