import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import ts from 'typescript';

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const rel = specifier.slice(2);
    const basePath = path.resolve(process.cwd(), 'src', rel);
    for (const ext of ['', '.ts', '.tsx', '.js', '.mjs']) {
      const candidate = basePath + ext;
      if (fs.existsSync(candidate)) {
        if (!fs.statSync(candidate).isDirectory()) {
          return nextResolve(pathToFileURL(candidate).href, context);
        }
        for (const indexExt of ['.ts', '.tsx', '.js', '.mjs']) {
          const indexCandidate = path.join(candidate, 'index' + indexExt);
          if (fs.existsSync(indexCandidate) && !fs.statSync(indexCandidate).isDirectory()) {
            return nextResolve(pathToFileURL(indexCandidate).href, context);
          }
        }
      }
    }
  } else if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL) {
    const parentPath = path.dirname(fileURLToPath(context.parentURL));
    const resolvedPath = path.resolve(parentPath, specifier);
    for (const ext of ['', '.ts', '.tsx', '.js', '.mjs']) {
      const candidate = resolvedPath + ext;
      if (fs.existsSync(candidate)) {
        if (!fs.statSync(candidate).isDirectory()) {
          return nextResolve(pathToFileURL(candidate).href, context);
        }
        for (const indexExt of ['.ts', '.tsx', '.js', '.mjs']) {
          const indexCandidate = path.join(candidate, 'index' + indexExt);
          if (fs.existsSync(indexCandidate) && !fs.statSync(indexCandidate).isDirectory()) {
            return nextResolve(pathToFileURL(indexCandidate).href, context);
          }
        }
      }
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith('.module.css')) {
    // Node component tests use local class names in place of Next's scoped names.
    return {
      format: 'module',
      shortCircuit: true,
      source: 'export default new Proxy({}, { get: (_, name) => name });',
    };
  }
  if (url.endsWith('.ts') || url.endsWith('.tsx')) {
    const filePath = fileURLToPath(url);
    const source = fs.readFileSync(filePath, 'utf-8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: filePath,
    });
    return {
      format: 'module',
      shortCircuit: true,
      source: outputText,
    };
  }
  return nextLoad(url, context);
}
