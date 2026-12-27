// Delivered only after the server verifies the primary owner.
// Marginalia and Afterimage were removed; only INCURSION and WORLDS remain.
import incursionThumbnail from './incursion/thumbnail.webp';
import worldsThumbnail from './worlds/thumbnail.svg';

export const themes = [
  { id: 'incursion', name: 'INCURSION', thumbnail: incursionThumbnail, live: true },
  { id: 'worlds', name: 'WORLDS', thumbnail: worldsThumbnail, asset: 'worlds' },
];

export function mount() {
  return () => {};
}
