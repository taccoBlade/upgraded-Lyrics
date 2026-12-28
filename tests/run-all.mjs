/**
 * VibeSync Unified Test Runner
 * Executes all tests across Tiers 1-4, tracks per-tier metrics, and outputs comprehensive test reports.
 * Usage:
 *   node tests/run-all.mjs
 *   node tests/run-all.mjs --tier=1
 *   node tests/run-all.mjs --tier=2
 *   node tests/run-all.mjs --filter=lyrics
 */

import { globalHarness } from './helpers/test-harness.mjs';
import { register } from 'node:module';

try {
  register('./helpers/path-loader.mjs', import.meta.url);
} catch {
  // Already registered in runner context
}

// Parse command line arguments
const args = process.argv.slice(2);
let tierFilter = null;
let nameFilter = null;

for (const arg of args) {
  if (arg.startsWith('--tier=')) {
    tierFilter = parseInt(arg.split('=')[1], 10);
  } else if (arg.startsWith('--filter=')) {
    nameFilter = arg.split('=')[1];
  }
}

console.log('================================================================');
console.log('           VIBESYNC COMPREHENSIVE 4-TIER TEST HARNESS           ');
console.log('================================================================');
console.log(`Execution Mode: ${tierFilter ? `Tier ${tierFilter} Only` : 'All Tiers (1-4)'}`);
if (nameFilter) console.log(`Filter: "${nameFilter}"`);
console.log('----------------------------------------------------------------\n');

// Load Test Suites dynamically
async function loadSuites() {
  const suitesToLoad = [];

  // Tier 1: Core playback, lyrics, rendering, themes, and authentication
  if (!tierFilter || tierFilter === 1) {
    suitesToLoad.push(
      import('./tier1/f01_f10_playback_engine.test.mjs'),
      import('./tier1/f11_f18_lyrics_sync.test.mjs'),
      import('./tier1/f19_f24_webgl_shader.test.mjs'),
      import('./tier1/f56_f60_nextauth_spotify.test.mjs'),
      import('./tier1/f66_f70_new_themes.test.mjs'),
      import('./tier1/f71_spotify_sync_and_header.test.mjs'),
      import('./tier1/f72_theme_cover_transitions.test.mjs'),
      import('./tier1/f73_typography_engine.test.mjs'),
      import('./tier1/f74_mediasession_player_transport.test.mjs'),
      import('./tier1/f75_sound_lab_dsp.test.mjs'),
      import('./tier1/f76_sync_core_lyric_engine.test.mjs'),
      import('./tier1/f77_migrate_library.test.mjs'),
      import('./tier1/f78_stream_fallback.test.mjs'),
      import('./tier1/f80_drop_outro_everchanging.test.mjs'),
      import('./tier1/f81_mini_oled_moments.test.mjs'),
      import('./tier1/f82_hidden_worlds.test.mjs'),
      import('./tier1/f83_theme_gallery.test.mjs'),
      import('./tier1/f84_dock_layout.test.mjs'),
      import('./tier1/f85_account_entitlements.test.mjs'),
      import('./tier1/f86_nexus_infrastructure.test.mjs'),
      import('./tier1/f86_vault_drive_adapter.test.mjs'),
      import('./tier1/f87_vault_metadata_indexer.test.mjs'),
      import('./tier1/f88_flora_composition.test.mjs'),
      import('./tier1/f89_seasonal_snow_frost.test.mjs'),
      import('./tier1/f90_precise_playback_seeking.test.mjs'),
      import('./tier1/f91_flow_phase1_continuity.test.mjs'),
      import('./tier1/f92_depth_flow_theme.test.mjs'),
      import('./tier1/f93_unsent_theme.test.mjs'),
      import('./tier1/f94_snow_vault_enhancements.test.mjs'),
      import('./tier1/f95_dj_flow_engine.test.mjs'),
      import('./tier1/f96_migrate_matching_platforms.test.mjs'),
      import('./tier1/f97_ui_refinement_and_studio_security.test.mjs'),
      import('./tier1/f98_curated_playlists_and_languages.test.mjs'),
      import('./tier1/f99_sync_artist_no_oled.test.mjs'),
      import('./tier1/f101_official_artwork_and_mediasession.test.mjs'),
      import('./tier1/f102_flow_phase2_queue_context_scheduler.test.mjs'),
      import('./tier1/f103_flow_phase3_analysis_cache_planner.test.mjs'),
      import('./tier1/f104_flow_phase4_advanced_dsp.test.mjs'),
      import('./tier1/f105_flow_phase5_reliability_lyrics_lab_security.test.mjs'),
      import('./tier1/f106_flow_dj_genre_echo_set_ordering.test.mjs'),
      import('./tier1/f107_flow_cinematic_visual_director.test.mjs'),
      import('./tier1/incursion.test.mjs'),
      import('./tier1/vandal.test.mjs'),
      import('./tier1/daastaan.test.mjs'),
      import('./tier1/atlas.test.mjs'),
      import('./tier1/f108_open_bpm_duration_match.test.mjs'),
      import('./tier1/f109_android_living_wallpaper_widget.test.mjs'),
      import('./tier1/f110_dj_theme_response.test.mjs'),
      import('./tier1/f111_dj_impact.test.mjs'),
      import('./tier1/f112_autonomous_mix.test.mjs'),
      import('./tier1/f113_owner_admin_console.test.mjs'),
      import('./tier1/f114_pro_dj_mixing.test.mjs'),
      import('./tier1/f115_cinema.test.mjs')
    );
  }

  // Tier 2: Core boundary and adversarial cases
  if (!tierFilter || tierFilter === 2) {
    suitesToLoad.push(
      import('./tier2/b01_b10_playback_boundaries.test.mjs'),
      import('./tier2/b11_b18_lyrics_boundaries.test.mjs'),
      import('./tier2/b19_b24_shader_boundaries.test.mjs'),
      import('./tier2/b56_b60_nextauth_boundaries.test.mjs'),
      import('./tier2/b56_b60_adversarial_stress.test.mjs'),
      import('./tier2/b61_sound_lab_boundaries.test.mjs'),
    );
  }

  // Tier 3: Cross-Feature Interactions
  if (!tierFilter || tierFilter === 3) {
    suitesToLoad.push(
      import('./tier3/cross_playback_lyrics_sync.test.mjs')
    );
  }

  // Tier 4: Real-World Scenarios
  if (!tierFilter || tierFilter === 4) {
    suitesToLoad.push(
      import('./tier4/scenario_demo_flow.test.mjs'),
      import('./tier4/scenario_spotify_pkce_flow.test.mjs')
    );
  }

  await Promise.all(suitesToLoad);
}

