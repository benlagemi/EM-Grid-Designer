# EM-Grid-Designer
Design custom EM grids and download fabrication-ready GDS files

## Development

```
npm install
npm test                 # engine unit tests (Vitest)
npm run dev              # website (work in progress)
node scripts/export-gds.ts <spec.json> <out.gds> [--grid-only]
```

`reference/validate/` compares our GDS with the KLayout Ruby reference scripts.

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`: typecheck, unit tests,
build, and deploy to GitHub Pages at https://benlagemi.github.io/EM-Grid-Designer/.
One-time setup in the repository: **Settings → Pages → Source → GitHub Actions**.
