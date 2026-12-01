import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { initSchema, seedBaselineInfrastructure, UPLOAD_DIR } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';

async function startServer() {
  initSchema();
  seedBaselineInfrastructure();

  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true, limit: '4mb' }));

  // Serve validated user-uploaded imagery safely
  app.use('/uploads', express.static(UPLOAD_DIR));

  // Mount RESQAI API router
  app.use('/api', createApiRouter());

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RESQAI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RESQAI server:', err);
  process.exit(1);
});
