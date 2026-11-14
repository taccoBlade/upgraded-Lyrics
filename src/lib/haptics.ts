/**
 * Lightweight, safe mobile haptic feedback helper
 * Uses navigator.vibrate with graceful fallbacks
 */

export type HapticStyle = 'light' | 'medium' | 'heavy' | 'success' | 'double';

export function triggerHaptic(style: HapticStyle = 'light'): void {
  if (typeof window === 'undefined' || !('vibrate' in navigator)) {
    return;
  }

  try {
    switch (style) {
      case 'light':
        navigator.vibrate(12);
        break;
      case 'medium':
        navigator.vibrate(28);
        break;
      case 'heavy':
        navigator.vibrate(45);
        break;
      case 'success':
        navigator.vibrate([15, 35, 25]);
        break;
      case 'double':
        navigator.vibrate([15, 40, 15]);
        break;
      default:
        navigator.vibrate(12);
    }
  } catch {
    // Ignore devices that block or fail vibration silently
  }
}
