import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'challenge-path-redirect',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const match = req.url?.match(/^\/challenge\/([^/?#]+)/);
          if (match?.[1]) {
            res.statusCode = 302;
            res.setHeader('Location', `/?challenge=${match[1]}`);
            res.end();
            return;
          }
          next();
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          const match = req.url?.match(/^\/challenge\/([^/?#]+)/);
          if (match?.[1]) {
            res.statusCode = 302;
            res.setHeader('Location', `/?challenge=${match[1]}`);
            res.end();
            return;
          }
          next();
        });
      },
    },
  ],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    target: 'es2020',
  },
  server: {
    host: true,
    port: 5173,
  },
});
