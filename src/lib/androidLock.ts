// WebView can deliver a transient pause on either side of the screen-off event.
// Retry once per transition, only while the same deck still wants playback.
export class AndroidLock {
  private until = 0;
  private used = false;
  private pending?: () => void;
  private timer?: ReturnType<typeof setTimeout>;

  screenOff() {
    if (!this.until) this.until = Date.now() + 1600;
    this.pending?.();
  }

  screenOn() {
    this.until = 0;
    this.used = false;
    this.pending?.();
  }

  reset() {
    clearTimeout(this.timer);
    this.pending = undefined;
    this.used = false;
    this.until = 0;
  }

  pause(wantsPlay: () => boolean, retry: () => void, accept: () => void) {
    if (this.pending) return;
    const settle = () => {
      clearTimeout(this.timer);
      this.pending = undefined;
      if (!wantsPlay()) return;
      if (this.used || Date.now() > this.until) return accept();
      this.used = true;
      retry();
      // If playback never returns, keep the notification honest.
      this.timer = setTimeout(() => { if (wantsPlay()) accept(); }, 2500);
    };
    if (this.until) return settle();
    this.pending = settle;
    this.timer = setTimeout(settle, 400);
  }
}
