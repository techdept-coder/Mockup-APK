import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sparkproglobal.salonpulse.live',
  appName: 'Spark Pulse Live',
  webDir: 'dist',
  backgroundColor: '#121672',
  // Debug builds otherwise write every plugin result to logcat, and SparkWidget's include the sign-in tokens.
  loggingBehavior: 'none',
  plugins: {
    // The API sends no CORS headers, so the WebView's fetch has to go through native HTTP.
    CapacitorHttp: {
      enabled: true,
    },
    SystemBars: {
      insetsHandling: 'css',
    },
  },
};

export default config;
