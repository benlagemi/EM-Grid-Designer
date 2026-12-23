## The main design problem: the layer‑2 mesh without polygon booleans

In the scripts, the mesh is built as "disc minus windows" using KLayout's boolean operations. That gives one huge polygon with holes, which KLayout then cuts up when it writes the GDS. We have no boolean library, and CLAUDE.md says to ask before adding one.

**My recommendation:** build the mesh by *adding up* simple, repeated shapes instead of subtracting:
- **Rim:** a ring split into about 64 simple arc pieces. These pieces overlap the mesh area a little, so there are no hairline slivers (the lesson in CLAUDE.md about clipping).
- **Square mesh:** one long strip per bar, running across the mesh area and ending inside the rim.
- **Hex mesh:** the material between hexagon windows divides exactly into one small 6‑point shape per bar. There are only 3 orientations, so each one is defined once and repeated with arrays.
- **Edge of the mesh area:** the scripts keep only windows that fit completely inside the mesh radius. Any window cut by that edge is drawn filled with material, which reproduces the scripts' result.
- **Orientation mark:** an asymmetric pair of cut‑outs in the rim (a long one and a short one at different angles). The rim pieces are arranged around the gaps, so this also works without booleans.

What you get: real hierarchy for both layers, small files, and no extra dependency.

The catch: shapes on the same layer overlap. Mask‑writer software normally merges overlapping shapes, but please confirm your MLA's conversion tool accepts that. If it doesn't, the alternative is the Clipper2 library, which needs your approval.

## Step 1: Engine (`src/engine/`, pure TypeScript), commit
- **`spec.ts`:** the `DesignSpec` type (grid, film, wafer), defaults and checks on the spec itself. Lengths are in µm everywhere.
- **`config/process-profile.json`:** placeholder fabrication limits, all marked provisional.
- **Grid geometry:** 3.05 mm disc, solid rim, square mesh (pitch and bar width; the window size follows from them) and hex mesh (window across flats and bar width), using the same conventions as the scripts.
- **Layer 1 film:** regular round holes on a square or triangular lattice, e.g. R2/1. Holes cover the whole disc out to radius 1525 µm, as in the scripts. Each row of holes is placed as one 1×n array.
  - Rough count: about 900k holes per grid, so a full wafer has hundreds of millions of holes. This is why both the hierarchy and the preview's level of detail matter.
- **Wafer:** 4" wafer, the same 3440 µm hexagonal grid spacing as the scripts, kept inside a usable radius (an edge margin from the process profile). Grids are counted by placed instances.
  - **Left out of this first version:** bridges, perimeter spokes, the moat, alignment marks and wafer sectors. They are the next block of work.
- **GDS writer (`gds/`):** its own binary records (HEADER, BGNLIB, UNITS with 1 nm database units, BGNSTR, BOUNDARY, SREF, AREF, ENDLIB), the GDS 8‑byte real number format, and splitting shapes above about 4000 points.
- **Tests (Vitest):**
  - GDS: known byte patterns for the number format, and a small test‑only reader that checks the cell structure.
  - Geometry: window counts, the mesh stays inside the disc, holes stay inside the hole area, grid count on the wafer.

## Step 2: Designer page, commit
- **Grid catalog:** cards for the grid types in this version, each with an (i) popover. Other types are shown greyed out as "coming soon".
- **Film catalog:** round holes, or no film, each with an (i) popover.
- **Content:** popover texts live in `src/content/` with `// REVIEW` markers.
- **Controls:** limited by the process profile, with a "provisional" badge.
- **Preview (Canvas 2D):** zoom with the mouse wheel and pan by dragging. How much is drawn depends on the zoom:
  - wafer view: grid outlines only
  - grid view: mesh only
  - close‑up: holes, drawn only for the visible area
  - layer toggles
- **Download:** the browser builds the `.gds` and saves it. The CSV, JSON and methods‑text bundle comes later.

## Step 3: Placeholder pages, commit
Home (with the two entry buttons), Help me choose, Fabrication protocol and About. Pages are switched by the URL `#` part, so no router library is needed and it works on GitHub Pages.

## Step 4: GitHub Actions deploy, commit
- The workflow builds, runs the tests, then deploys with `actions/deploy-pages`.
- Vite is configured for the site root (`/`), https://em-grid-designer.github.io.
- You'll need to set **Settings → Pages → Source → GitHub Actions** yourself.

## Housekeeping
- **Dependencies:** only Vite, React, TypeScript and Vitest (plus their types and the Vite React plugin). Node 26 is installed.
- **OneDrive:** this folder is inside OneDrive, and `node_modules` (hundreds of MB) will start syncing. Consider moving the repo out of OneDrive, or telling OneDrive not to sync that folder.
- **Git:** I'll commit locally and won't push. Commits normally go on a branch rather than directly on `main`.

## Before I start, please confirm
1. **Layer 2:** OK to draw the mesh as overlapping shapes, or should I add Clipper2?
2. **Branch:** commit on a `first-version` branch (my default), or directly on `main`?
3. **Holes:** is R2/1 a square array, which is what I believe Quantifoil uses? I'll offer both lattices anyway and mark the default `// REVIEW`.
