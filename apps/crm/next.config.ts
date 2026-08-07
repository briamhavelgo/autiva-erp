import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@autiva/ui", "@autiva/database", "@autiva/auth"]
};

export default nextConfig;
