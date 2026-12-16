import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  /* /api/source route project ke files padhta hai — unhe serverless bundle me na laao */
  outputFileTracingExcludes: {
    "*": ["**/.next/**", "**/uploads/**", "**/.git/**", "**/*.log"],
  },
};

if (process.env.NODE_ENV === "development") {
  initOpenNextCloudflareForDev();
}

export default nextConfig;
