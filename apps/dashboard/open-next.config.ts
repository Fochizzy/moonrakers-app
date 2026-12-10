import { defineCloudflareConfig } from "@opennextjs/cloudflare";

const config = defineCloudflareConfig();

const openNextConfig = {
  ...config,
  middleware: {
    external: false,
  },
  cloudflare: {
    ...config.cloudflare,
    dangerousDisableConfigValidation: true,
  },
};

export default openNextConfig;
