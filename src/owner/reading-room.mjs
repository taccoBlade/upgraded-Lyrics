// Delivered only after the server verifies the primary owner. Paper themes (Marginalia, Afterimage) were retired.
import incursionThumbnail from './incursion/thumbnail.webp';

export const themes = [
  { id: 'incursion', name: 'INCURSION', thumbnail: incursionThumbnail, live: true },
];

export function mount() {
  return () => {};
}
