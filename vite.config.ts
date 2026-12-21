import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { instaboxWsBridge } from './src/server/ws-bridge.ts'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // The server holds the instabox sign-in, so it listens on this computer only.
  server: { host: 'localhost' },
  preview: { host: 'localhost' },
  plugins: [tailwindcss(), tanstackStart(), viteReact(), instaboxWsBridge()],
})
