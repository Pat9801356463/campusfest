import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // contracts/*.yaml and data/seed/*.json are read at runtime with fs; make sure they ship.
  outputFileTracingIncludes: { "/**": ["./contracts/**", "./data/seed/**"] },
  serverExternalPackages: ["postgres"],
};
export default nextConfig;
