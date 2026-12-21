import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "in.rupeshhh.todoreminder",
  appName: "To Do Reminder",
  webDir: "out",
  android: {
    allowMixedContent: false,
    backgroundColor: "#1e1e1e",
  },
  server: {
    androidScheme: "https",
  },
};

export default config;
