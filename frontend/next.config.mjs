const repoName = process.env.GITHUB_REPOSITORY?.split("/")[1] || "";
const isUserSite = repoName.endsWith(".github.io");
const basePath = !isUserSite && repoName ? `/${repoName}` : "";

/** @type {import("next").NextConfig} */
const nextConfig = {
  output: "export",
  images: { unoptimized: true },
  basePath,
  assetPrefix: basePath,
};

export default nextConfig;
