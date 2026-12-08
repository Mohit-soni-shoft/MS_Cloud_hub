/** @type {import('next').NextConfig} */
// Static export: "npm run build" writes plain HTML/JS/CSS into frontend/out.
// The FastAPI backend serves those files, so Admin (/) and Client (/portal) run from ONE Render service.
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
};
export default nextConfig;
