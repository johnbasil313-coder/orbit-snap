export interface NativeLifecycleHandlers {
  onBackground: () => void;
  onForeground: () => void;
  onDeepLink: (url: string) => void;
  onBackButton: () => boolean; // returns true if handled in-app, false to minimize/exit
}

interface CapacitorPluginHandle {
  remove: () => Promise<void>;
}

interface CapacitorAppPlugin {
  addListener: (
    eventName: string,
    listenerFunc: (data: Record<string, unknown>) => void
  ) => Promise<CapacitorPluginHandle>;
  getLaunchUrl?: () => Promise<{ url?: string } | undefined>;
  minimizeApp?: () => Promise<void>;
}

interface CapacitorStatusBarPlugin {
  setStyle?: (opts: { style: 'DARK' | 'LIGHT' }) => Promise<void>;
  setOverlaysWebView?: (opts: { overlay: boolean }) => Promise<void>;
  hide?: () => Promise<void>;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      App?: CapacitorAppPlugin;
      StatusBar?: CapacitorStatusBarPlugin;
    };
  };
}

function getCapacitor(): CapacitorWindow['Capacitor'] | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as CapacitorWindow).Capacitor;
}

/**
 * Wires Capacitor native Android/iOS runtime capabilities via Capacitor's native bridge:
 * - Immersive fullscreen status bar hiding
 * - App background/foreground pause & resume
 * - Native deep-link routing (orbitsnap://challenge/... & HTTPS App Links)
 * - Hardware back button handling on Android
 */
export function initNativeBridge(handlers: NativeLifecycleHandlers): () => void {
  const cleanups: (() => void)[] = [];
  const cap = getCapacitor();

  if (!cap?.isNativePlatform?.()) {
    return () => {};
  }

  const statusBar = cap.Plugins?.StatusBar;
  const app = cap.Plugins?.App;

  // Immersive fullscreen: hide status bar and use dark translucent overlay if revealed by swipe
  void statusBar?.setStyle?.({ style: 'DARK' })?.catch(() => {});
  void statusBar?.setOverlaysWebView?.({ overlay: true })?.catch(() => {});
  void statusBar?.hide?.()?.catch(() => {});

  if (app) {
    // Backgrounding / phone calls / app switcher lifecycle
    const statePromise = app.addListener('appStateChange', (data) => {
      if (data.isActive === true) {
        void statusBar?.hide?.()?.catch(() => {});
        handlers.onForeground();
      } else {
        handlers.onBackground();
      }
    });
    cleanups.push(() => {
      void statePromise.then((h) => h.remove()).catch(() => {});
    });

    // Native deep link incoming while app is running
    const urlPromise = app.addListener('appUrlOpen', (data) => {
      if (typeof data.url === 'string' && data.url) {
        handlers.onDeepLink(data.url);
      }
    });
    cleanups.push(() => {
      void urlPromise.then((h) => h.remove()).catch(() => {});
    });

    // Cold-start launch URL
    void app
      .getLaunchUrl?.()
      .then((launch) => {
        if (launch?.url) handlers.onDeepLink(launch.url);
      })
      .catch(() => {});

    // Android hardware back button
    const backPromise = app.addListener('backButton', () => {
      const handled = handlers.onBackButton();
      if (!handled) {
        void app.minimizeApp?.()?.catch(() => {});
      }
    });
    cleanups.push(() => {
      void backPromise.then((h) => h.remove()).catch(() => {});
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}

export function isNativeApp(): boolean {
  return Boolean(getCapacitor()?.isNativePlatform?.());
}
