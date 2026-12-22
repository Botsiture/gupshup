import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.botsiture.pixora",
  appName: "Pinclips",
  webDir: "www",
  server: {
    url: "https://pixoraweb.pages.dev",
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