async function main() {
  try {
    await loadSuites();
    const report = await globalHarness.run(nameFilter);

    console.log('\n================================================================');
    console.log('                      TEST EXECUTION REPORT                     ');
    console.log('================================================================');

    const { total, passed, failed, skipped, durationMs } = report.stats;

    console.log(`Total Tests Run:      ${total}`);
    console.log(`Passed:               ${passed} ✔`);
    console.log(`Failed:               ${failed} ✖`);
    console.log(`Skipped:              ${skipped} ⚠`);
    console.log(`Total Duration:       ${durationMs.toFixed(2)} ms`);
    console.log('----------------------------------------------------------------');

    if (failed > 0) {
      console.log('\nFAILURES ENCOUNTERED:');
      report.failures.forEach((f, idx) => {
        console.log(`\n${idx + 1}) [${f.suite}] ${f.test}`);
        console.log(`   Error: ${f.error.message}`);
        if (f.error.stack) {
          const stackLine = f.error.stack.split('\n')[1] || '';
          console.log(`   ${stackLine.trim()}`);
        }
      });
      console.log('\nSTATUS: GATE FAILED ❌');
      process.exit(1);
    } else {
      console.log('\nSTATUS: ALL VERIFICATION GATES PASSED ✅');
      console.log('Comprehensive 4-Tier Test Suite is 100% Green.');
      process.exit(0);
    }
  } catch (err) {
    console.error('Fatal Test Runner Exception:', err);
    process.exit(1);
  }
}

main();
