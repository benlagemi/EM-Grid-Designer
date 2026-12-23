// Download bundle next to the GDS: manifest CSV, spec JSON and a methods
// paragraph, separately or as one ZIP.
import { DEFAULT_LYP_COLOURS, layerPropertiesXml, type LypColours } from './lyp.ts';
import type { DesignSpec, Fabrication } from '../spec.ts';
import { filmFieldDiameter, labelTexts } from '../spec.ts';
import type { ProcessProfile } from '../profile.ts';
import type { BuildResult } from '../build.ts';
import { designLetter } from '../build.ts';
import { openingsLabel } from '../checks/checks.ts';
import { describeSpokes, radialLayout } from '../geometry/radial.ts';
import { MESH_NAMES, filmParams, meshParams, type ParamValue } from '../params.ts';
import { writeGds } from '../gds/writer.ts';
import { makeZip } from './zip.ts';

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * One row per grid (like the Ruby scripts' _grids.csv) plus the design's mesh
 * and film parameters. Columns cover every design on the wafer; a design
 * leaves the parameters of other types empty.
 */
export function manifestCsv(spec: DesignSpec, result: BuildResult): string {
  const meshCols: string[] = [];
  const filmCols: string[] = [];
  const add = (cols: string[], ps: ParamValue[], prefix: string) => {
    for (const p of ps) {
      const c = `${prefix}${p.key}${p.unit === 'µm' ? '_um' : ''}`;
      if (!cols.includes(c)) cols.push(c);
    }
  };
  for (const d of spec.designs) {
    add(meshCols, meshParams(d.grid.mesh), 'mesh_');
    add(filmCols, filmParams(d.film, d.grid.mesh), 'film_');
  }
  const strutCount = new Map<number, { bridges: number; spokes: number }>();
  for (const s of result.struts?.struts ?? []) {
    for (const k of s.sites) {
      const c = strutCount.get(k) ?? { bridges: 0, spokes: 0 };
      if (s.kind === 'bridge') c.bridges++;
      else c.spokes++;
      strutCount.set(k, c);
    }
  }
  const header = [
    'id',
    'design',
    'sector',
    'x_um',
    'y_um',
    'lattice_i',
    'lattice_j',
    'bridges',
    'spokes',
    'grid_diameter_um',
    'rim_width_um',
    'mesh_type',
    ...meshCols,
    'film_type',
    ...filmCols,
    'fabrication',
  ];
  const rows = [header.join(',')];
  result.wafer.sites.forEach((s, k) => {
    const d = spec.designs[s.design];
    const mp = new Map(meshParams(d.grid.mesh).map((p) => [`mesh_${p.key}${p.unit === 'µm' ? '_um' : ''}`, p.value]));
    const fp = new Map(filmParams(d.film, d.grid.mesh).map((p) => [`film_${p.key}${p.unit === 'µm' ? '_um' : ''}`, p.value]));
    const st = strutCount.get(k) ?? { bridges: 0, spokes: 0 };
    rows.push(
      [
        s.id,
        d.name,
        spec.designs.length > 1 ? designLetter(s.design) : '',
        s.x.toFixed(3),
        s.y.toFixed(3),
        s.i,
        s.j,
        st.bridges,
        st.spokes,
        d.grid.diameter,
        d.grid.rimWidth,
        d.grid.mesh.type,
        ...meshCols.map((c) => mp.get(c) ?? ''),
        d.film.type,
        ...filmCols.map((c) => fp.get(c) ?? ''),
        spec.fabrication,
      ]
        .map(csvCell)
        .join(','),
    );
  });
  return rows.join('\n') + '\n';
}

export function specJson(spec: DesignSpec): string {
  return JSON.stringify(spec, null, 2) + '\n';
}

const um = (v: number) => `${+v.toFixed(3)} µm`;
const list = (ps: ParamValue[]) => ps.map((p) => `${p.label} ${p.unit === 'µm' ? um(p.value as number) : p.value}`).join(', ');

/** How the methods text names the fabrication route. */
const ROUTE_WORDS: Record<Fabrication, string> = {
  photomask: 'two-layer UV photolithography with photomasks on a mask aligner',
  maskless: 'two-layer maskless (direct-write) UV lithography',
};

/**
 * Methods paragraph with every dimension. REVIEW: wording, and the process
 * sentence that points to the fabrication protocol page.
 */
export function methodsText(spec: DesignSpec, profile: ProcessProfile, result: BuildResult, siteUrl = 'https://benlagemi.github.io/EM-Grid-Designer/'): string {
  const w = result.wafer;
  const size = profile.waferSizes.find((s) => s.id === spec.wafer.size)!;
  const multi = spec.designs.length > 1;
  const parts: string[] = [];
  parts.push(
    `EM grids were designed with EM Grid Designer (${siteUrl}) as the design "${spec.name}" and written as a two-layer GDSII file ` +
      `(1 nm database unit): layer 1 patterns the support film, layer 2 the gold grid.`,
  );
  parts.push(
    `${w.sites.length} grids were placed on a ${size.label} wafer on a hexagonal lattice with ${um(spec.wafer.pitch)} centre-to-centre spacing` +
      (multi
        ? `, split into ${spec.designs.length} sectors (${spec.designs.map((_, k) => `${designLetter(k)}: ${result.wafer.sectors.counts[k]} grids`).join(', ')})`
        : '') +
      '.',
  );
  spec.designs.forEach((d, k) => {
    const r = result.designs[k];
    const who = multi ? `Design ${designLetter(k)} ("${d.name}")` : 'Each grid';
    const holeWords = { round: 'round holes', square: 'square holes', elongated: 'elongated (capsule-shaped) holes' } as const;
    const film =
      d.film.type === 'round' || d.film.type === 'square' || d.film.type === 'elongated'
        ? `The support film carries ${holeWords[d.film.type]} (${list(filmParams(d.film, d.grid.mesh))}) over a ${um(filmFieldDiameter(d.grid.diameter, profile))} diameter field, which extends ${um(profile.holeFieldMargin)} beyond the gold disc to tolerate layer misalignment.`
        : d.film.type === 'bare'
          ? d.grid.mesh.type === 'slot' || d.grid.mesh.type === 'hole'
            ? `The film is removed in the opening (${list(filmParams(d.film, d.grid.mesh))}) and kept under the solid disc and the rim.`
            : `The film is removed in every window (bare mesh; ${list(filmParams(d.film, d.grid.mesh))}) and kept under the bars and the rim.`
          : 'The support film is continuous (no holes).';
    const m = d.grid.mesh;
    const radial =
      m.type === 'radial'
        ? (() => {
            const lay = radialLayout(m, d.grid.diameter / 2 - d.grid.rimWidth);
            return `: ${lay.rings.length} rings at r = ${lay.rings.map((x) => +x.toFixed(1)).join(', ')} µm and ${describeSpokes(lay)}`;
          })()
        : '';
    parts.push(
      `${who} is a ${um(d.grid.diameter)} diameter gold disc with a ${um(d.grid.rimWidth)} solid rim and a ${MESH_NAMES[d.grid.mesh.type]} ` +
        `(${list(meshParams(d.grid.mesh))}${radial}); ${openingsLabel(d.grid.mesh.type, r.stats.windowsPerGrid)} ${r.stats.windowsPerGrid === 1 ? 'gives' : 'give'} an open area of ` +
        `${(100 * r.stats.openAreaFractionInsideRim).toFixed(1)} % inside the rim. ${film}` +
        (multi ? ` The rim carries ${k + 1} design ID ${k ? 'dots' : 'dot'} (${um(profile.designId.dotDiameter)}) at each of three positions.` : ''),
    );
  });
  if (spec.institution) {
    parts.push(
      `The institution name "${spec.institution}" (${um(profile.institutionText.height)} letters) is written in the top of each rim on both layers as a side indicator.`,
    );
  }
  if (result.struts) {
    parts.push(
      `Between the grids the film is removed except for ${um(profile.waferField.bridgeWidth)} wide bridges to the diagonal neighbours ` +
        `(${result.struts.bridges} in total) and ${result.struts.spokes} spokes at the edge of the array, which hold the grids until release; ` +
        `the removed area extends ${um(profile.waferField.moat)} beyond the array.`,
    );
  }
  parts.push(
    `${w.marks.length} alignment windows (${um(profile.alignmentMarks.window)} square) carry coarse marks, a box-in-box mark and x/y verniers ` +
      `(${profile.alignmentMarks.fine.pitchWafer} / ${profile.alignmentMarks.fine.pitchMask} µm, read in ${um(profile.alignmentMarks.fine.pitchMask - profile.alignmentMarks.fine.pitchWafer)} steps) for aligning layer 2 to layer 1.`,
  );
  if (spec.wafer.frame.labels) {
    const [l1, l2] = labelTexts(spec);
    parts.push(`The ${spec.fabrication === 'photomask' ? 'plates' : 'layers'} are labelled "${l1}" (layer 1) and "${l2}" (layer 2).`);
  }
  parts.push(
    // The bracket stays: users who fabricate differently must adapt the sentence.
    `[Adapt to your process:] Both layers were patterned by ${ROUTE_WORDS[spec.fabrication]} ` +
      `(lift-off of a Ti/Au foil for layer 1, gold electroplating through a thick resist for layer 2) ` +
      `following the fabrication protocol at ${siteUrl}#/protocol?route=${spec.fabrication}` +
      (profile.provisional ? ' (design limits checked against a provisional process profile).' : '.'),
  );
  return parts.join(' ') + '\n';
}

export interface BundleFile {
  name: string;
  data: Uint8Array;
  type: string;
}

export function bundleFiles(spec: DesignSpec, profile: ProcessProfile, result: BuildResult, base: string, colours: LypColours = DEFAULT_LYP_COLOURS): BundleFile[] {
  const enc = new TextEncoder();
  return [
    { name: `${base}.gds`, data: writeGds(result.library), type: 'application/octet-stream' },
    { name: `${base}_grids.csv`, data: enc.encode(manifestCsv(spec, result)), type: 'text/csv' },
    { name: `${base}.json`, data: enc.encode(specJson(spec)), type: 'application/json' },
    { name: `${base}_methods.txt`, data: enc.encode(methodsText(spec, profile, result)), type: 'text/plain' },
    { name: `${base}.lyp`, data: enc.encode(layerPropertiesXml(colours)), type: 'application/xml' },
  ];
}

export function bundleZip(files: BundleFile[]): Uint8Array {
  return makeZip(files.map((f) => ({ name: f.name, data: f.data })));
}


