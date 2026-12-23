// Design checks (CLAUDE.md): run on every change, shown as pass / fail /
// warning / info. Feature sizes are compared with the process profile's
// minimum feature and minimum spacing. Values are µm.
import type { Pt } from '../types.ts';
import type { DesignSpec } from '../spec.ts';
import type { ProcessProfile } from '../profile.ts';
import type { BuildResult } from '../build.ts';
import { designLetter } from '../build.ts';
import { flattenLayer } from '../library.ts';
import { pointInPolygon } from '../geometry/polygon.ts';
import { holeGap } from '../geometry/film.ts';
import { hasBars, largestFoilSpan, smallestOpening } from '../spec.ts';
import { strutConnectivity } from '../field/struts.ts';

export type CheckStatus = 'pass' | 'fail' | 'warn' | 'info';

export interface Check {
  id: string;
  group: string;
  label: string;
  status: CheckStatus;
  /** Short result, e.g. "40 µm ≥ 1 µm". */
  detail: string;
}

const um = (v: number) => `${+v.toFixed(3)} µm`;

function minCheck(id: string, group: string, label: string, value: number, limit: number, kind: 'feature' | 'spacing'): Check {
  const ok = value >= limit - 1e-9;
  return {
    id,
    group,
    label,
    status: ok ? 'pass' : 'fail',
    detail: `${um(value)} ${ok ? '≥' : '<'} ${um(limit)} (minimum ${kind})`,
  };
}

/** Do two simple polygons overlap or touch? (edge crossing or containment) */
function polygonsMeet(a: readonly Pt[], b: readonly Pt[]): boolean {
  const cross = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 0; i < a.length; i++) {
    const p1 = a[i];
    const p2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const q1 = b[j];
      const q2 = b[(j + 1) % b.length];
      const d1 = cross(q1, q2, p1);
      const d2 = cross(q1, q2, p2);
      const d3 = cross(p1, p2, q1);
      const d4 = cross(p1, p2, q2);
      if (d1 * d2 <= 0 && d3 * d4 <= 0 && !(d1 === 0 && d2 === 0 && d3 === 0 && d4 === 0)) return true;
    }
  }
  return pointInPolygon(a[0][0], a[0][1], b) || pointInPolygon(b[0][0], b[0][1], a);
}

/**
 * Islands of a grid's gold (layer 2): shapes not connected to the rim through
 * a chain of overlapping shapes. Returns the number of unconnected shapes.
 */
