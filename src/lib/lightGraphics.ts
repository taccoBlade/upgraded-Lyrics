// Keep the full effects on desktop and higher-memory Android devices.
export function lightGraphics() {
  if (typeof window === 'undefined' || !('GatekeepAndroidPlayback' in window)) return false;
  const native = (window as Window & { gatekeepLightGraphics?: boolean }).gatekeepLightGraphics;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return native ?? (memory !== undefined ? memory <= 2 : navigator.hardwareConcurrency <= 4);
}
