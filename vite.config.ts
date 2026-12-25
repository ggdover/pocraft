import { defineConfig } from 'vite'

// A classic script can load from file:// in both webviews without disabling CORS.
export default defineConfig({
  build: {
    chunkSizeWarningLimit: 800,
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
  },
  plugins: [
    {
      name: 'local-preview',
      apply: 'serve',
      transformIndexHtml(html) {
        return html.replace("connect-src 'none'", "connect-src 'self' ws://127.0.0.1:*")
      },
    },
    {
      name: 'local-shell',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler: (html) =>
          html
            .replace('type="module" crossorigin', 'defer')
            .replace('rel="stylesheet" crossorigin', 'rel="stylesheet"'),
      },
    },
  ],
})
