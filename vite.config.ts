import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 5191,
        host: '0.0.0.0',
        proxy: {
          '/api': { target: 'http://localhost:3001', changeOrigin: true },
        },
      },
      plugins: [react()],
      define: {
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        rollupOptions: {
          output: {
            manualChunks: {
              'vendor-react': ['react', 'react-dom', 'react-router-dom'],
              'vendor-charts': ['recharts'],
              'vendor-gemini': ['@google/genai'],
              'vendor-icons': ['lucide-react', 'phosphor-react'],
            },
          },
        },
      },
      ssgOptions: {
        script: 'async',
        formatting: 'minify',
      }
    };
});
