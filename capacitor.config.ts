import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.byfalguni.hisaab",
  appName: "Hisaab",
  webDir: "out",
  server: {
    androidScheme: "https",
    iosScheme: "capacitor",
  },
  plugins: {
    SystemBars: {
      insetsHandling: "native",
    },
    StatusBar: {
      overlaysWebView: false,
      style: "DEFAULT",
    },
  },
};

export default config;