import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite loads its own .wasm files and must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
