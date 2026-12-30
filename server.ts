import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type IRouter } from 'express';
import cors from 'cors';

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  const eqPrefix = `${flag}=`;
  const match = process.argv.find((arg) => arg.startsWith(eqPrefix));
  return match ? match.slice(eqPrefix.length) : undefined;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(getArg('--port') ?? process.env['PORT']) || 3000;
const host = getArg('--host') ?? '0.0.0.0';
const isProduction = process.env['NODE_ENV'] === 'production';
const clientRoot = path.resolve(__dirname, 'artifacts/atelier-couture');
const distDir = path.resolve(clientRoot, 'dist/public');

const app = express();
app.set('trust proxy', 1);

const allowedOrigins = process.env['ALLOWED_ORIGINS']
  ? process.env['ALLOWED_ORIGINS'].split(',').map((o) => o.trim()).filter(Boolean)
  : null;

if (allowedOrigins && allowedOrigins.length > 0) {
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origine non autorisée'));
        }
      },
      credentials: true,
    }),
  );
}

// Fast health endpoint available immediately on port bind
app.get('/api/healthz', (_req, res) => {
  res.json({ status: 'ok' });
});

// Allow slightly larger payload only on portfolio upload endpoint (validated server-side)
app.use('/api/portfolio', express.json({ limit: '5mb' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Warm API router (DB + Firebase Admin) and Vite dev middleware in parallel right
// after the HTTP port is bound so cold container starts answer health checks fast.
let routerPromise: Promise<IRouter> | null = null;
function getRouter(): Promise<IRouter> {
  if (!routerPromise) {
    routerPromise = import('./src/routes/atelier.ts').then((mod) => mod.default);
    routerPromise.catch((err) => {
      console.error('Failed to load API router:', err);
      process.exit(1);
    });
  }
  return routerPromise;
}

app.use('/api', (req, res, next) => {
  getRouter()
    .then((router) => router(req, res, next))
    .catch(next);
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Point d’accès introuvable.' });
});

type ViteServer = Awaited<ReturnType<(typeof import('vite'))['createServer']>>;
let vitePromise: Promise<ViteServer> | null = null;
function getVite(): Promise<ViteServer> {
  if (!vitePromise) {
    vitePromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        configFile: path.resolve(clientRoot, 'vite.config.ts'),
        server: {
          middlewareMode: true,
          allowedHosts: true,
          hmr: false,
          ws: false,
        },
        appType: 'spa',
      }),
    );
    vitePromise.catch((err) => {
      console.error('Failed to initialize Vite dev server:', err);
      process.exit(1);
    });
  }
  return vitePromise;
}

if (!isProduction) {
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    getVite()
      .then((vite) => vite.middlewares(req, res, next))
      .catch(next);
  });
} else {
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api') || req.method !== 'GET') {
        return next();
      }
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    console.warn('Client build directory not found:', distDir);
  }
}

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Une erreur serveur est survenue.' });
});

app.listen(port, host, (err) => {
  if (err) {
    console.error('Error listening on port:', err);
    process.exit(1);
  }
  console.log(`Atelier Couture server listening on ${host}:${port} (${isProduction ? 'production' : 'development'})`);
  // Yield briefly so initial readiness probes complete instantly, then pre-warm in parallel.
  setTimeout(() => {
    void getRouter();
    if (!isProduction) {
      void getVite();
    }
  }, 250);
});
