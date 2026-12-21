export interface CapacitorConfigLike {
  appId: string;
  appName: string;
  webDir: string;
  backgroundColor: string;
  server: {
    androidScheme: 'https' | 'http';
  };
  android: {
    backgroundColor: string;
    allowMixedContent: boolean;
    captureInput: boolean;
    webContentsDebuggingEnabled: boolean;
  };
  ios: {
    backgroundColor: string;
    contentInset: 'never' | 'always' | 'automatic';
    allowsLinkPreview: boolean;
    scrollEnabled: boolean;
  };
  plugins: {
    StatusBar: {
      overlaysWebView: boolean;
      style: 'DARK' | 'LIGHT';
      backgroundColor: string;
    };
  };
}

const config: CapacitorConfigLike = {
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
