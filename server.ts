import 'dotenv/config';
import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  getAIHubStatus,
  runMultiAIHub,
  runSingleGeminiDirector,
} from './server/aiHubRoutes';
import {
  cancelHordeArtJob,
  checkHordeArtJobStatus,
  generateBuiltInAIArt,
  getBuiltInAIArtModels,
} from './server/aiArtRoutes';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

let port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
let host = '0.0.0.0';

// Parse command-line arguments (--port <num>, --host <str>)
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i] === '--port' && process.argv[i + 1]) {
    const parsed = parseInt(process.argv[i + 1], 10);
    if (!isNaN(parsed)) port = parsed;
    i++;
  } else if (process.argv[i] === '--host' && process.argv[i + 1]) {
    host = process.argv[i + 1];
    i++;
  }
}

app.use(express.json({ limit: '10mb' }));

// Multi-AI Plugin Hub status (returns booleans only, never credentials)
app.get('/api/ai/hub/status', (_req: Request, res: Response) => {
  res.json(getAIHubStatus());
});

// Multi-AI Plugin Hub simultaneous runner (Gemini + ChatGPT + Claude in parallel)
app.post('/api/ai/hub/run', async (req: Request, res: Response) => {
  try {
    const outcome = await runMultiAIHub(req.body);
    if (!outcome.ok) {
      return res.status(outcome.status).json({ error: outcome.error });
    }
    return res.json(outcome.data);
  } catch {
    return res.status(500).json({ error: 'Multi-AI Hub encountered an unexpected server error.' });
  }
});

// Server-side Gemini AI Director (Interactions API with free-tier gemini-helium)
app.post('/api/ai/direct', async (req: Request, res: Response) => {
  try {
    const result = await runSingleGeminiDirector(req.body);
    return res.status(200).json(result);
  } catch {
    return res.status(200).json({
      fallback: true,
      message: 'Server-side AI director fallback triggered',
    });
  }
});

// Built-In Free AI Art Engine (Pollinations no-key + AI Horde anonymous SFW anime cluster)
app.get('/api/ai/art/models', async (_req: Request, res: Response) => {
  try {
    const data = await getBuiltInAIArtModels();
    return res.json(data);
  } catch {
    return res.status(500).json({ error: 'Could not load AI art models.' });
  }
});

app.post('/api/ai/art/generate', async (req: Request, res: Response) => {
  try {
    const result = await generateBuiltInAIArt(req.body);
    return res.status(result.status).json(result.data);
  } catch {
    return res.status(500).json({ error: 'AI art generation encountered an unexpected server error.' });
  }
});

app.get('/api/ai/art/status/:id', async (req: Request, res: Response) => {
  try {
    const result = await checkHordeArtJobStatus(req.params.id);
    return res.status(result.status).json(result.data);
  } catch {
    return res.status(500).json({ error: 'Could not check AI art generation status.' });
  }
});

app.delete('/api/ai/art/job/:id', async (req: Request, res: Response) => {
  try {
    const result = await cancelHordeArtJob(req.params.id);
    return res.status(result.status).json(result.data);
  } catch {
    return res.status(200).json({ ok: true });
  }
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'JARSOW: AI Animation Studio',
    offlineReady: true,
    aiHub: getAIHubStatus(),
  });
});

// Ping endpoint for liveness
app.get('/ping', (_req, res) => res.send('pong'));

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Client-side SPA routing fallback for non-API requests
    app.use('*', async (req: Request, res: Response, next) => {
      if (req.originalUrl.startsWith('/api') || req.originalUrl === '/ping') {
        return next();
      }
      try {
        const templatePath = path.resolve(__dirname, 'index.html');
        let template = await fs.promises.readFile(templatePath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e: any) {
        vite.ssrFixStacktrace(e);
        next(e);
      }
    });
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res, next) => {
      if (req.originalUrl.startsWith('/api') || req.originalUrl === '/ping') {
        return next();
      }
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  const server = app.listen(port, host, () => {
    console.log(`\n  ➜  Local:   http://localhost:${port}/`);
    console.log(`  ➜  Network: http://${host}:${port}/`);
    console.log(`  ➜  JARSOW Studio dev server active\n`);
  });

  server.on('error', (err: any) => {
    console.error('Server error:', err);
  });
}

startServer();
