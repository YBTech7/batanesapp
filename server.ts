import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/app.ts';
import { validateProductionEnvironment } from './server/services/databaseService.ts';
import { getPublicRuntimeConfig } from './server/services/publicService.ts';
import {
  startAutomatedMonitoringScheduler,
  stopAutomatedMonitoringScheduler,
} from './server/services/monitoringService.ts';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrapServer() {
  const publicConfig = getPublicRuntimeConfig();
  const isPublicOnlyDeployment =
    publicConfig.publicMode &&
    !publicConfig.privateAccountPortalEnabled &&
    !publicConfig.adminEnabled;

  if (IS_PROD && !isPublicOnlyDeployment) {
    const envCheck = validateProductionEnvironment();
    if (!envCheck.ok) {
      console.error('[Batanes SkyGuard AI 1.0] Refusing production startup with insecure configuration:');
      for (const err of envCheck.errors) {
        console.error(`  - ${err}`);
      }
      process.exit(1);
    }
  } else if (IS_PROD && isPublicOnlyDeployment) {
    console.log(
      JSON.stringify({
        event: 'public_only_deployment_mode',
        publicMode: true,
        privateAccountPortalEnabled: false,
        adminEnabled: false,
        timestamp: new Date().toISOString(),
      })
    );
  }

  const app = createApiApp();

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        next();
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      JSON.stringify({
        event: 'server_started',
        service: 'Batanes SkyGuard AI 1.0',
        owner: 'Y & B Technology',
        port: PORT,
        env: IS_PROD ? 'production' : 'development',
        timestamp: new Date().toISOString(),
      })
    );
    startAutomatedMonitoringScheduler();
  });

  const shutdown = (signal: string) => {
    console.log(JSON.stringify({ event: 'server_shutdown', signal, timestamp: new Date().toISOString() }));
    stopAutomatedMonitoringScheduler();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrapServer();
