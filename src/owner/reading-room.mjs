// Delivered only after the server verifies the primary owner.
// Marginalia and Afterimage were removed; only INCURSION, EGYPT and DAASTAAN remain.
import incursionThumbnail from './incursion/thumbnail.webp';
import worldsThumbnail from './worlds/thumbnail.svg';
import daastaanThumbnail from './daastaan/thumbnail.webp';

export const themes = [
  { id: 'incursion', name: 'INCURSION', thumbnail: incursionThumbnail, live: true },
  { id: 'worlds', name: 'EGYPT', thumbnail: worldsThumbnail, asset: 'worlds' },
  { id: 'daastaan', name: 'DAASTAAN', thumbnail: daastaanThumbnail, asset: 'daastaan' },
];

export function mount() {
  return () => {};
}
