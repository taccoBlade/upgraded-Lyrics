import { build } from 'esbuild';

// Keep code, previews and terrain out of public/ and anonymous Next chunks.
// Only the catalog loads at sign-in. The live renderer loads on selection.
export async function buildOwnerThemes(outdir = 'src/owner/generated') {
  return build({
    entryPoints: {
      themes: 'src/owner/reading-room.mjs',
      live: 'src/owner/incursion/stage.ts',
      studio: 'src/owner/take.ts',
    },
    outdir,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    loader: { '.webp': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"' },
  });
}
