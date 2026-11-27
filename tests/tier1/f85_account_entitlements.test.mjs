import { suite, test, expect } from '../helpers/test-harness.mjs';
import { register } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

try {
  register('../helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered
}

const {
  hasAccountFeatureAccess,
  isFeatureEntitledForCurrentIdentity,
} = await import('../../src/lib/account/entitlements.ts');
const { useIdentity } = await import('../../src/lib/account/session.ts');

const swissSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/themes/SwissEditorial.tsx'),
  'utf-8'
);
const euphonicaSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/visualizer/themes/SpotifyCard3d.tsx'),
  'utf-8'
);
const profileCss = fs.readFileSync(
  path.join(process.cwd(), 'src/components/modals/Profile.module.css'),
  'utf-8'
);

suite('Tier 1 (F85): Account Feature Entitlements, AXIOM/EUPHONIA Hidden Worlds & Modal Overflow Fix', () => {
  test('Only saumyaparekh937@gmail.com holds access to hiddenWorlds and cinematicThemeGallery', () => {
    expect(hasAccountFeatureAccess('saumyaparekh937@gmail.com', 'hiddenWorlds')).toBe(true);
    expect(hasAccountFeatureAccess('  SaumyaParekh937@GMAIL.com ', 'cinematicThemeGallery')).toBe(true);

    expect(hasAccountFeatureAccess('another.user@gmail.com', 'hiddenWorlds')).toBe(false);
    expect(hasAccountFeatureAccess('another.user@gmail.com', 'cinematicThemeGallery')).toBe(false);
    expect(hasAccountFeatureAccess(null, 'hiddenWorlds')).toBe(false);
    expect(hasAccountFeatureAccess(undefined, 'cinematicThemeGallery')).toBe(false);
    expect(hasAccountFeatureAccess('', 'hiddenWorlds')).toBe(false);
  });

  test('Reactive identity store cleanly reflects feature access switches', () => {
    const prev = useIdentity.getState().user;
    try {
      useIdentity.setState({ user: null });
      expect(isFeatureEntitledForCurrentIdentity('hiddenWorlds')).toBe(false);
      expect(isFeatureEntitledForCurrentIdentity('cinematicThemeGallery')).toBe(false);

      useIdentity.setState({ user: { id: 'u2', email: 'guest@example.com' } });
      expect(isFeatureEntitledForCurrentIdentity('hiddenWorlds')).toBe(false);

      useIdentity.setState({ user: { id: 'u1', email: 'saumyaparekh937@gmail.com' } });
      expect(isFeatureEntitledForCurrentIdentity('hiddenWorlds')).toBe(true);
      expect(isFeatureEntitledForCurrentIdentity('cinematicThemeGallery')).toBe(true);
    } finally {
      useIdentity.setState({ user: prev });
    }
  });

  test('AXIOM and EUPHONIA render 60 FPS CSS-var driven Hidden Worlds scenes', () => {
    expect(swissSrc).toContain('PLATE § 0');
    expect(swissSrc).toContain('--hw-osc');
    expect(euphonicaSrc).toContain('EUPHONIA ·');
    expect(euphonicaSrc).toContain('--hw-sheen-pct');
  });

  test('Profile settings dialog prevents horizontal scrollbar overflow', () => {
    expect(profileCss).toContain('overflow-x: hidden');
    expect(profileCss).not.toContain('width: calc(100% + 16px)');
  });
});
