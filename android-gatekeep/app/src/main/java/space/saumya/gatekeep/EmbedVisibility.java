package space.saumya.gatekeep;

final class EmbedVisibility {
    private EmbedVisibility() {}

    // Scoped to the cross-origin player. Gatekeep itself still receives normal lifecycle events.
    static final String SCRIPT = """
            (() => {
              if (window === window.top || !location.pathname.startsWith('/embed/')) return;
              Object.defineProperties(document, {
                hidden: { get: () => false, configurable: true },
                visibilityState: { get: () => 'visible', configurable: true },
                webkitHidden: { get: () => false, configurable: true },
                webkitVisibilityState: { get: () => 'visible', configurable: true }
              });
              for (const event of ['visibilitychange', 'webkitvisibilitychange']) {
                window.addEventListener(event, change => change.stopImmediatePropagation(), true);
              }
            })();
            """;
}
