/**
 * Phase 2 verification script: loads .env.local and checks read-only access
 * to GOOGLE_DRIVE_VAULT_FOLDER_ID without printing any credentials.
 */
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';

register('../tests/helpers/path-loader.mjs', import.meta.url);
const { GoogleDriveAdapter } = await import('../src/lib/vault/googleDriveAdapter.ts');

const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

const adapter = new GoogleDriveAdapter();
const result = await adapter.verifyAccess();
const startToken = await adapter.getChangesStartToken();
console.log(JSON.stringify({ ...result, changesStartTokenPresent: Boolean(startToken) }, null, 2));
