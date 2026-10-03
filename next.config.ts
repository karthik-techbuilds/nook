import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // "Copy instructions for Claude" reads the format doc at runtime (src/lib/bridge.ts).
  outputFileTracingIncludes: {
    "/*": ["./docs/plan-format.md"],
  },
};

export default nextConfig;
