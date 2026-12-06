import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';
import dns from 'dns/promises';
import net from 'net';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type { Content, FunctionDeclaration, Part } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to enable AI features.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 503, message: raw };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected. Verify your key in Settings > Secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota reached. Please wait a moment and try again.',
    };
  }
  if (raw.includes('INVALID_AI_JSON')) {
    return {
      status: 502,
      message: 'AI returned an unreadable structured response. Please retry your request.',
    };
  }
  return { status: 500, message: raw || 'Upstream AI request failed.' };
}

function isRetryableGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('GEMINI_API_KEY is not configured') ||
    raw.includes('403') ||
    raw.includes('400') ||
    raw.includes('INVALID_ARGUMENT') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID')
  ) {
    return false;
  }
  return (
    raw.includes('429') ||
    raw.includes('503') ||
    raw.includes('500') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('ECONNRESET') ||
    raw.includes('fetch failed')
  );
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !isRetryableGeminiError(err)) {
        throw err;
      }
      const backoffMs = 450 * 2 ** attempt;
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  throw lastError;
}

function safeParseGeminiJson<T = Record<string, unknown>>(rawText: string | undefined): T {
  const cleaned = String(rawText ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new Error('INVALID_AI_JSON: Empty response.');
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new Error('INVALID_AI_JSON: Failed to parse structured JSON.');
  }
}

// --- SSRF Protection Helpers for Outbound Webhooks ---
function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // loopback
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function validateOutboundWebhookUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid webhook URL format.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Outbound webhooks must use https:// for security.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Outbound webhooks cannot target local or internal hostnames.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Outbound webhooks cannot target private or reserved IP ranges.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve webhook hostname.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Webhook hostname resolves to a restricted network address.');
    }
  }
  return parsed;
}

// --- Cross-Platform Live Webhook Ingestion Store (In-Memory Queue + SSE) ---
interface IngestedBatch {
  id: string;
  tableId: string;
  source: string;
  receivedAt: string;
  records: Record<string, string | number | boolean | null>[];
}

const pendingIngestBatches = new Map<string, IngestedBatch[]>();
const sseClients = new Set<Response>();

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeRecord(raw: unknown): Record<string, string | number | boolean | null> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 60);
  const clean: Record<string, string | number | boolean | null> = Object.create(null);
  for (const [key, value] of entries) {
    const trimmedKey = key.trim().slice(0, 80);
    if (!trimmedKey || FORBIDDEN_KEYS.has(trimmedKey)) continue;
    if (value === null || value === undefined) {
      clean[trimmedKey] = null;
    } else if (typeof value === 'string') {
      clean[trimmedKey] = value.slice(0, 2000);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[trimmedKey] = value;
    } else if (typeof value === 'boolean') {
      clean[trimmedKey] = value;
    } else {
      clean[trimmedKey] = JSON.stringify(value).slice(0, 2000);
    }
  }
  return Object.keys(clean).length > 0 ? { ...clean } : null;
}

