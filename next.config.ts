import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Photos are shrunk in the browser first; this leaves room for the largest.
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;

// Gives `next dev` access to the local D1 and R2 bindings.
if (process.env.NODE_ENV === "development") {
  void initOpenNextCloudflareForDev();
}
