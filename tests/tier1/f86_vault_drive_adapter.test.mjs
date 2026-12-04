import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  assertValidDriveId,
  getVaultRootFolderIds,
  GoogleDriveAdapter,
} from '@/lib/vault/googleDriveAdapter';
import { clearVaultTokenCacheForTests, detectVaultAuthMode } from '@/lib/vault/googleDriveAuth';
import {
  recordMonochromeFailure,
  recordMonochromeSuccess,
  resetCatalogCircuitForTests,
  shouldUseVaultCatalog,
} from '@/lib/vault/catalogCircuit';

suite('Tier 1 (F86): Vault Google Drive Adapter & Auth', () => {
  test('getVaultRootFolderIds supports comma-separated multi-folder IDs', () => {
    const prevMulti = process.env.GOOGLE_DRIVE_VAULT_FOLDER_IDS;
    const prevSingle = process.env.GOOGLE_DRIVE_VAULT_FOLDER_ID;
    try {
      process.env.GOOGLE_DRIVE_VAULT_FOLDER_IDS =
        '1EISn5X5ucM1Wc_j3TkHhgcgC1-StWcUa, 2AbCdEfGhIjKlMnOpQrStUvWxYz12345';
      expect(getVaultRootFolderIds()).toEqual([
        '1EISn5X5ucM1Wc_j3TkHhgcgC1-StWcUa',
        '2AbCdEfGhIjKlMnOpQrStUvWxYz12345',
      ]);
    } finally {
      if (prevMulti === undefined) delete process.env.GOOGLE_DRIVE_VAULT_FOLDER_IDS;
      else process.env.GOOGLE_DRIVE_VAULT_FOLDER_IDS = prevMulti;
      if (prevSingle === undefined) delete process.env.GOOGLE_DRIVE_VAULT_FOLDER_ID;
      else process.env.GOOGLE_DRIVE_VAULT_FOLDER_ID = prevSingle;
    }
  });
  test('assertValidDriveId accepts valid IDs and rejects traversal or injection', () => {
    expect(assertValidDriveId('1EISn5X5ucM1Wc_j3TkHhgcgC1-StWcUa')).toBe(
      '1EISn5X5ucM1Wc_j3TkHhgcgC1-StWcUa'
    );
    let threw = false;
    try {
      assertValidDriveId("../etc/passwd' or '1'='1");
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
  });

  test('detectVaultAuthMode selects oauth2 when OAuth env vars are set', () => {
    const prev = {
      id: process.env.GOOGLE_OAUTH_CLIENT_ID,
      sec: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
      ref: process.env.GOOGLE_OAUTH_REFRESH_TOKEN,
    };
    try {
      process.env.GOOGLE_OAUTH_CLIENT_ID = 'cid';
      process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'csec';
      process.env.GOOGLE_OAUTH_REFRESH_TOKEN = '1//test';
      expect(detectVaultAuthMode()).toBe('oauth2');
    } finally {
      if (prev.id === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_ID;
      else process.env.GOOGLE_OAUTH_CLIENT_ID = prev.id;
      if (prev.sec === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
      else process.env.GOOGLE_OAUTH_CLIENT_SECRET = prev.sec;
      if (prev.ref === undefined) delete process.env.GOOGLE_OAUTH_REFRESH_TOKEN;
      else process.env.GOOGLE_OAUTH_REFRESH_TOKEN = prev.ref;
    }
  });

  test('openStream forwards Range header and retries boundedly on 429', async () => {
    const origFetch = globalThis.fetch;
    const prev = {
      id: process.env.GOOGLE_OAUTH_CLIENT_ID,
      sec: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
      ref: process.env.GOOGLE_OAUTH_REFRESH_TOKEN,
    };
    clearVaultTokenCacheForTests();
    process.env.GOOGLE_OAUTH_CLIENT_ID = 'cid';
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'csec';
    process.env.GOOGLE_OAUTH_REFRESH_TOKEN = '1//test';

    let driveCalls = 0;
    let seenRange = null;
    try {
      globalThis.fetch = async (url, init) => {
        const u = String(url);
        if (u.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'tok-123', expires_in: 3600 }), {
            status: 200,
          });
        }
        driveCalls += 1;
        seenRange = init?.headers?.Range ?? null;
        if (driveCalls === 1) {
          return new Response(null, { status: 429 });
        }
        return new Response('audio-bytes', {
          status: 206,
          headers: { 'Content-Range': 'bytes 0-10/100' },
        });
      };

      const adapter = new GoogleDriveAdapter();
      const res = await adapter.openStream('1EISn5X5ucM1Wc_j3TkHhgcgC1-StWcUa', 'bytes=0-10');
      expect(res.status).toBe(206);
      expect(seenRange).toBe('bytes=0-10');
      expect(driveCalls).toBe(2);
    } finally {
      globalThis.fetch = origFetch;
      clearVaultTokenCacheForTests();
      if (prev.id === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_ID;
      else process.env.GOOGLE_OAUTH_CLIENT_ID = prev.id;
      if (prev.sec === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
      else process.env.GOOGLE_OAUTH_CLIENT_SECRET = prev.sec;
      if (prev.ref === undefined) delete process.env.GOOGLE_OAUTH_REFRESH_TOKEN;
      else process.env.GOOGLE_OAUTH_REFRESH_TOKEN = prev.ref;
    }
  });

  test('catalogCircuit trips to VAULT after 10 failures and resets on success', async () => {
    resetCatalogCircuitForTests();
    const prevForce = process.env.VAULT_FORCE_PRIMARY;
    delete process.env.VAULT_FORCE_PRIMARY;
    try {
      expect(await shouldUseVaultCatalog()).toBe(false);
      for (let i = 1; i <= 9; i++) {
        const res = await recordMonochromeFailure();
        expect(res.tripped).toBe(false);
      }
      const tenth = await recordMonochromeFailure();
      expect(tenth.tripped).toBe(true);
      expect(await shouldUseVaultCatalog()).toBe(true);

      await recordMonochromeSuccess();
      expect(await shouldUseVaultCatalog()).toBe(false);
    } finally {
      resetCatalogCircuitForTests();
      if (prevForce !== undefined) process.env.VAULT_FORCE_PRIMARY = prevForce;
    }
  });
});