function broadcastSseEvent(event: string, payload: unknown): void {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    next();
  });
  app.use(express.json({ limit: '5mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
      activeStreamClients: sseClients.size,
      timestamp: new Date().toISOString(),
    });
  });

  // --- Cross-Platform Inbound Data Ingestion API ---
  app.get('/api/ingest/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString() })}\n\n`);
    sseClients.add(res);

    // Flush any queued batches immediately on reconnect
    for (const [, batches] of pendingIngestBatches.entries()) {
      for (const batch of batches) {
        res.write(`event: ingest\ndata: ${JSON.stringify(batch)}\n\n`);
      }
    }
    pendingIngestBatches.clear();

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.post('/api/ingest/:tableId', (req: Request, res: Response) => {
    const rawTableId = String(req.params.tableId || '');
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(rawTableId)) {
      res.status(400).json({ error: 'Invalid tableId format. Use alphanumeric, hyphen, or underscore.' });
      return;
    }

    const body = req.body;
    const sourceHeader = String(req.headers['x-data-source'] || 'External REST API').slice(0, 80);
    const rawItems: unknown[] = Array.isArray(body)
      ? body
      : body && Array.isArray(body.records)
        ? body.records
        : body && typeof body === 'object'
          ? [body]
          : [];

    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Request body must be a JSON object or an array of objects.' });
      return;
    }
    if (rawItems.length > 500) {
      res.status(413).json({ error: 'Maximum 500 records per API ingestion call.' });
      return;
    }

    const sanitized = rawItems
      .map((item) => sanitizeRecord(item))
      .filter((item): item is Record<string, string | number | boolean | null> => item !== null);

    if (sanitized.length === 0) {
      res.status(400).json({ error: 'No valid record fields found in payload.' });
      return;
    }

    const batch: IngestedBatch = {
      id: `ing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      tableId: rawTableId,
      source: sourceHeader,
      receivedAt: new Date().toISOString(),
      records: sanitized,
    };

    if (sseClients.size > 0) {
      broadcastSseEvent('ingest', batch);
    } else {
      const existing = pendingIngestBatches.get(rawTableId) || [];
      existing.push(batch);
      if (existing.length > 25) existing.shift();
      pendingIngestBatches.set(rawTableId, existing);
    }

    res.status(201).json({
      accepted: true,
      batchId: batch.id,
      tableId: rawTableId,
      recordCount: sanitized.length,
      receivedAt: batch.receivedAt,
    });
  });

  // --- High-Throughput Big Data Batch / Stream Ingestion Endpoint (up to 2,500 records/batch) ---
  app.post('/api/bigdata/stream-ingest/:tableId', (req: Request, res: Response) => {
    const startedAt = Date.now();
    const rawTableId = String(req.params.tableId || '');
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(rawTableId)) {
      res.status(400).json({ error: 'Invalid tableId format. Use alphanumeric, hyphen, or underscore.' });
      return;
    }

    const body = req.body;
    const sourceHeader = String(
      req.headers['x-data-source'] || body?.source || 'Big Data Stream Producer'
    ).slice(0, 80);
    const rawItems: unknown[] = Array.isArray(body)
      ? body
      : body && Array.isArray(body.records)
        ? body.records
        : body && typeof body === 'object'
          ? [body]
          : [];

    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Provide a non-empty records array or JSON object.' });
      return;
    }
    if (rawItems.length > 2500) {
      res.status(413).json({ error: 'Maximum 2,500 records per Big Data stream batch.' });
      return;
    }

    const sanitized = rawItems
      .map((item) => sanitizeRecord(item))
      .filter((item): item is Record<string, string | number | boolean | null> => item !== null);

    if (sanitized.length === 0) {
      res.status(400).json({ error: 'No valid record fields found in batch payload.' });
      return;
    }

    const batch: IngestedBatch = {
      id: `bd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      tableId: rawTableId,
      source: sourceHeader,
      receivedAt: new Date().toISOString(),
      records: sanitized,
    };

    if (sseClients.size > 0) {
      broadcastSseEvent('ingest', batch);
    } else {
      const existing = pendingIngestBatches.get(rawTableId) || [];
      existing.push(batch);
      if (existing.length > 25) existing.shift();
      pendingIngestBatches.set(rawTableId, existing);
    }

    const durationMs = Math.max(1, Date.now() - startedAt);
    res.status(201).json({
      accepted: true,
      batchId: batch.id,
      tableId: rawTableId,
      source: batch.source,
      recordCount: sanitized.length,
      durationMs,
      throughputRecPerSec: Math.round((sanitized.length / durationMs) * 1000),
      receivedAt: batch.receivedAt,
    });
  });

  // --- SSRF-Protected Outbound Webhook Trigger ---
  app.post('/api/integrations/webhook-push', async (req: Request, res: Response) => {
    const { url, payload, headers } = req.body || {};
    if (typeof url !== 'string' || !url.trim()) {
      res.status(400).json({ error: 'Webhook URL is required.' });
      return;
    }

    try {
      const validatedUrl = await validateOutboundWebhookUrl(url.trim());
      const safeHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'DataForge-Studio-Webhook/1.0',
      };
      if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
        for (const [k, v] of Object.entries(headers as Record<string, unknown>).slice(0, 10)) {
          if (
            typeof v === 'string' &&
            /^[a-zA-Z0-9-]+$/.test(k) &&
            !['host', 'authorization', 'cookie'].includes(k.toLowerCase())
          ) {
            safeHeaders[k] = v.slice(0, 256);
          }
        }
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const upstream = await fetch(validatedUrl.toString(), {
          method: 'POST',
          headers: safeHeaders,
          body: JSON.stringify(payload ?? {}),
          redirect: 'error',
          signal: controller.signal,
        });
        const responseText = (await upstream.text()).slice(0, 500);
        res.json({
          delivered: upstream.ok,
          statusCode: upstream.status,
          responsePreview: responseText,
          deliveredAt: new Date().toISOString(),
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Webhook delivery failed.';
      res.status(400).json({ error: msg });
    }
  });

  // --- Gemini AI: Multi-Turn Grounded Business Data Chat ---
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const { messages, datasetContext } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const contextSummary =
        datasetContext && typeof datasetContext === 'object'
          ? JSON.stringify(datasetContext).slice(0, 28000)
          : 'No tables have been uploaded or created by the user yet.';

      const systemInstruction = [
        'You are the Senior Data Science, Machine Learning & Business Analytics Architect inside DataForge Studio.',
        'Strict Data Honesty Rule: You MUST ONLY cite statistics, schemas, columns, and records present in the provided USER_DATA_CONTEXT. Never invent numbers, rows, or industry benchmarks.',
        'If USER_DATA_CONTEXT indicates no tables exist yet, tell the user clearly to upload a CSV/JSON file or create a table in Database Manager, while still offering to explain methodology or help design a schema.',
        'Keep responses structured, analytical, concise, and actionable using clean markdown headings and bullet points.',
        '',
        'USER_DATA_CONTEXT:',
        contextSummary,
      ].join('\n');

      const formattedHistory = messages.slice(-14).map((m: { role?: string; content?: string }) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '').slice(0, 6000) }],
      }));

      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: formattedHistory,
          config: {
            systemInstruction,
          },
        })
      );

      res.json({
        reply: response.text ?? '',
        model: MODEL_NAME,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // --- Gemini AI: Multi-Step Agentic Chatbot with Function Calling & Hybrid Integrations ---
  const AGENT_CHAT_TOOLS: FunctionDeclaration[] = [
    {
      name: 'inspect_workspace_inventory',
      description:
        'Audit the current user workspace inventory including all tables, column schemas, completeness, statistical anomalies, trained ML models, and automated workflow rules.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          focus: {
            type: Type.STRING,
            description: 'Optional focus area: all, tables, models, workflows, or anomalies.',
          },
        },
      },
    },
    {
      name: 'query_table_records',
      description:
        'Execute deterministic filtering, sorting, and numeric aggregation (count, sum, avg, min, max) directly over the active user table rows.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          filterColumn: {
            type: Type.STRING,
            description: 'Optional column name to filter on.',
          },
          filterOperator: {
            type: Type.STRING,
            description: 'Comparison operator: eq, neq, gt, gte, lt, lte, contains.',
          },
          filterValue: {
            type: Type.STRING,
            description: 'Comparison value as string (parsed numerically for numeric comparisons).',
          },
          aggregateColumn: {
            type: Type.STRING,
            description: 'Optional numeric column to aggregate across matched rows.',
          },
          aggregateFn: {
            type: Type.STRING,
            description: 'Aggregation function: count, sum, avg, min, max.',
          },
          limit: {
            type: Type.INTEGER,
            description: 'Maximum sample matched rows to return (1 to 15).',
          },
        },
      },
    },
    {
      name: 'create_table_blueprint',
      description:
        'Create a new EMPTY typed database table schema (0 rows, strictly respecting zero sample data) for any industry domain such as Data Science, Commerce, AI Engineering, or Finance.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: 'Short business table name, e.g. Commerce Orders Ledger.',
          },
          description: {
            type: Type.STRING,
            description: 'Concise description of what records this table will store.',
          },
          columns: {
            type: Type.ARRAY,
            description: 'Typed column definitions (between 2 and 16 columns).',
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING, description: 'snake_case column identifier.' },
                type: {
                  type: Type.STRING,
                  description: 'One of: string, number, date, boolean, category.',
                },
                required: { type: Type.BOOLEAN },
              },
              required: ['name', 'type'],
            },
          },
        },
        required: ['name', 'description', 'columns'],
      },
    },
    {
      name: 'deploy_automated_workflow',
      description:
        'Deploy a new automated workflow rule attached to a user table for data hygiene, anomaly scanning, AI briefs, or webhook alerts.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: 'Clear workflow rule name.' },
          description: { type: Type.STRING, description: 'What this automated rule accomplishes.' },
          trigger: {
            type: Type.STRING,
            description: 'Trigger type: manual, on_ingest, threshold_breach, or anomaly_detected.',
          },
          actions: {
            type: Type.ARRAY,
            description:
              'List of actions from: clean_deduplicate, impute_missing_means, run_anomaly_scan, generate_ai_brief, outbound_webhook.',
            items: { type: Type.STRING },
          },
          tableNameOrId: {
            type: Type.STRING,
            description: 'Optional target table ID or name (defaults to active table).',
          },
        },
        required: ['name', 'description', 'trigger', 'actions'],
      },
    },
    {
      name: 'trigger_workflow_execution',
      description: 'Execute an existing automated workflow rule immediately by workflow ID or name.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          workflowNameOrId: {
            type: Type.STRING,
            description: 'The ID or name of the existing workflow rule to run.',
          },
        },
        required: ['workflowNameOrId'],
      },
    },
    {
      name: 'evaluate_domain_metrics',
      description:
        'Run exact deterministic math for Commerce Unit Economics (gross margin, contribution, break-even ROAS) or AI Engineering LLM Capacity (daily tokens, monthly spend, peak tokens/sec).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          mode: {
            type: Type.STRING,
            description: 'Either commerce_economics or ai_llm_capacity.',
          },
          aov: { type: Type.NUMBER, description: 'Commerce: Average order value ($).' },
          cogs: { type: Type.NUMBER, description: 'Commerce: Unit cost / COGS ($).' },
          cac: { type: Type.NUMBER, description: 'Commerce: Customer acquisition cost ($).' },
          returnRatePct: { type: Type.NUMBER, description: 'Commerce: Return rate (%).' },
          monthlyOrders: { type: Type.NUMBER, description: 'Commerce: Monthly order volume.' },
          dailyRequests: { type: Type.NUMBER, description: 'AI Capacity: Requests per day.' },
          avgInputTokens: { type: Type.NUMBER, description: 'AI Capacity: Average input tokens.' },
          avgOutputTokens: { type: Type.NUMBER, description: 'AI Capacity: Average output tokens.' },
          costPerMillionTokens: { type: Type.NUMBER, description: 'AI Capacity: Blended $ per 1M tokens.' },
        },
        required: ['mode'],
      },
    },
    {
      name: 'dispatch_verified_webhook',
      description:
        'Send a JSON notification payload to an external HTTPS webhook endpoint when explicitly requested by the user.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          url: { type: Type.STRING, description: 'Target https:// webhook URL.' },
          eventTitle: { type: Type.STRING, description: 'Short event title for the payload.' },
          summary: { type: Type.STRING, description: 'Message or summary to deliver.' },
        },
        required: ['url', 'eventTitle', 'summary'],
      },
    },
    {
      name: 'navigate_workspace_view',
      description:
        'Navigate the user interface to a specific DataForge Studio module (overview, analysis, deep-lab, workspace, profile, big-data, industries, database, ml-pipelines, ai-studio, workflows, integrations).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          section: {
            type: Type.STRING,
            description:
              'Target section: overview, analysis, deep-lab, workspace, profile, big-data, industries, database, ml-pipelines, ai-studio, workflows, or integrations.',
          },
          reason: { type: Type.STRING, description: 'Brief explanation for navigating there.' },
        },
        required: ['section', 'reason'],
      },
    },
    {
      name: 'train_ml_pipeline',
      description:
        'Automatically train a real Machine Learning or Deep Learning model (linear_regression, gradient_boosted_trees, neural_network_mlp, kmeans_clustering, or anomaly_isolation) on the active user table, auto-selecting optimal numeric features and target if omitted, and saving the trained model to the Model Registry.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          algorithm: {
            type: Type.STRING,
            description:
              'One of: linear_regression, gradient_boosted_trees, neural_network_mlp, kmeans_clustering, anomaly_isolation.',
          },
          targetColumn: {
            type: Type.STRING,
            description:
              'Optional numeric target column (Y) for linear_regression or neural_network_mlp. Leave omitted to auto-select the highest-correlation numeric target.',
          },
          featureColumns: {
            type: Type.ARRAY,
            description:
              'Optional list of numeric input feature columns (X). Leave omitted to auto-select all valid numeric features.',
            items: { type: Type.STRING },
          },
          hiddenUnits: {
            type: Type.INTEGER,
            description: 'Optional MLP hidden layer size (4 to 32, default 12).',
          },
          epochs: {
            type: Type.INTEGER,
            description: 'Optional MLP training epochs (20 to 200, default 80).',
          },
          clustersK: {
            type: Type.INTEGER,
            description: 'Optional cluster count K for kmeans_clustering (2 to 8, default 3).',
          },
        },
        required: ['algorithm'],
      },
    },
    {
      name: 'clean_table_data',
      description:
        'Automatically clean the active user table by removing exact duplicate rows and/or imputing missing numeric cells with column means.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          deduplicate: {
            type: Type.BOOLEAN,
            description: 'Remove exact duplicate rows (default true).',
          },
          imputeMissingMeans: {
            type: Type.BOOLEAN,
            description: 'Fill missing numeric cells using column means (default true).',
          },
        },
      },
    },
    {
      name: 'run_full_autopilot',
      description:
        'Execute the complete end-to-end autonomous pipeline across DataForge Studio features on the active table: (1) automatic data cleaning (dedupe + mean imputation), (2) automatic statistical & anomaly profiling, (3) automatic Multiple Linear Regression (OLS) + Deep Learning MLP training (or unsupervised clustering/anomaly isolation when appropriate), and (4) automatic monitoring workflow deployment + immediate execution.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          targetColumn: {
            type: Type.STRING,
            description:
              'Optional preferred numeric target column for automatic regression & MLP training. Auto-detected if omitted.',
          },
          includeDeepLearning: {
            type: Type.BOOLEAN,
            description: 'Train both OLS Linear Regression and MLP Deep Learning neural network (default true).',
          },
          deployAndRunWorkflow: {
            type: Type.BOOLEAN,
            description: 'Automatically deploy and execute a monitoring workflow rule (default true).',
          },
          navigateAfter: {
            type: Type.BOOLEAN,
            description: 'Automatically open the ML & Deep Learning studio after autopilot finishes (default false).',
          },
        },
      },
    },
    {
      name: 'run_automl_benchmark',
      description:
        'Run a competitive AutoML leaderboard on the active user table comparing Multiple Linear Regression (OLS), Gradient Boosted Decision Trees (GBDT), and Deep Learning MLP, saving all models and promoting the winning Champion model for real-time stream scoring.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          targetColumn: {
            type: Type.STRING,
            description: 'Optional numeric target column to predict. Auto-selected if omitted.',
          },
          openBigDataHub: {
            type: Type.BOOLEAN,
            description: 'Open the Big Data & Real-Time ML Systems view after benchmarking (default false).',
          },
        },
      },
    },
  ];

  const PERSONA_SYSTEM_PROMPTS: Record<string, string> = {
    'data-scientist':
      'You are the Autonomous Data Science & ML Agent in DataForge Studio. Proactively inspect user tables, run deterministic query_table_records aggregations, diagnose statistical anomalies, and design empty typed data science schemas or monitoring workflows.',
    'commerce-strategist':
      'You are the Commerce & Revenue Intelligence Agent in DataForge Studio. Specialize in retail/e-commerce order schemas, cohort retention, SKU optimization, and exact unit economics using evaluate_domain_metrics (commerce_economics) and query_table_records.',
    'ai-architect':
      'You are the AI Engineering & LLM Systems Architect Agent in DataForge Studio. Specialize in ML/Deep Learning pipelines, LLM evaluation schemas, NLP workflows, and exact token/latency/cost sizing via evaluate_domain_metrics (ai_llm_capacity).',
    'ops-copilot':
      'You are the Enterprise Operations & Workflow Automation Copilot in DataForge Studio. Specialize in data hygiene rules, anomaly alerting, triggering automated workflows, and dispatching verified HTTPS webhooks.',
  };

  app.post('/api/ai/agent-chat', async (req: Request, res: Response) => {
    const {
      messages,
      personaId,
      datasetContext,
      workspaceSnapshot,
      enableWebSearch,
      thinkingDepth,
      customPrompt,
    } = req.body || {};

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const safePersona =
      typeof personaId === 'string' && PERSONA_SYSTEM_PROMPTS[personaId]
        ? personaId
        : 'data-scientist';

    const depthMap: Record<string, ThinkingLevel> = {
      low: ThinkingLevel.LOW,
      medium: ThinkingLevel.MEDIUM,
      high: ThinkingLevel.HIGH,
    };
    const resolvedThinking =
      typeof thinkingDepth === 'string' && depthMap[thinkingDepth]
        ? depthMap[thinkingDepth]
        : ThinkingLevel.MEDIUM;

    const snapshot =
      workspaceSnapshot && typeof workspaceSnapshot === 'object' ? workspaceSnapshot : {};
    const snapshotTables: Array<{
      id: string;
      name: string;
      rowCount: number;
      columns: { name: string; type: string }[];
    }> = Array.isArray(snapshot.tables) ? snapshot.tables.slice(0, 25) : [];
    const activeTableRows: Record<string, string | number | boolean | null>[] = Array.isArray(
      snapshot.activeTableRows
    )
      ? snapshot.activeTableRows.slice(0, 400)
      : [];
    const activeTableMeta =
      snapshot.activeTable && typeof snapshot.activeTable === 'object'
        ? (snapshot.activeTable as { id?: string; name?: string; columns?: { name: string; type: string }[] })
        : null;
    const snapshotModels: unknown[] = Array.isArray(snapshot.models) ? snapshot.models.slice(0, 20) : [];
    const snapshotWorkflows: Array<{ id: string; name: string; tableId: string; enabled: boolean; trigger: string }> =
      Array.isArray(snapshot.workflows) ? snapshot.workflows.slice(0, 30) : [];
    const snapshotUserProfile =
      snapshot.userProfile && typeof snapshot.userProfile === 'object' ? snapshot.userProfile : null;
    const snapshotBusinessIntegrations: unknown[] = Array.isArray(snapshot.businessIntegrations)
      ? snapshot.businessIntegrations.slice(0, 20)
      : [];

    const contextSummary =
      datasetContext && typeof datasetContext === 'object'
        ? JSON.stringify(datasetContext).slice(0, 20000)
        : 'No tables have been uploaded or created by the user yet.';

    const userProfileSection = snapshotUserProfile
      ? `\nACTIVE_USER_BUSINESS_PROFILE:\n${JSON.stringify({
          profile: snapshotUserProfile,
          businessIntegrations: snapshotBusinessIntegrations,
        }).slice(0, 6000)}`
      : '';

    const customInstructions =
      typeof customPrompt === 'string' && customPrompt.trim()
        ? `\nAdditional User Agent Directives: ${customPrompt.trim().slice(0, 600)}`
        : '';

    const systemInstruction = [
      PERSONA_SYSTEM_PROMPTS[safePersona],
      'You operate with a real Agentic AI tool-calling loop that directly controls DataForge Studio features. Whenever the user asks to automate tasks, run automatic regression, train ML/Deep Learning models, clean data, build schemas, deploy/run workflows, query numbers, calculate unit economics or AI capacity, or run full end-to-end automation, ALWAYS CALL THE APPROPRIATE TOOL(S) immediately.',
      'For broad requests like "do the rest of the tasks automatically", "run full automation", or "run automatic regression and workflows", invoke run_full_autopilot (or train_ml_pipeline + clean_table_data + deploy_automated_workflow) directly.',
      'When ACTIVE_USER_BUSINESS_PROFILE is provided, tailor insights, KPI comparisons, and automation recommendations to the user’s real role, organization, custom business inputs, objectives, and connected business integrations.',
      'Strict Zero-Sample-Data Honesty Rule: Never fabricate dataset rows, fake company metrics, or unverified counts. Created table blueprints must always be empty schemas ready for the user’s own data.',
      'After executing tools, synthesize a crisp, executive-ready answer summarizing the exact tool results and next steps.',
      customInstructions,
      userProfileSection,
      '',
      'LIVE_WORKSPACE_SUMMARY:',
      contextSummary,
    ].join('\n');

    try {
      const ai = getGeminiClient();

      const conversation: Content[] = messages
        .slice(-14)
        .map((m: { role?: string; content?: string }) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(m.content || '').slice(0, 6000) }],
        }));

      const useSearch = Boolean(enableWebSearch);
      const tools = useSearch
        ? [{ googleSearch: {} }, { functionDeclarations: AGENT_CHAT_TOOLS }]
        : [{ functionDeclarations: AGENT_CHAT_TOOLS }];

      const config: {
        systemInstruction: string;
        tools: typeof tools;
        toolConfig?: { includeServerSideToolInvocations: boolean };
        thinkingConfig: { thinkingLevel: ThinkingLevel };
      } = {
        systemInstruction,
        tools,
        thinkingConfig: { thinkingLevel: resolvedThinking },
      };
      if (useSearch) {
        config.toolConfig = { includeServerSideToolInvocations: true };
      }

      const toolTrace: Array<{
        id: string;
        toolName: string;
        args: Record<string, unknown>;
        resultSummary: string;
        status: 'ok' | 'error';
        durationMs: number;
      }> = [];
      const clientActions: Array<{
        id: string;
        type:
          | 'create_table'
          | 'deploy_workflow'
          | 'run_workflow'
          | 'navigate'
          | 'train_ml_pipeline'
          | 'clean_table_data'
          | 'run_full_autopilot'
          | 'run_automl_benchmark';
        label: string;
        summary: string;
        payload: Record<string, unknown>;
      }> = [];
      const groundingMap = new Map<string, { title: string; uri: string }>();

      let finalReply = '';
      let roundsExecuted = 0;
      const MAX_ROUNDS = 4;

      const ALLOWED_COL_TYPES = new Set(['string', 'number', 'date', 'boolean', 'category']);
      const ALLOWED_TRIGGERS = new Set(['manual', 'on_ingest', 'threshold_breach', 'anomaly_detected']);
      const ALLOWED_ACTIONS = new Set([
        'clean_deduplicate',
        'impute_missing_means',
        'run_anomaly_scan',
        'generate_ai_brief',
        'outbound_webhook',
      ]);
      const ALLOWED_SECTIONS = new Set([
        'overview',
        'analysis',
        'deep-lab',
        'workspace',
        'profile',
        'big-data',
        'industries',
        'database',
        'ml-pipelines',
        'ai-studio',
        'workflows',
        'integrations',
      ]);

      const queuedTables: Array<{ tempId: string; name: string }> = [];

      for (let round = 0; round < MAX_ROUNDS; round++) {
        roundsExecuted = round + 1;
        const response = await callGeminiWithRetry(() =>
          ai.models.generateContent({
            model: MODEL_NAME,
            contents: conversation,
            config,
          })
        );

        // Harvest verified web grounding citations if present
        const gChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(gChunks)) {
          for (const chunk of gChunks) {
            const web = (chunk as { web?: { uri?: string; title?: string } })?.web;
            if (web?.uri && /^https?:\/\//i.test(web.uri)) {
              groundingMap.set(web.uri, {
                title: String(web.title || web.uri).slice(0, 140),
                uri: web.uri,
              });
            }
          }
        }

        const calls = response.functionCalls;
        const modelContent = response.candidates?.[0]?.content;

        if (!calls || calls.length === 0 || !modelContent) {
          finalReply = response.text ?? '';
          break;
        }

        // Preserve full model turn (including thoughtSignature / server-side parts)
        conversation.push(modelContent);

        const responseParts: Part[] = [];

        for (const call of calls.slice(0, 6)) {
          const toolStart = performance.now();
          const name = String(call.name || 'unknown_tool');
          const args =
            call.args && typeof call.args === 'object' ? (call.args as Record<string, unknown>) : {};
          const callId = call.id || `tool_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

          let toolResult: Record<string, unknown> = {};
          let summary = '';
          let status: 'ok' | 'error' = 'ok';

          try {
            if (name === 'inspect_workspace_inventory') {
              toolResult = {
                tableCount: snapshotTables.length,
                activeTable: activeTableMeta?.name ?? null,
                tables: snapshotTables.map((t) => ({
                  id: t.id,
                  name: t.name,
                  rowCount: t.rowCount,
                  columns: t.columns.slice(0, 20),
                })),
                trainedModelsCount: snapshotModels.length,
                trainedModels: snapshotModels.slice(0, 8),
                workflowCount: snapshotWorkflows.length,
                workflows: snapshotWorkflows.slice(0, 12),
              };
              summary = `Audited ${snapshotTables.length} table(s), ${snapshotModels.length} ML model(s), and ${snapshotWorkflows.length} workflow(s).`;
            } else if (name === 'query_table_records') {
              if (!activeTableMeta || activeTableRows.length === 0) {
                toolResult = {
                  matchedCount: 0,
                  note: 'No active table rows available yet. User can upload CSV/JSON or insert records first.',
                };
                summary = 'Active table has 0 rows available to query.';
              } else {
                const fCol = typeof args.filterColumn === 'string' ? args.filterColumn : '';
                const fOp = typeof args.filterOperator === 'string' ? args.filterOperator : 'eq';
                const fVal = args.filterValue !== undefined ? String(args.filterValue) : '';
                const matched = activeTableRows.filter((row) => {
                  if (!fCol) return true;
                  const cell = row[fCol];
                  if (cell === null || cell === undefined) return false;
                  const numCell =
                    typeof cell === 'number'
                      ? cell
                      : typeof cell === 'string' && cell.trim() !== ''
                        ? Number(cell)
                        : NaN;
                  const numVal = fVal.trim() !== '' ? Number(fVal) : NaN;
                  const bothNumeric = Number.isFinite(numCell) && Number.isFinite(numVal);
                  switch (fOp) {
                    case 'gt':
                      return bothNumeric && numCell > numVal;
                    case 'gte':
                      return bothNumeric && numCell >= numVal;
                    case 'lt':
                      return bothNumeric && numCell < numVal;
                    case 'lte':
                      return bothNumeric && numCell <= numVal;
                    case 'neq':
                      return String(cell).toLowerCase() !== fVal.toLowerCase();
                    case 'contains':
                      return String(cell).toLowerCase().includes(fVal.toLowerCase());
                    case 'eq':
                    default:
                      return bothNumeric ? numCell === numVal : String(cell).toLowerCase() === fVal.toLowerCase();
                  }
                });

                const aggCol = typeof args.aggregateColumn === 'string' ? args.aggregateColumn : '';
                const aggFn = typeof args.aggregateFn === 'string' ? args.aggregateFn : 'count';
                let aggregateValue: number | null = null;
                if (aggCol) {
                  const nums = matched
                    .map((r) => {
                      const v = r[aggCol];
                      if (typeof v === 'number') return v;
                      if (typeof v === 'string' && v.trim() !== '') return Number(v);
                      return NaN;
                    })
                    .filter((n) => Number.isFinite(n));
                  if (aggFn === 'count') aggregateValue = nums.length;
                  else if (nums.length > 0) {
                    if (aggFn === 'sum') aggregateValue = Number(nums.reduce((a, b) => a + b, 0).toFixed(4));
                    else if (aggFn === 'avg')
                      aggregateValue = Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4));
                    else if (aggFn === 'min') aggregateValue = Math.min(...nums);
                    else if (aggFn === 'max') aggregateValue = Math.max(...nums);
                  }
                }
                const lim = Math.min(15, Math.max(1, Number(args.limit) || 5));
                toolResult = {
                  table: activeTableMeta.name,
                  scannedRows: activeTableRows.length,
                  matchedCount: matched.length,
                  aggregate: aggCol ? { column: aggCol, fn: aggFn, value: aggregateValue } : null,
                  sampleRows: matched.slice(0, lim),
                };
                summary = `Matched ${matched.length} of ${activeTableRows.length} rows${
                  aggCol && aggregateValue !== null ? ` · ${aggFn}(${aggCol}) = ${aggregateValue}` : ''
                }.`;
              }
            } else if (name === 'create_table_blueprint') {
              const rawName = String(args.name || '').trim().slice(0, 80);
              const rawDesc = String(args.description || '').trim().slice(0, 240);
              const rawCols = Array.isArray(args.columns) ? args.columns : [];
              const cleanCols = rawCols
                .slice(0, 16)
                .map((c: unknown) => {
                  const obj = c && typeof c === 'object' ? (c as Record<string, unknown>) : {};
                  const colName = String(obj.name || '')
                    .trim()
                    .toLowerCase()
                    .replace(/[^a-z0-9_]+/g, '_')
                    .replace(/^_+|_+$/g, '')
                    .slice(0, 48);
                  const colType = ALLOWED_COL_TYPES.has(String(obj.type)) ? String(obj.type) : 'string';
                  return colName ? { name: colName, type: colType, required: Boolean(obj.required) } : null;
                })
                .filter((x): x is { name: string; type: string; required: boolean } => x !== null);

              if (!rawName || cleanCols.length < 2) {
                throw new Error('Table blueprint requires a name and at least 2 valid columns.');
              }

              const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              const tempTableId = `pending_tbl_${actionId}`;
              queuedTables.push({ tempId: tempTableId, name: rawName });
              clientActions.push({
                id: actionId,
                type: 'create_table',
                label: `Create Empty Table "${rawName}"`,
                summary: `${cleanCols.length} typed columns · 0 rows (zero-sample schema)`,
                payload: {
                  tempTableId,
                  name: rawName,
                  description: rawDesc || `Agent-designed schema for ${rawName}`,
                  columns: cleanCols,
                },
              });
              toolResult = {
                queued: true,
                tableId: tempTableId,
                tableName: rawName,
                columnCount: cleanCols.length,
                columns: cleanCols.map((c) => `${c.name}:${c.type}`),
              };
              summary = `Prepared empty schema "${rawName}" (${cleanCols.length} columns).`;
            } else if (name === 'deploy_automated_workflow') {
              const wfName = String(args.name || '').trim().slice(0, 80);
              const wfDesc = String(args.description || '').trim().slice(0, 220);
              const wfTrigger = ALLOWED_TRIGGERS.has(String(args.trigger))
                ? String(args.trigger)
                : 'manual';
              const wfActions = (Array.isArray(args.actions) ? args.actions : [])
                .map(String)
                .filter((a) => ALLOWED_ACTIONS.has(a));
              const safeActions = wfActions.length > 0 ? wfActions : ['run_anomaly_scan', 'generate_ai_brief'];

              const requestedTable = String(args.tableNameOrId || '').trim().toLowerCase();
              const matchedQueued =
                queuedTables.find(
                  (q) =>
                    q.tempId.toLowerCase() === requestedTable ||
                    q.name.toLowerCase() === requestedTable ||
                    (requestedTable && q.name.toLowerCase().includes(requestedTable))
                ) || (queuedTables.length > 0 ? queuedTables[queuedTables.length - 1] : null);
              const matchedExisting = snapshotTables.find(
                (t) =>
                  t.id.toLowerCase() === requestedTable ||
                  t.name.toLowerCase() === requestedTable ||
                  (requestedTable && t.name.toLowerCase().includes(requestedTable))
              );
              const matchedTable =
                matchedExisting ||
                (matchedQueued ? { id: matchedQueued.tempId, name: matchedQueued.name } : null) ||
                (activeTableMeta?.id
                  ? { id: activeTableMeta.id, name: activeTableMeta.name || 'Active Table' }
                  : null);

              if (!wfName) throw new Error('Workflow name is required.');
              if (!matchedTable) {
                throw new Error('No target table exists yet. Create or import a table before deploying a workflow.');
              }

              const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              clientActions.push({
                id: actionId,
                type: 'deploy_workflow',
                label: `Deploy Workflow "${wfName}"`,
                summary: `Target: ${matchedTable.name} · Trigger: ${wfTrigger} · ${safeActions.length} action(s)`,
                payload: {
                  name: wfName,
                  description: wfDesc || `Automated rule for ${matchedTable.name}`,
                  tableId: matchedTable.id,
                  tableName: matchedTable.name,
                  trigger: wfTrigger,
                  actions: safeActions,
                },
              });
              toolResult = {
                queued: true,
                workflowName: wfName,
                targetTable: matchedTable.name,
                trigger: wfTrigger,
                actions: safeActions,
              };
              summary = `Prepared workflow "${wfName}" on "${matchedTable.name}".`;
            } else if (name === 'trigger_workflow_execution') {
              const queryKey = String(args.workflowNameOrId || '').trim().toLowerCase();
              const found = snapshotWorkflows.find(
                (w) => w.id.toLowerCase() === queryKey || w.name.toLowerCase().includes(queryKey)
              );
              if (!found) {
                throw new Error(`No workflow matching "${args.workflowNameOrId}" was found in the workspace.`);
              }
              const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              clientActions.push({
                id: actionId,
                type: 'run_workflow',
                label: `Run Workflow "${found.name}"`,
                summary: `Immediate execution triggered by Agentic AI`,
                payload: { workflowId: found.id, workflowName: found.name },
              });
              toolResult = { queued: true, workflowId: found.id, workflowName: found.name };
              summary = `Scheduled immediate execution for "${found.name}".`;
            } else if (name === 'evaluate_domain_metrics') {
              const mode = String(args.mode || '');
              if (mode === 'commerce_economics') {
                const aov = Number(args.aov) || 0;
                const cogs = Number(args.cogs) || 0;
                const cac = Number(args.cac) || 0;
                const retPct = Math.min(100, Math.max(0, Number(args.returnRatePct) || 0));
                const orders = Math.max(0, Number(args.monthlyOrders) || 0);
                if (aov <= 0) throw new Error('AOV must be a positive number.');
                const netRev = aov * (1 - retPct / 100);
                const grossProfit = netRev - cogs;
                const grossMarginPct = netRev > 0 ? Number(((grossProfit / netRev) * 100).toFixed(2)) : 0;
                const contribution = Number((grossProfit - cac).toFixed(2));
                const breakEvenRoas = grossProfit > 0 ? Number((aov / grossProfit).toFixed(2)) : null;
                const monthlyNetContribution = Number((contribution * orders).toFixed(2));
                toolResult = {
                  mode,
                  netRevenuePerOrder: Number(netRev.toFixed(2)),
                  grossProfitPerOrder: Number(grossProfit.toFixed(2)),
                  grossMarginPct,
                  contributionPerOrder: contribution,
                  breakEvenRoas,
                  monthlyNetContribution,
                };
                summary = `Gross Margin ${grossMarginPct}% · Contribution $${contribution}/order${
                  breakEvenRoas ? ` · Break-even ROAS ${breakEvenRoas}x` : ''
                }`;
              } else if (mode === 'ai_llm_capacity') {
                const reqs = Number(args.dailyRequests) || 0;
                const inTok = Math.max(0, Number(args.avgInputTokens) || 0);
                const outTok = Math.max(0, Number(args.avgOutputTokens) || 0);
                const costPerM = Math.max(0, Number(args.costPerMillionTokens) || 0);
                if (reqs <= 0 || inTok + outTok <= 0) {
                  throw new Error('Provide positive dailyRequests and token counts.');
                }
                const dailyTokens = reqs * (inTok + outTok);
                const monthlyTokens = dailyTokens * 30;
                const monthlyCostUsd = Number(((monthlyTokens / 1_000_000) * costPerM).toFixed(2));
                const peakTokensPerSec = Number(((dailyTokens / 86_400) * 3).toFixed(1));
                toolResult = {
                  mode,
                  dailyTokens,
                  monthlyTokens,
                  monthlyCostUsd,
                  peakTokensPerSec,
                };
                summary = `${(dailyTokens / 1_000_000).toFixed(2)}M tokens/day · ~$${monthlyCostUsd}/mo · ${peakTokensPerSec} peak tok/s`;
              } else {
                throw new Error('Unsupported mode. Use commerce_economics or ai_llm_capacity.');
              }
            } else if (name === 'dispatch_verified_webhook') {
              const targetUrl = String(args.url || '').trim();
              const validatedUrl = await validateOutboundWebhookUrl(targetUrl);
              const controller = new AbortController();
              const timeout = setTimeout(() => controller.abort(), 8000);
              try {
                const upstream = await fetch(validatedUrl.toString(), {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'User-Agent': 'DataForge-Agentic-Webhook/1.0',
                  },
                  body: JSON.stringify({
                    source: 'DataForge Studio Agentic Chatbot',
                    eventTitle: String(args.eventTitle || 'Agent Alert').slice(0, 120),
                    summary: String(args.summary || '').slice(0, 1000),
                    sentAt: new Date().toISOString(),
                  }),
                  redirect: 'error',
                  signal: controller.signal,
                });
                toolResult = {
                  delivered: upstream.ok,
                  statusCode: upstream.status,
                  host: validatedUrl.hostname,
                };
                summary = `Webhook delivered to ${validatedUrl.hostname} (HTTP ${upstream.status}).`;
              } finally {
                clearTimeout(timeout);
              }
            } else if (name === 'navigate_workspace_view') {
              const sec = String(args.section || '').trim();
              if (!ALLOWED_SECTIONS.has(sec)) {
                throw new Error(`Invalid section "${sec}".`);
              }
              const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              clientActions.push({
                id: actionId,
                type: 'navigate',
                label: `Open ${sec} module`,
                summary: String(args.reason || `Navigate to ${sec}`).slice(0, 160),
                payload: { section: sec },
              });
              toolResult = { queued: true, section: sec };
              summary = `Prepared navigation to "${sec}".`;
            } else if (name === 'train_ml_pipeline') {
              const ALLOWED_ALGOS = new Set([
                'linear_regression',
                'gradient_boosted_trees',
                'neural_network_mlp',
                'kmeans_clustering',
                'anomaly_isolation',
              ]);
              const algo = ALLOWED_ALGOS.has(String(args.algorithm))
                ? String(args.algorithm)
                : 'linear_regression';
              if (!activeTableMeta?.id) {
                throw new Error(
                  'No active table loaded yet. Upload a CSV/JSON file or insert numeric records first.'
                );
              }
              const numericCols = (activeTableMeta.columns ?? [])
                .filter((c) => c.type === 'number')
                .map((c) => c.name);
              if (numericCols.length === 0) {
                throw new Error(
                  `Active table "${activeTableMeta.name}" has no numeric columns to train "${algo}".`
                );
              }
              const requestedTarget =
                typeof args.targetColumn === 'string' && numericCols.includes(args.targetColumn)
                  ? args.targetColumn
                  : numericCols[numericCols.length - 1];
              const requestedFeatures = Array.isArray(args.featureColumns)
                ? args.featureColumns.map(String).filter((f) => numericCols.includes(f))
                : [];
              const isSup =
                algo === 'linear_regression' ||
                algo === 'gradient_boosted_trees' ||
                algo === 'neural_network_mlp';
              const finalFeatures =
                requestedFeatures.length > 0
                  ? isSup
                    ? requestedFeatures.filter((f) => f !== requestedTarget)
                    : requestedFeatures
                  : isSup
                    ? numericCols.filter((c) => c !== requestedTarget).slice(0, 8)
                    : numericCols.slice(0, 8);

              if (isSup && finalFeatures.length === 0) {
                throw new Error(
                  `Supervised "${algo}" requires at least 2 numeric columns (features + target).`
                );
              }

              const hiddenUnits = Math.min(32, Math.max(4, Number(args.hiddenUnits) || 12));
              const epochs = Math.min(200, Math.max(20, Number(args.epochs) || 80));
              const clustersK = Math.min(8, Math.max(2, Number(args.clustersK) || 3));
              const algoLabel: Record<string, string> = {
                linear_regression: 'Automatic Ridge OLS Regression',
                gradient_boosted_trees: 'Automatic Gradient Boosted Trees (GBDT)',
                neural_network_mlp: 'Automatic Deep Learning MLP',
                kmeans_clustering: `Automatic K-Means++ (K=${clustersK})`,
                anomaly_isolation: 'Automatic Anomaly Isolation',
              };
              const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              clientActions.push({
                id: actionId,
                type: 'train_ml_pipeline',
                label: `${algoLabel[algo]} on "${activeTableMeta.name}"`,
                summary: isSup
                  ? `Target: ${requestedTarget} · Features: ${finalFeatures.join(', ')}`
                  : `Features: ${finalFeatures.join(', ')}`,
                payload: {
                  tableId: activeTableMeta.id,
                  algorithm: algo,
                  targetColumn: isSup ? requestedTarget : undefined,
                  featureColumns: finalFeatures,
                  hiddenUnits,
                  epochs,
                  clustersK,
                },
              });
              toolResult = {
                queued: true,
                tableName: activeTableMeta.name,
                algorithm: algo,
                targetColumn: isSup ? requestedTarget : null,
                featureColumns: finalFeatures,
              };
              summary = `Queued ${algoLabel[algo]} (${finalFeatures.length} feature(s)${
                isSup ? ` -> ${requestedTarget}` : ''
              }).`;
            } else if (name === 'clean_table_data') {
              if (!activeTableMeta?.id) {
                throw new Error('No active table loaded to clean.');
              }
              const deduplicate = args.deduplicate !== false;
              const imputeMissingMeans = args.imputeMissingMeans !== false;
              const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              clientActions.push({
                id: actionId,
                type: 'clean_table_data',
                label: `Auto-Clean "${activeTableMeta.name}"`,
                summary: [
                  deduplicate ? 'Deduplicate rows' : null,
                  imputeMissingMeans ? 'Impute numeric means' : null,
                ]
                  .filter(Boolean)
                  .join(' · '),
                payload: {
                  tableId: activeTableMeta.id,
                  deduplicate,
                  imputeMissingMeans,
                },
              });
              toolResult = {
                queued: true,
                tableName: activeTableMeta.name,
                deduplicate,
                imputeMissingMeans,
              };
              summary = `Queued automatic hygiene on "${activeTableMeta.name}".`;
            } else if (name === 'run_full_autopilot') {
              if (!activeTableMeta?.id) {
                throw new Error(
                  'No active table loaded yet. Upload a CSV/JSON file or create a table with records first so Full Autopilot can run.'
                );
              }
              const numericCols = (activeTableMeta.columns ?? [])
                .filter((c) => c.type === 'number')
                .map((c) => c.name);
              const preferredTarget =
                typeof args.targetColumn === 'string' && numericCols.includes(args.targetColumn)
                  ? args.targetColumn
                  : undefined;
              const includeDeepLearning = args.includeDeepLearning !== false;
              const deployAndRunWorkflow = args.deployAndRunWorkflow !== false;
              const navigateAfter = Boolean(args.navigateAfter);

              const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              clientActions.push({
                id: actionId,
                type: 'run_full_autopilot',
                label: `Full Autopilot on "${activeTableMeta.name}"`,
                summary: `Auto-Clean · Automatic OLS Regression${
                  includeDeepLearning ? ' & MLP Deep Learning' : ''
                }${deployAndRunWorkflow ? ' · Deploy & Execute Monitoring Workflow' : ''}`,
                payload: {
                  tableId: activeTableMeta.id,
                  targetColumn: preferredTarget,
                  includeDeepLearning,
                  deployAndRunWorkflow,
                  navigateAfter,
                },
              });
              toolResult = {
                queued: true,
                tableName: activeTableMeta.name,
                numericColumnsAvailable: numericCols,
                targetColumn: preferredTarget ?? 'auto-select',
                includeDeepLearning,
                deployAndRunWorkflow,
              };
              summary = `Queued end-to-end Full Autopilot across hygiene, automatic regression/ML, and automated workflows on "${activeTableMeta.name}".`;
            } else if (name === 'run_automl_benchmark') {
              if (!activeTableMeta?.id) {
                throw new Error(
                  'No active table loaded yet. Upload a CSV/JSON dataset first so AutoML can benchmark models.'
                );
              }
              const numericCols = (activeTableMeta.columns ?? [])
                .filter((c) => c.type === 'number')
                .map((c) => c.name);
              if (numericCols.length === 0) {
                throw new Error(
                  `Active table "${activeTableMeta.name}" has no numeric columns for AutoML.`
                );
              }
              const preferredTarget =
                typeof args.targetColumn === 'string' && numericCols.includes(args.targetColumn)
                  ? args.targetColumn
                  : undefined;
              const openBigDataHub = Boolean(args.openBigDataHub);
              const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              clientActions.push({
                id: actionId,
                type: 'run_automl_benchmark',
                label: `Run AutoML Leaderboard on "${activeTableMeta.name}"`,
                summary: `Compare OLS Linear Regression, Gradient Boosted Trees (GBDT), and Deep Learning MLP`,
                payload: {
                  tableId: activeTableMeta.id,
                  targetColumn: preferredTarget,
                  openBigDataHub,
                },
              });
              toolResult = {
                queued: true,
                tableName: activeTableMeta.name,
                numericColumnsAvailable: numericCols,
                targetColumn: preferredTarget ?? 'auto-select',
              };
              summary = `Queued competitive AutoML benchmark (OLS vs GBDT vs MLP) on "${activeTableMeta.name}".`;
            } else {
              throw new Error(`Unknown tool "${name}".`);
            }
          } catch (toolErr) {
            status = 'error';
            const errMsg = toolErr instanceof Error ? toolErr.message : 'Tool execution failed.';
            toolResult = { error: errMsg };
            summary = errMsg;
          }

          toolTrace.push({
            id: callId,
            toolName: name,
            args,
            resultSummary: summary,
            status,
            durationMs: Math.max(1, Math.round(performance.now() - toolStart)),
          });

          responseParts.push({
            functionResponse: {
              id: call.id,
              name,
              response: toolResult,
            },
          });
        }

        conversation.push({
          role: 'user',
          parts: responseParts,
        });
      }

      if (!finalReply) {
        finalReply =
          toolTrace.length > 0
            ? `Completed ${toolTrace.length} agentic tool step(s). Review the execution trace and workspace actions above.`
            : 'No response returned by the model.';
      }

      res.json({
        reply: finalReply,
        toolTrace,
        clientActions,
        groundingSources: Array.from(groundingMap.values()).slice(0, 8),
        rounds: roundsExecuted,
        model: MODEL_NAME,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // --- Gemini AI: Natural Language to Structured Database Query ---
  app.post('/api/ai/nl-query', async (req: Request, res: Response) => {
    const { query, columns } = req.body || {};
    if (typeof query !== 'string' || !query.trim() || !Array.isArray(columns) || columns.length === 0) {
      res.status(400).json({ error: 'Both a natural language query and table columns are required.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: [
            `Convert this business user's natural language database query into structured filter and sort instructions.`,
            `Available columns: ${JSON.stringify(columns.slice(0, 60))}`,
            `User query: "${query.trim().slice(0, 500)}"`,
          ].join('\n'),
          config: {
            systemInstruction:
              'Only reference column names that exist in the provided list. Choose operators from: eq, neq, gt, gte, lt, lte, contains. Keep explanation concise.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                explanation: { type: Type.STRING },
                filters: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      column: { type: Type.STRING },
                      operator: { type: Type.STRING },
                      value: { type: Type.STRING },
                    },
                    required: ['column', 'operator', 'value'],
                  },
                },
                sortBy: { type: Type.STRING },
                sortDir: { type: Type.STRING },
                aggregateColumn: { type: Type.STRING },
                aggregateFn: { type: Type.STRING },
              },
              required: ['explanation', 'filters'],
            },
          },
        })
      );

      const parsed = safeParseGeminiJson(response.text);
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // --- Gemini AI: NLP Text Intelligence Engine ---
  app.post('/api/ai/nlp', async (req: Request, res: Response) => {
    const { texts, sourceLabel } = req.body || {};
    if (!Array.isArray(texts) || texts.length === 0) {
      res.status(400).json({ error: 'Provide at least one text entry for NLP analysis.' });
      return;
    }

    const boundedTexts = texts
      .slice(0, 40)
      .map((t, idx) => `[#${idx + 1}] ${String(t || '').slice(0, 600)}`)
      .join('\n');

    try {
      const ai = getGeminiClient();
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Perform NLP analysis on the following user-provided business text entries from "${String(sourceLabel || 'User Text')}":\n\n${boundedTexts}`,
          config: {
            systemInstruction:
              'Analyze strictly the provided user texts. Do not hallucinate entities or topics absent from the text. Return accurate sentiment counts, key entities, themes, and executive takeaways.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                executiveSummary: { type: Type.STRING },
                overallSentiment: { type: Type.STRING },
                sentimentBreakdown: {
                  type: Type.OBJECT,
                  properties: {
                    positive: { type: Type.INTEGER },
                    neutral: { type: Type.INTEGER },
                    negative: { type: Type.INTEGER },
                  },
                  required: ['positive', 'neutral', 'negative'],
                },
                topTopics: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      topic: { type: Type.STRING },
                      mentions: { type: Type.INTEGER },
                      relevance: { type: Type.STRING },
                    },
                    required: ['topic', 'mentions', 'relevance'],
                  },
                },
                namedEntities: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      entity: { type: Type.STRING },
                      category: { type: Type.STRING },
                      context: { type: Type.STRING },
                    },
                    required: ['entity', 'category', 'context'],
                  },
                },
                recordScores: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      index: { type: Type.INTEGER },
                      sentiment: { type: Type.STRING },
                      intent: { type: Type.STRING },
                      keyPhrase: { type: Type.STRING },
                    },
                    required: ['index', 'sentiment', 'intent', 'keyPhrase'],
                  },
                },
              },
              required: [
                'executiveSummary',
                'overallSentiment',
                'sentimentBreakdown',
                'topTopics',
                'namedEntities',
                'recordScores',
              ],
            },
          },
        })
      );

      const parsed = safeParseGeminiJson(response.text);
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // --- Gemini AI: Multi-Step Agentic AI Orchestrator ---
  app.post('/api/ai/agent', async (req: Request, res: Response) => {
    const { objective, datasetSummary, mlSummary } = req.body || {};
    if (typeof objective !== 'string' || !objective.trim()) {
      res.status(400).json({ error: 'An agentic objective is required.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: [
            `Objective: ${objective.trim().slice(0, 1200)}`,
            `User Dataset Computed Telemetry: ${JSON.stringify(datasetSummary ?? {}).slice(0, 20000)}`,
            `Trained ML Pipeline Results: ${JSON.stringify(mlSummary ?? null).slice(0, 6000)}`,
          ].join('\n\n'),
          config: {
            systemInstruction: [
              'You are an autonomous multi-step Agentic AI workflow planner for business data & ML engineering.',
              'Ground every reasoning step, finding, and recommendation strictly in the provided user dataset statistics and ML metrics.',
              'Produce 4 concrete analytical agent steps (Data Quality Audit, Statistical & Pattern Discovery, ML / Deep Learning Synthesis, Automated Action Plan), concrete business recommendations, and a suggested automated workflow trigger rule.',
            ].join(' '),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                executiveBrief: { type: Type.STRING },
                steps: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      phase: { type: Type.STRING },
                      toolUsed: { type: Type.STRING },
                      observation: { type: Type.STRING },
                      outcome: { type: Type.STRING },
                    },
                    required: ['phase', 'toolUsed', 'observation', 'outcome'],
                  },
                },
                recommendations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      priority: { type: Type.STRING },
                      title: { type: Type.STRING },
                      rationale: { type: Type.STRING },
                      expectedImpact: { type: Type.STRING },
                    },
                    required: ['priority', 'title', 'rationale', 'expectedImpact'],
                  },
                },
                suggestedWorkflow: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    triggerType: { type: Type.STRING },
                    actionSummary: { type: Type.STRING },
                  },
                  required: ['name', 'triggerType', 'actionSummary'],
                },
              },
              required: ['executiveBrief', 'steps', 'recommendations', 'suggestedWorkflow'],
            },
          },
        })
      );

      const parsed = safeParseGeminiJson(response.text);
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // --- Gemini AI: ML & Deep Learning Pipeline Advisor ---
  app.post('/api/ai/ml-advisor', async (req: Request, res: Response) => {
    const { runSummary } = req.body || {};
    if (!runSummary || typeof runSummary !== 'object') {
      res.status(400).json({ error: 'ML pipeline summary is required.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Evaluate this machine learning / deep learning model run trained on the user's dataset and provide plain-English interpretation, overfitting/bias diagnostics, and concrete next steps:\n\n${JSON.stringify(runSummary).slice(0, 12000)}`,
          config: {
            systemInstruction:
              'Provide concise, rigorous ML engineering feedback strictly based on the actual metrics provided. Never invent metrics.',
          },
        })
      );

      res.json({ advice: response.text ?? '' });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // --- Gemini AI: Deep Research & XAI Model Card Synthesizer ---
  app.post('/api/ai/deep-lab-brief', async (req: Request, res: Response) => {
    const { labContext, profileSummary } = req.body || {};
    if (!labContext || typeof labContext !== 'object') {
      res.status(400).json({ error: 'Deep lab experiment context is required.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: [
            'Synthesize these real computed deep learning, XAI SHAP, counterfactual, PCA, drift, and A/B hypothesis results into a structured Executive AI Model Card and User Integration Action Plan:',
            profileSummary ? `User Profile Context:\n${JSON.stringify(profileSummary).slice(0, 2000)}` : '',
            `Computed Experiment Artifacts:\n${JSON.stringify(labContext).slice(0, 14000)}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
          config: {
            systemInstruction:
              'You are a Principal AI Research Scientist and MLOps Architect. Ground every claim strictly in the provided metrics. Never fabricate numbers or columns.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                modelCardTitle: { type: Type.STRING },
                executiveSummary: { type: Type.STRING },
                architectureInsights: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                featureRecommendations: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                riskFlags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                integrationActions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      channel: { type: Type.STRING },
                      triggerCondition: { type: Type.STRING },
                      recommendedAction: { type: Type.STRING },
                    },
                    required: ['channel', 'triggerCondition', 'recommendedAction'],
                  },
                },
              },
              required: [
                'modelCardTitle',
                'executiveSummary',
                'architectureInsights',
                'featureRecommendations',
                'riskFlags',
                'integrationActions',
              ],
            },
          },
        })
      );

      const parsed = safeParseGeminiJson(response.text);
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // --- Structured JSON 404 & Error Handlers for /api/* ---
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const syntaxErr = err as { status?: number; type?: string; message?: string };
    if (syntaxErr?.type === 'entity.parse.failed' || syntaxErr?.status === 400) {
      res.status(400).json({ error: 'Malformed JSON request payload.' });
      return;
    }
    if (syntaxErr?.type === 'entity.too.large' || syntaxErr?.status === 413) {
      res.status(413).json({ error: 'Request payload exceeds the 5 MB limit.' });
      return;
    }
    if (req.path.startsWith('/api/')) {
      console.error('Unhandled API error:', err);
      res.status(500).json({ error: 'Internal server error.' });
      return;
    }
    next(err);
  });

  const httpServer = http.createServer(app);

  // --- Vite Dev Middleware or Static Production Build ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`DataForge Studio server running at http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = () => {
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore close errors
      }
    }
    sseClients.clear();
    httpServer.close(() => process.exit(0));
  };
  process.once('SIGINT', gracefulShutdown);
  process.once('SIGTERM', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start DataForge Studio server:', err);
  process.exit(1);
});
