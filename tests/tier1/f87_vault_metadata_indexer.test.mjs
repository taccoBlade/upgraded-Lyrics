import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  detectAudioFormat,
  detectRecordingVersion,
  extractFeaturedArtists,
  parseAudioMetadataFromBytes,
} from '@/lib/vault/audioMetadata';

function buildMinimalId3v2(title, artist, album) {
  const frame = (id, text) => {
    const payload = Buffer.concat([Buffer.from([3]), Buffer.from(text, 'utf8')]);
    const hdr = Buffer.alloc(10);
    hdr.write(id, 0, 4, 'ascii');
    hdr.writeUInt32BE(payload.length, 4);
    return Buffer.concat([hdr, payload]);
  };
  const body = Buffer.concat([frame('TIT2', title), frame('TPE1', artist), frame('TALB', album)]);
  const header = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, body.length & 0x7f]);
  return Buffer.concat([header, body]);
}

suite('Tier 1 (F87): Vault Audio Metadata Parser', () => {
  test('detectAudioFormat and recording version classification', () => {
    expect(detectAudioFormat('01 - Hello.m4a')).toBe('m4a');
    expect(detectAudioFormat('track.flac')).toBe('flac');
    expect(detectRecordingVersion('Set Fire to the Rain (Acoustic)')).toBe('acoustic');
    expect(detectRecordingVersion('Skyfall (Live at Royal Albert Hall)')).toBe('live');
    expect(detectRecordingVersion('Rolling in the Deep (Remix)')).toBe('remix');
    expect(detectRecordingVersion('Someone Like You')).toBe('original');
  });

  test('extractFeaturedArtists parses feat/ft/featuring', () => {
    expect(extractFeaturedArtists('Starboy (feat. Daft Punk)')).toEqual(['Daft Punk']);
    expect(extractFeaturedArtists('Creepin (ft. The Weeknd & 21 Savage)')).toEqual([
      'The Weeknd',
      '21 Savage',
    ]);
  });

  test('parseAudioMetadataFromBytes reads ID3v2 tags and falls back cleanly', () => {
    const mp3 = buildMinimalId3v2('Easy On Me', 'Adele', '30');
    const parsed = parseAudioMetadataFromBytes(mp3, {
      fileName: '01 - Easy On Me.mp3',
      folderArtistHint: 'Adele',
      sizeBytes: 5_000_000,
    });
    expect(parsed.title).toBe('Easy On Me');
    expect(parsed.artist).toBe('Adele');
    expect(parsed.album).toBe('30');
    expect(parsed.metadataConfidence).toBe(0.95);

    const empty = parseAudioMetadataFromBytes(new Uint8Array(16), {
      fileName: '04 - Rumour Has It.m4a',
      folderArtistHint: 'Adele',
    });
    expect(empty.title).toBe('Rumour Has It');
    expect(empty.artist).toBe('Adele');
    expect(empty.metadataConfidence).toBe(0.6);

    const artistInName = parseAudioMetadataFromBytes(new Uint8Array(16), {
      fileName: 'Affection_-_Cigarettes_After_Sex.m4a',
      folderArtistHint: 'Cigarettes After Sex',
    });
    expect(artistInName.title).toBe('Affection');
    expect(artistInName.artist).toBe('Cigarettes After Sex');

    const rootFile = parseAudioMetadataFromBytes(new Uint8Array(16), {
      fileName: 'Adele_-_Rolling_in_the_Deep_Official_Music_Video.m4a',
    });
    expect(rootFile.artist).toBe('Adele');
    expect(rootFile.title).toBe('Rolling in the Deep');
  });
});
