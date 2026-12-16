export function playbackInBackground() {
  return typeof document !== 'undefined' && (document.hidden ||
    Boolean((window as Window & { gatekeepInBackground?: boolean }).gatekeepInBackground));
}
