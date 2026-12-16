import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  /* /api/source route project ke files padhta hai — unhe serverless bundle me na laao */
  outputFileTracingExcludes: {
    "*": ["**/node_modules/**", "**/.next/**", "**/uploads/**", "**/.git/**", "**/*.log"],
  },
};

initOpenNextCloudflareForDev();

export default nextConfig;
