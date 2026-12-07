import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-motion': ['motion'],
          'vendor-math': ['katex'],
          'vendor-ui': ['@radix-ui/react-dialog', '@radix-ui/react-popover', 'lucide-react', 'sonner', 'canvas-confetti'],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.API_PORT || process.env.PORT || 8000}`,
        changeOrigin: true,
      },
    },
  },
});
