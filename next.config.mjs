/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['pg'],
  eslint: { ignoreDuringBuilds: true },
  // Thumbnails come from many CDNs (TikTok, fbcdn), so plain <img> tags are used instead of next/image.
};

export default nextConfig;
