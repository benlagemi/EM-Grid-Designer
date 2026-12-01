// Export a design spec to GDS from the command line (same engine as the website).
//
//   node scripts/export-gds.ts <spec.json> <out.gds> [--grid-only]
//
// --grid-only writes the single GRID cell as top cell (for reference/validate).
// Runs on Node >= 23.6 without a build step (built-in TypeScript type stripping).
import { readFileSync, writeFileSync } from 'node:fs';
import { buildDesign, writeGds, SpecError } from '../src/engine/index.ts';
import type { DesignSpec, ProcessProfile } from '../src/engine/index.ts';

const args = process.argv.slice(2);
const gridOnly = args.includes('--grid-only');
const [specPath, outPath] = args.filter((a) => !a.startsWith('--'));
if (!specPath || !outPath) {
  console.error('usage: node scripts/export-gds.ts <spec.json> <out.gds> [--grid-only]');
  process.exit(2);
}

const profile = JSON.parse(readFileSync(new URL('../src/config/process-profile.json', import.meta.url), 'utf8')) as ProcessProfile;
const spec = JSON.parse(readFileSync(specPath, 'utf8')) as DesignSpec;

try {
  const result = buildDesign(spec, profile, { gridOnly });
  const bytes = writeGds(result.library);
  writeFileSync(outPath, bytes);
  const s = result.stats;
  console.log(`${outPath}: ${bytes.length} bytes, top cell ${result.library.top}`);
  console.log(`  windows/grid ${s.windowsPerGrid}, holes/grid ${s.holesPerGrid}, grids ${s.gridCount}`);
  console.log(`  open area ${(100 * s.openAreaFraction).toFixed(1)} % of the disc, ${(100 * s.openAreaFractionInsideRim).toFixed(1)} % inside the rim`);
  if (profile.provisional) console.log('  NOTE: process profile is PROVISIONAL (placeholder limits)');
} catch (e) {
  if (e instanceof SpecError) {
    for (const i of e.issues) console.error(`  ${i.path}: ${i.message}`);
    process.exit(1);
  }
  throw e;
}
