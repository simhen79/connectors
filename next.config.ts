import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `pg` reaches for the optional native `pg-native` binding at require time.
  // Bundling it can turn that optional dependency into a hard build-time
  // resolution error, so leave it as a plain Node import on the server.
  serverExternalPackages: ["pg"],
};

export default nextConfig;
