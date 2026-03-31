import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: "https://d4df-102-91-102-38.ngrok-free.app",
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          // Removed _options as it's not needed at the end
          proxy.on("error", (err) => {
            // Removed _req, _res as they weren't used
            console.log("proxy error", err);
          });
          proxy.on("proxyReq", (_proxyReq, req) => {
            // Kept _proxyReq as a placeholder to get to 'req'
            console.log("Sending Request:", req.method, req.url);
          });
          proxy.on("proxyRes", (proxyRes, req) => {
            // Removed _res
            console.log("Received Response:", proxyRes.statusCode, req.url);
          });
        },
      },
    },
  },
});
