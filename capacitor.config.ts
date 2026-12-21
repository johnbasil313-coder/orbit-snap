import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.orbitsnap.game',
  appName: 'Orbit Snap',
  webDir: 'dist',
  backgroundColor: '#050712',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#050712',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: true,
  },
  ios: {
    backgroundColor: '#050712',
    contentInset: 'never',
    allowsLinkPreview: false,
    scrollEnabled: false,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#050712',
    },
  },
};

export default config;
