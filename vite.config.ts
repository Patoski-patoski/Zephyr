import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: ['.ngrok-free.app'],
    // host: 'a571-197-210-53-226.ngrok-free.app',
  },
  // server: {
  //   4     allowedHosts: ['.ngrok-free.app'], // Allows ngrok subdomains
  //   5     historyApiFallback: true,
  //   6   },
})