import type { NextConfig } from "next";

// The dev script runs Next on Bun (bun --bun): on Node 27 alpha `next dev` answers 500 to every page,
// because request headers there have no prototype and Next calls headers.hasOwnProperty.
const nextConfig: NextConfig = {
  // Part 2 drops this for the hosted practice server; tests find pages only through test/built.ts.
  output: "export",
  // shiki is on Next's list of packages kept outside the server bundle; Bun's node_modules layout cannot
  // resolve the renamed import that makes, so `next dev` failed. Bundling it is fine: it only runs at build.
  transpilePackages: ["@kreta-docs/server", "shiki"],
  // Without these two, `next dev` writes an AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
