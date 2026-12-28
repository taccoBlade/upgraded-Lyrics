import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { build } from 'esbuild';

// Tiny esbuild plugin to scope *.module.css cleanly inside a private owner bundle
// and inject styles via globalThis[stylesGlobal] when mounted.
function scopedCssModulesPlugin(stylesGlobal = '__gkOwnerWorldsStyles') {
  return {
    name: `owner-scoped-css-modules-${stylesGlobal}`,
    setup(builder) {
      builder.onLoad({ filter: /\.module\.css$/ }, async (args) => {
        const raw = await fs.readFile(args.path, 'utf8');
        const hash = crypto.createHash('sha1').update(args.path).digest('hex').slice(0, 6);
        const mapping = {};
        const scoped = raw.replace(/\/\*[\s\S]*?\*\/|\.([a-zA-Z_][a-zA-Z0-9_-]*)(?![^{}]*\})/g, (match, cls) => {
          // Leave CSS comments untouched so prose like "e.g." is never rewritten or mapped.
          if (!cls) return match;
          const out = `ow_${hash}_${cls}`;
          mapping[cls] = out;
          return `.${out}`;
        });
        const contents = `
          const styles = (globalThis.${stylesGlobal} ??= []);
          const css = ${JSON.stringify(scoped)};
          if (!styles.includes(css)) styles.push(css);
          export default ${JSON.stringify(mapping)};
        `;
        return { contents, loader: 'js' };
      });
    },
  };
}

// Host-shim plugin so private owner themes reuse Gatekeep's live React, store, FrameBus & hooks
// without duplicating React inside a blob: ESM or leaking code to public chunks.
function ownerWorldsHostShimPlugin(hostGlobal = '__gkOwnerWorlds', extraShims = {}) {
  const g = `globalThis.${hostGlobal}`;
  const shims = {
    react: `
      const api = () => ${g}.React;
      const R = new Proxy({}, { get: (_, k) => api()[k] });
      export default R;
      export const createElement = (...a) => api().createElement(...a);
      export const Fragment = Symbol.for('react.fragment');
      export const useState = (...a) => api().useState(...a);
      export const useEffect = (...a) => api().useEffect(...a);
      export const useLayoutEffect = (...a) => api().useLayoutEffect(...a);
      export const useMemo = (...a) => api().useMemo(...a);
      export const useRef = (...a) => api().useRef(...a);
      export const useCallback = (...a) => api().useCallback(...a);
    `,
    'react/jsx-runtime': `
      const api = () => ${g}.React;
      export const Fragment = Symbol.for('react.fragment');
      export function jsx(type, props, key) {
        const next = key !== undefined ? { ...props, key } : props;
        return api().createElement(type === Fragment ? api().Fragment : type, next);
      }
      export const jsxs = jsx;
      export const jsxDEV = jsx;
    `,
    zustand: `
      export const create = (...a) => ${g}.createZustand(...a);
    `,
    'framer-motion': `
      export const useReducedMotion = () => ${g}.useReducedMotion();
    `,
    '@/stores/usePlayerStore': `
      export const usePlayerStore = Object.assign(
        (...a) => ${g}.usePlayerStore(...a),
        {
          getState: () => ${g}.usePlayerStore.getState(),
          subscribe: (...a) => ${g}.usePlayerStore.subscribe(...a),
        }
      );
    `,
    '@/lib/lightGraphics': `
      export const useLiteMode = () => ${g}.useLiteMode();
    `,
    '@/hooks/useThemeLifecycle': `
      export const useThemeLifecycle = (...a) => ${g}.useThemeLifecycle(...a);
    `,
    '@/lib/wordSyncEngine': `
      export const computeLineWordTimings = (...a) => ${g}.computeLineWordTimings(...a);
      export const resolveWordSyncState = (...a) => ${g}.resolveWordSyncState(...a);
    `,
    '@/components/visualizer/ThemeTransitionOrchestrator': `
      export const subscribeFlowVisualFrame = (...a) => ${g}.subscribeFlowVisualFrame(...a);
      export const useThemeTransition = (...a) => ${g}.useThemeTransition(...a);
    `,
    ...extraShims,
  };
  return {
    name: `owner-host-shims-${hostGlobal}`,
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, (args) => {
        if (Object.prototype.hasOwnProperty.call(shims, args.path)) {
          return { path: args.path, namespace: 'gk-shim' };
        }
        return null;
      });
      builder.onLoad({ filter: /.*/, namespace: 'gk-shim' }, (args) => ({
        contents: shims[args.path],
        loader: 'js',
      }));
    },
  };
}

// Keep code, previews and plates out of public/ and anonymous Next chunks.
// Only the catalog loads at sign-in. Each live renderer loads strictly on selection.
export async function buildOwnerThemes(outdir = 'src/owner/generated') {
  const shared = {
    outdir,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    loader: { '.webp': 'dataurl', '.jpg': 'dataurl', '.svg': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"' },
  };
  await build({
    ...shared,
    entryPoints: {
      themes: 'src/owner/reading-room.mjs',
      live: 'src/owner/incursion/stage.ts',
      studio: 'src/owner/take.ts',
    },
  });
  await build({
    ...shared,
    jsx: 'automatic',
    entryPoints: {
      worlds: path.join('src/owner/worlds/entry.tsx'),
    },
    plugins: [ownerWorldsHostShimPlugin(), scopedCssModulesPlugin()],
  });
  await build({
    ...shared,
    jsx: 'automatic',
    entryPoints: {
      daastaan: path.join('src/owner/daastaan/entry.tsx'),
    },
    plugins: [
      ownerWorldsHostShimPlugin('__gkOwnerDaastaan', {
        '@/engine/moments': `
          export const runTrackMomentAnalysis = (...a) => globalThis.__gkOwnerDaastaan.runTrackMomentAnalysis(...a);
        `,
        '@/engine/hiddenWorlds': `
          export const resolveHiddenWorldScene = (...a) => globalThis.__gkOwnerDaastaan.resolveHiddenWorldScene(...a);
        `,
      }),
      scopedCssModulesPlugin('__gkOwnerDaastaanStyles'),
    ],
  });
}
