import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  /* Dev preview hosts (VS Code-style tunnels) need access to Next dev resources. */
  allowedDevOrigins: ["*.freebuff.site", "*.e2b.app", "*.agent37.app"],
  /* /api/source route project ke files padhta hai — unhe serverless bundle me na laao */
  outputFileTracingExcludes: {
    "*": ["**/uploads/**", "**/.git/**", "**/*.log"],
  },
};

if (process.env.NODE_ENV === "development") {
  initOpenNextCloudflareForDev();
}

export default nextConfig;
