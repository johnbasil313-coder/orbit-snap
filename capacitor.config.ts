import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fenvano.orbitsnap',
  appName: 'Orbit Snap',
  webDir: 'dist',
  backgroundColor: '#050817',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#050817',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    backgroundColor: '#050817',
    contentInset: 'never',
    allowsLinkPreview: false,
    scrollEnabled: false,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#050817',
    },
  },
};

export default config;
