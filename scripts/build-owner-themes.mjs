import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { build } from 'esbuild';

// Tiny esbuild plugin to scope *.module.css cleanly inside the private owner bundle
// and inject styles via globalThis.__gkOwnerWorldsStyles when mounted.
function scopedCssModulesPlugin() {
  return {
    name: 'owner-scoped-css-modules',
    setup(builder) {
      builder.onLoad({ filter: /\.module\.css$/ }, async (args) => {
        const raw = await fs.readFile(args.path, 'utf8');
        const hash = crypto.createHash('sha1').update(args.path).digest('hex').slice(0, 6);
        const mapping = {};
        const scoped = raw.replace(/\.([a-zA-Z_][a-zA-Z0-9_-]*)(?![^{}]*\})/g, (match, cls) => {
          // Avoid rewriting decimal numbers or keyframes
          const key = cls;
          const out = `ow_${hash}_${cls}`;
          mapping[key] = out;
          return `.${out}`;
        });
        const contents = `
          const styles = (globalThis.__gkOwnerWorldsStyles ??= []);
          const css = ${JSON.stringify(scoped)};
          if (!styles.includes(css)) styles.push(css);
          export default ${JSON.stringify(mapping)};
        `;
        return { contents, loader: 'js' };
      });
    },
  };
}

// Host-shim plugin so WORLDS reuses Gatekeep's live React, store, FrameBus & hooks
// without duplicating React inside a blob: ESM or leaking code to public chunks.
function ownerWorldsHostShimPlugin() {
  const shims = {
    react: `
      const api = () => globalThis.__gkOwnerWorlds.React;
      const R = new Proxy({}, { get: (_, k) => api()[k] });
      export default R;
      export const createElement = (...a) => api().createElement(...a);
      export const Fragment = Symbol.for('react.fragment');
      export const useState = (...a) => api().useState(...a);
      export const useEffect = (...a) => api().useEffect(...a);
      export const useMemo = (...a) => api().useMemo(...a);
      export const useRef = (...a) => api().useRef(...a);
      export const useCallback = (...a) => api().useCallback(...a);
    `,
    'react/jsx-runtime': `
      const api = () => globalThis.__gkOwnerWorlds.React;
      export const Fragment = Symbol.for('react.fragment');
      export function jsx(type, props, key) {
        const next = key !== undefined ? { ...props, key } : props;
        return api().createElement(type === Fragment ? api().Fragment : type, next);
      }
      export const jsxs = jsx;
      export const jsxDEV = jsx;
    `,
    zustand: `
      export const create = (...a) => globalThis.__gkOwnerWorlds.createZustand(...a);
    `,
    'framer-motion': `
      export const useReducedMotion = () => globalThis.__gkOwnerWorlds.useReducedMotion();
    `,
    '@/stores/usePlayerStore': `
      export const usePlayerStore = (...a) => globalThis.__gkOwnerWorlds.usePlayerStore(...a);
    `,
    '@/lib/lightGraphics': `
      export const useLiteMode = () => globalThis.__gkOwnerWorlds.useLiteMode();
    `,
    '@/hooks/useThemeLifecycle': `
      export const useThemeLifecycle = (...a) => globalThis.__gkOwnerWorlds.useThemeLifecycle(...a);
    `,
    '@/lib/wordSyncEngine': `
      export const computeLineWordTimings = (...a) => globalThis.__gkOwnerWorlds.computeLineWordTimings(...a);
      export const resolveWordSyncState = (...a) => globalThis.__gkOwnerWorlds.resolveWordSyncState(...a);
    `,
    '@/components/visualizer/ThemeTransitionOrchestrator': `
      export const subscribeFlowVisualFrame = (...a) => globalThis.__gkOwnerWorlds.subscribeFlowVisualFrame(...a);
      export const useThemeTransition = (...a) => globalThis.__gkOwnerWorlds.useThemeTransition(...a);
    `,
  };
  return {
    name: 'owner-worlds-host-shims',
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
}
