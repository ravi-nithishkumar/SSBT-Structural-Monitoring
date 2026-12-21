import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ command }) => ({
  // Use '/' during local dev (http://localhost:5173/) and the GitHub Pages subpath
  // '/SSBT-Structural-Monitoring/' for production builds so nested routes like
  // /login, /signup, /forgot-password, /reset-password, and /auth/callback always
  // load /SSBT-Structural-Monitoring/assets/* without 404 errors.
  base: command === 'serve' ? '/' : (process.env.VITE_BASE_PATH || '/SSBT-Structural-Monitoring/'),
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
}))
