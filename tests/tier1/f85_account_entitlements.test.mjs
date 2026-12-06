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
  test('Only saumyaparekh937@gmail.com holds access to theMoment; Hidden Worlds and Theme Gallery are open', () => {
    expect(hasAccountFeatureAccess('saumyaparekh937@gmail.com', 'theMoment')).toBe(true);
    expect(hasAccountFeatureAccess('  SaumyaParekh937@GMAIL.com ', 'theMoment')).toBe(true);

    expect(hasAccountFeatureAccess('another.user@gmail.com', 'theMoment')).toBe(false);
    expect(hasAccountFeatureAccess(null, 'theMoment')).toBe(false);
    expect(hasAccountFeatureAccess(undefined, 'theMoment')).toBe(false);
    expect(hasAccountFeatureAccess('', 'theMoment')).toBe(false);

    expect(hasAccountFeatureAccess(null, 'hiddenWorlds')).toBe(true);
    expect(hasAccountFeatureAccess('another.user@gmail.com', 'cinematicThemeGallery')).toBe(true);
  });

  test('Reactive identity store cleanly reflects theMoment access switches', () => {
    const prev = useIdentity.getState().user;
    try {
      useIdentity.setState({ user: null });
      expect(isFeatureEntitledForCurrentIdentity('theMoment')).toBe(false);
      expect(isFeatureEntitledForCurrentIdentity('hiddenWorlds')).toBe(true);

      useIdentity.setState({ user: { id: 'u2', email: 'guest@example.com' } });
      expect(isFeatureEntitledForCurrentIdentity('theMoment')).toBe(false);

      useIdentity.setState({ user: { id: 'u1', email: 'saumyaparekh937@gmail.com' } });
      expect(isFeatureEntitledForCurrentIdentity('theMoment')).toBe(true);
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

  test('Only saumyaparekh937@gmail.com holds access to vaultLibrary toggle just like theMoment', () => {
    expect(hasAccountFeatureAccess('saumyaparekh937@gmail.com', 'vaultLibrary')).toBe(true);
    expect(hasAccountFeatureAccess('  SaumyaParekh937@GMAIL.com ', 'vaultLibrary')).toBe(true);
    expect(hasAccountFeatureAccess('another.user@gmail.com', 'vaultLibrary')).toBe(false);
    expect(hasAccountFeatureAccess(null, 'vaultLibrary')).toBe(false);

    const prev = useIdentity.getState().user;
    try {
      useIdentity.setState({ user: { id: 'guest', email: 'guest@example.com' } });
      expect(isFeatureEntitledForCurrentIdentity('vaultLibrary')).toBe(false);

      useIdentity.setState({ user: { id: 'owner', email: 'saumyaparekh937@gmail.com' } });
      expect(isFeatureEntitledForCurrentIdentity('vaultLibrary')).toBe(true);
    } finally {
      useIdentity.setState({ user: prev });
    }
  });
});
