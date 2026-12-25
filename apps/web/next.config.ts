import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // The container image runs the traced standalone server; `next start` uses the regular output.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  typedRoutes: true,
};

export default nextConfig;
