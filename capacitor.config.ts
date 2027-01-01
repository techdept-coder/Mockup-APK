import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sparkproglobal.salonpulse.live',
  appName: 'Spark Pulse Live',
  webDir: 'dist',
  backgroundColor: '#121672',
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
    },
  },
};

export default config;
