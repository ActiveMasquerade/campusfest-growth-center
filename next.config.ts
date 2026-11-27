import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "libsql"],
  outputFileTracingIncludes: { "/**": ["./data/Attendee_Dataset.xlsx"] },
};

export default nextConfig;