export function meshIslands(shapes: Pt[][], meshR: number): number {
  const n = shapes.length;
  const boxes = shapes.map((p) => {
    const xs = p.map((q) => q[0]);
    const ys = p.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  const parent = shapes.map((_, k) => k);
  const find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  const unite = (a: number, b: number) => {
    parent[find(a)] = find(b);
  };
  // spatial grid
  const cell = 200;
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number) => (i + 10000) * 20000 + (j + 10000);
  boxes.forEach((b, k) => {
    for (let i = Math.floor(b[0] / cell); i <= Math.floor(b[2] / cell); i++) {
      for (let j = Math.floor(b[1] / cell); j <= Math.floor(b[3] / cell); j++) {
        const c = grid.get(key(i, j));
        if (c) c.push(k);
        else grid.set(key(i, j), [k]);
      }
    }
  });
  for (const list of grid.values()) {
    for (let x = 0; x < list.length; x++) {
      for (let y = x + 1; y < list.length; y++) {
        const a = list[x];
        const b = list[y];
        if (find(a) === find(b)) continue;
        const A = boxes[a];
        const B = boxes[b];
        if (A[0] > B[2] || B[0] > A[2] || A[1] > B[3] || B[1] > A[3]) continue;
        if (polygonsMeet(shapes[a], shapes[b])) unite(a, b);
      }
    }
  }
  // Rim pieces reach beyond the mesh radius: their group is "the rim".
  const rimRoots = new Set<number>();
  shapes.forEach((p, k) => {
    if (p.some(([x, y]) => Math.hypot(x, y) > meshR + 1)) rimRoots.add(find(k));
  });
  let islands = 0;
  for (let k = 0; k < n; k++) if (!rimRoots.has(find(k))) islands++;
  return islands;
}

/** "12 windows", "11 slots", "1 opening". */
export function openingsLabel(type: DesignSpec['designs'][number]['grid']['mesh']['type'], count: number): string {
  const word = type === 'bars' ? 'slot' : type === 'slot' || type === 'hole' ? 'opening' : 'window';
  return `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;
}

export function runChecks(spec: DesignSpec, profile: ProcessProfile, result: BuildResult): Check[] {
  const out: Check[] = [];
  const F = profile.minFeature;
  const S = profile.minSpacing;
  const multi = spec.designs.length > 1;

  if (profile.provisional) {
    out.push({
      id: 'profile',
      group: 'Process',
      label: 'Process limits are placeholders',
      status: 'warn',
      detail: 'Set your real MLA limits before fabricating.',
    });
  }

  spec.designs.forEach((d, k) => {
    const g = multi ? `Design ${designLetter(k)}: ${d.name}` : 'Grid';
    const id = (s: string) => `d${k}.${s}`;
    const m = d.grid.mesh;
    const meshR = d.grid.diameter / 2 - d.grid.rimWidth;
    if (hasBars(m)) {
      const barLabel = m.type === 'bars' ? 'Bar width' : m.type === 'radial' ? 'Ring and spoke width' : 'Mesh bar width';
      out.push(minCheck(id('bar'), g, barLabel, m.bar, F, 'feature'));
    }
    const opening = smallestOpening(m, meshR);
    const winLabel =
      m.type === 'bars'
        ? 'Slot width'
        : m.type === 'radial'
          ? 'Smallest window (depth or width at its inner edge)'
          : m.type === 'slot'
            ? 'Opening width'
            : m.type === 'hole'
              ? 'Opening diameter'
              : 'Window size';
    out.push(minCheck(id('window'), g, winLabel, opening, S, 'spacing'));
    out.push(minCheck(id('rim'), g, 'Rim width', d.grid.rimWidth, F, 'feature'));

    const f = d.film;
    if (f.type === 'round') {
      out.push(minCheck(id('hole'), g, 'Film hole diameter', f.diameter, F, 'feature'));
      out.push(minCheck(id('holegap'), g, 'Foil between holes', f.spacing, S, 'spacing'));
    } else if (f.type === 'square') {
      out.push(minCheck(id('hole'), g, 'Film hole side', f.side, F, 'feature'));
      // Triangular lattice: neighbouring rows can come closer than the spacing.
      out.push(minCheck(id('holegap'), g, 'Foil between holes', holeGap(f), S, 'spacing'));
    } else if (f.type === 'slots') {
      out.push(minCheck(id('hole'), g, 'Film slot width', f.width, F, 'feature'));
      // Offset columns: the shifted slots of the next column can come closer than pitch x - width.
      out.push(minCheck(id('holegap'), g, 'Foil between slots', holeGap(f), S, 'spacing'));
    } else if (f.type === 'bare') {
      out.push(minCheck(id('open'), g, 'Window opening (layer 1)', opening + 2 * f.openingOffset, F, 'feature'));
      if (f.openingOffset > 0 && hasBars(m)) out.push(minCheck(id('lip'), g, 'Foil kept under each bar', m.bar - 2 * f.openingOffset, S, 'spacing'));
      if (f.openingOffset < 0) out.push(minCheck(id('lip'), g, 'Foil lip inside each window', -f.openingOffset, S, 'spacing'));
    } else {
      out.push({ id: id('film'), group: g, label: 'Film', status: 'info', detail: 'Continuous foil: layer 1 is empty inside the grid.' });
    }

    // Foil spanning the openings: wider than tested is a warning, not a failure.
    if (f.type !== 'bare') {
      const span = largestFoilSpan(m, meshR);
      const limit = profile.maxFoilSpan;
      const ok = span <= limit + 1e-9;
      out.push({
        id: id('foilspan'),
        group: g,
        label: 'Foil span over the openings',
        status: ok ? 'pass' : 'warn',
        detail: ok
          ? `Foil spans up to ${um(span)}, within the tested ${um(limit)}.`
          : `Foil spans up to ${um(span)}, larger than tested in this process (limit ${um(limit)}).`,
      });
    }

    // Connectivity of the gold (layer 2) to the rim.
    const r = result.designs[k];
    const islands = meshIslands(flattenLayer(result.library, r.cell, 'mesh'), r.grid.meshR);
    out.push({
      id: id('islands'),
      group: g,
      label: 'Mesh connected to the rim',
      status: islands === 0 ? 'pass' : 'fail',
      detail: islands === 0 ? 'No floating islands: every bar is joined to the rim.' : `${islands} shapes are not connected to the rim.`,
    });

    if (multi) {
      out.push(minCheck(id('dot'), g, 'Design ID dot diameter', profile.designId.dotDiameter, F, 'feature'));
      out.push(minCheck(id('dotgap'), g, 'Gap between ID dots', profile.designId.dotGap, S, 'spacing'));
    }
    out.push({
      id: id('open-area'),
      group: g,
      label: 'Open area',
      status: 'info',
      detail: `${(100 * r.stats.openAreaFractionInsideRim).toFixed(1)} % inside the rim, ${(100 * r.stats.openAreaFraction).toFixed(1)} % of the grid (${openingsLabel(m.type, r.stats.windowsPerGrid)}).`,
    });
  });

  // Institution name (shared).
  if (spec.institution) {
    out.push(minCheck('text.stroke', 'Grid', 'Institution name stroke width', profile.institutionText.strokeWidth, F, 'feature'));
  } else {
    out.push({
      id: 'text.none',
      group: 'Grid',
      label: 'Side indicator',
      status: 'warn',
      detail: 'No institution name: front and back of the grid cannot be told apart.',
    });
  }

  // Wafer.
  const W = 'Wafer';
  const w = result.wafer;
  const counts = w.sectors.counts;
  const empty = counts.findIndex((c) => c === 0);
  out.push({
    id: 'wafer.count',
    group: W,
    label: 'Grids on the wafer',
    status: w.sites.length === 0 || empty >= 0 ? 'fail' : 'pass',
    detail:
      `${w.sites.length} grids` +
      (multi ? ` (${counts.map((c, k) => `${designLetter(k)} ${c}`).join(', ')})` : '') +
      (w.removedForMarks ? `; ${w.removedForMarks} removed to make room for the alignment marks` : '') +
      (empty >= 0 ? `; design ${designLetter(empty)} has no grids` : ''),
  });
  if (result.struts) {
    // Real contact, not counts: bridge ends inside both gold discs, spokes
    // reaching the foil outside the field, every grid linked to the frame.
    const c = strutConnectivity(w, result.struts.struts, profile, spec.designs.map((d) => d.grid.diameter / 2));
    const loose = c.disconnected.length;
    const ex = c.disconnected.slice(0, 3).join(', ') + (loose > 3 ? ', …' : '');
    out.push({
      id: 'wafer.held',
      group: W,
      label: 'Every grid connected to the frame by bridges and spokes',
      status: loose === 0 && w.sites.length > 0 ? 'pass' : 'fail',
      detail:
        loose === 0
          ? `${result.struts.bridges} bridges, ${result.struts.spokes} spokes${result.struts.skipped ? `, ${result.struts.skipped} spokes skipped` : ''}.`
          : `${loose} ${loose === 1 ? 'grid is' : 'grids are'} not connected to the frame (${ex})` +
            (c.floating ? `; ${c.floating} ${c.floating === 1 ? 'bridge or spoke does' : 'bridges or spokes do'} not touch the rim or the frame` : '') +
            '. They will not plate and would fall out at release.',
    });
    out.push(minCheck('wafer.bridge', W, 'Bridge and spoke width', profile.waferField.bridgeWidth, F, 'feature'));
  }
  const fm = profile.alignmentMarks.fine;
  const smallestMark = Math.min(fm.barW, fm.boxGap, fm.frameW, profile.alignmentMarks.coarse.plusW);
  out.push(minCheck('wafer.marks', W, 'Smallest alignment-mark feature (vernier bar, box gap)', smallestMark, Math.max(F, S), 'feature'));
  const R = w.waferDiameter / 2;
  const offWafer = w.marks.filter((m) => {
    const [x0, y0, x1, y1] = m.window;
    return [[x0, y0], [x0, y1], [x1, y0], [x1, y1]].some(([x, y]) => Math.hypot(x, y) > R);
  });
  out.push({
    id: 'wafer.markpos',
    group: W,
    label: 'Alignment windows on the wafer',
    status: offWafer.length ? 'fail' : 'pass',
    detail: offWafer.length ? `${offWafer.map((m) => m.site.name).join(', ')} reach past the wafer edge.` : `${w.marks.length} windows inside the wafer.`,
  });

  if (result.slivers) {
    const s = result.slivers;
    const left = s.narrow;
    out.push({
      id: 'wafer.slivers',
      group: W,
      label: 'Slivers in the layer-1 field',
      status: left.length ? 'fail' : 'pass',
      detail:
        `Anti-sliver step: ${s.corners.length} sharp corners trimmed, ${s.bands.length} thin bands removed.` +
        (left.length
          ? ` Still below the limits: ${left
              .slice(0, 5)
              .map((n) => `${n.kind === 'gap' ? 'gap' : 'sliver'} ${um(n.width)} at (${n.at[0].toFixed(0)}, ${n.at[1].toFixed(0)})`)
              .join('; ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}.`
          : ' Nothing left below the minimum feature or spacing.'),
    });
  }
  if (spec.wafer.frame.labels) {
    out.push(minCheck('wafer.labelstroke', W, 'Label stroke width', profile.plateLabels.strokeWidth, F, 'feature'));
    if (result.frame?.labelIssue) {
      out.push({ id: 'wafer.labels', group: W, label: 'Layer labels', status: 'fail', detail: result.frame.labelIssue });
    }
  }
  if (multi) {
    const gap = w.sectors.lineGap;
    out.push({
      id: 'wafer.sectors',
      group: W,
      label: 'Grids clear of the sector lines',
      status: gap >= 50 ? 'pass' : 'fail',
      detail: `Closest grid centre ${um(gap)} from a sector line${gap >= 50 ? '' : ': its design is ambiguous'}.`,
    });
  }
  return out;
}

export function summarize(checks: Check[]): Record<CheckStatus, number> {
  const s: Record<CheckStatus, number> = { pass: 0, fail: 0, warn: 0, info: 0 };
  for (const c of checks) s[c.status]++;
  return s;
}
