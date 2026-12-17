/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  output: "export", // static site: no server, no keys
  // packages/core ships TypeScript source with ESM ".js" import specifiers.
  transpilePackages: ["@trueaddress/core"],
  webpack(config) {
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};
