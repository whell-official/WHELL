/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    localPatterns: [
      { pathname: "/images/**" },
      { pathname: "/api/media/public/**" },
    ],
  },
};

export default nextConfig;
