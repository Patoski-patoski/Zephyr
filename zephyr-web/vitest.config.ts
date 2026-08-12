import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    server: {
      deps: {
        // @ledgerhq/errors ships extensionless ESM relative imports ("../helpers")
        // which Node's CJS/ESM interop can't resolve natively; let Vite handle it.
        inline: [/@ledgerhq\//, /@solana\/wallet-adapter-/],
      },
    },
  },
})
