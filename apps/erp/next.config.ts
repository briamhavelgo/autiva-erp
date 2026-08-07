import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@eltanque/ui", "@eltanque/database", "@eltanque/auth"]
};

export default nextConfig;
