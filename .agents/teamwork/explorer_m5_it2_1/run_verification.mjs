import { globalHarness } from '../../../tests/helpers/test-harness.mjs';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

register('../../../tests/helpers/path-loader.mjs', import.meta.url);

const t1Path = path.resolve(process.cwd(), '.agents/teamwork/explorer_m5_it2_1/proposed_f49_f55_video_edit_visualizer.test.mjs');
const t2Path = path.resolve(process.cwd(), '.agents/teamwork/explorer_m5_it2_1/proposed_b49_b55_visualizer_boundaries.test.mjs');

// To execute them while they sit in .agents/teamwork/explorer_m5_it2_1, create temporary symlink/file in tests/ or evaluate them with absolute paths
const t1Code = fs.readFileSync(t1Path, 'utf-8');
const t2Code = fs.readFileSync(t2Path, 'utf-8');

// Replace relative paths with absolute file URLs
const harnessUrl = pathToFileURL(path.resolve(process.cwd(), 'tests/helpers/test-harness.mjs')).href;
const loaderUrl = pathToFileURL(path.resolve(process.cwd(), 'tests/helpers/path-loader.mjs')).href;
const videoEditUrl = pathToFileURL(path.resolve(process.cwd(), 'src/components/visualizer/VideoEditLyrics.tsx')).href;
const cyberpunkUrl = pathToFileURL(path.resolve(process.cwd(), 'src/components/visualizer/CyberpunkLyrics.tsx')).href;
const kineticUrl = pathToFileURL(path.resolve(process.cwd(), 'src/components/visualizer/KineticLyrics.tsx')).href;
const playerStoreUrl = pathToFileURL(path.resolve(process.cwd(), 'src/stores/usePlayerStore.ts')).href;
const puncherUrl = pathToFileURL(path.resolve(process.cwd(), 'src/components/visualizer/keywordPuncher.ts')).href;
const demoTracksUrl = pathToFileURL(path.resolve(process.cwd(), 'src/data/demoTracks.ts')).href;

function transformToAbsolute(code) {
  return code
    .replace("from '../helpers/test-harness.mjs'", `from '${harnessUrl}'`)
    .replace("register('../helpers/path-loader.mjs'", `register('${loaderUrl}'`)
    .replace("import(\n  '../../src/components/visualizer/VideoEditLyrics.tsx'\n)", `import('${videoEditUrl}')`)
    .replace("import(\n  '../../src/components/visualizer/CyberpunkLyrics.tsx'\n)", `import('${cyberpunkUrl}')`)
    .replace("import(\n  '../../src/components/visualizer/KineticLyrics.tsx'\n)", `import('${kineticUrl}')`)
    .replace("import('../../src/components/visualizer/VideoEditLyrics.tsx')", `import('${videoEditUrl}')`)
    .replace("import('../../src/components/visualizer/CyberpunkLyrics.tsx')", `import('${cyberpunkUrl}')`)
    .replace("import('../../src/stores/usePlayerStore.ts')", `import('${playerStoreUrl}')`)
    .replace("import('../../src/components/visualizer/keywordPuncher.ts')", `import('${puncherUrl}')`)
    .replace("import('../../src/data/demoTracks.ts')", `import('${demoTracksUrl}')`);
}

const t1AbsPath = path.resolve(process.cwd(), '.agents/teamwork/explorer_m5_it2_1/temp_abs_t1.mjs');
const t2AbsPath = path.resolve(process.cwd(), '.agents/teamwork/explorer_m5_it2_1/temp_abs_t2.mjs');

fs.writeFileSync(t1AbsPath, transformToAbsolute(t1Code), 'utf-8');
fs.writeFileSync(t2AbsPath, transformToAbsolute(t2Code), 'utf-8');

try {
  await import(pathToFileURL(t1AbsPath).href);
  await import(pathToFileURL(t2AbsPath).href);

  const report = await globalHarness.run();
  console.log('Total Tests:', report.stats.total);
  console.log('Passed:', report.stats.passed);
  console.log('Failed:', report.stats.failed);
  if (report.failures.length > 0) {
    for (const f of report.failures) {
      console.error('FAILED:', f.suite, '->', f.test, 'Error:', f.error.message);
    }
  }
} finally {
  if (fs.existsSync(t1AbsPath)) fs.unlinkSync(t1AbsPath);
  if (fs.existsSync(t2AbsPath)) fs.unlinkSync(t2AbsPath);
}
