import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig, loadEnv } from 'vite';

interface GenAiSchemaNode {
  type?: string;
  description?: string;
  enum?: string[];
  properties?: Record<string, GenAiSchemaNode>;
  items?: GenAiSchemaNode;
  required?: string[];
}

interface GenAiTurnPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

interface GenAiContentTurn {
  role: 'user' | 'model';
  parts: GenAiTurnPart[];
}

interface GeminiBridgeRequestPayload {
  requestId?: string;
  model?: string;
  contents?: GenAiContentTurn[];
  config?: {
    systemInstruction?: string;
    responseMimeType?: string;
    responseSchema?: GenAiSchemaNode;
  };
}

function toStrictJsonSchema(
  node: GenAiSchemaNode | undefined
): Record<string, unknown> {
  if (!node) return { type: 'string' };
  const normalizedType = (node.type || 'STRING').toLowerCase();
  const out: Record<string, unknown> = { type: normalizedType };

  if (node.description) {
    out.description = node.description;
  }
  if (Array.isArray(node.enum) && node.enum.length > 0) {
    out.enum = node.enum;
  }

  if (normalizedType === 'object') {
    const props: Record<string, unknown> = {};
    const propEntries = Object.entries(node.properties || {});
    for (const [key, child] of propEntries) {
      props[key] = toStrictJsonSchema(child);
    }
    out.properties = props;
    out.required = Array.isArray(node.required)
      ? node.required
      : propEntries.map(([k]) => k);
    out.additionalProperties = false;
  } else if (normalizedType === 'array') {
    out.items = toStrictJsonSchema(node.items);
  }

  return out;
}

function toBearerChatMessages(
  systemInstruction: string | undefined,
  contents: GenAiContentTurn[]
): Array<Record<string, unknown>> {
  const messages: Array<Record<string, unknown>> = [];
  if (systemInstruction && systemInstruction.trim()) {
    messages.push({
      role: 'system',
      content: systemInstruction,
    });
  }

  for (const turn of contents) {
    const role = turn.role === 'model' ? 'assistant' : 'user';
    const hasInlineMedia = turn.parts.some((p) => Boolean(p.inlineData));

    if (!hasInlineMedia) {
      const joinedText = turn.parts
        .map((p) => p.text || '')
        .filter(Boolean)
        .join('\n\n');
      messages.push({ role, content: joinedText || ' ' });
    } else {
      const contentBlocks: Array<Record<string, unknown>> = [];
      for (const part of turn.parts) {
        if (part.text) {
          contentBlocks.push({ type: 'text', text: part.text });
        } else if (part.inlineData) {
          contentBlocks.push({
            type: 'image_url',
            image_url: {
              url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
            },
          });
        }
      }
      messages.push({ role, content: contentBlocks });
    }
  }

  return messages;
}

async function callGeminiViaBearerCompat(params: {
  apiKey: string;
  models: string[];
  contents: GenAiContentTurn[];
  systemInstruction?: string;
  responseSchema?: GenAiSchemaNode;
}): Promise<{ text: string; model: string }> {
  const { apiKey, models, contents, systemInstruction, responseSchema } = params;
  const messages = toBearerChatMessages(systemInstruction, contents);
  const strictSchema = responseSchema ? toStrictJsonSchema(responseSchema) : null;

  let lastError: Error | null = null;

  for (const candidateModel of models) {
    try {
      const supportsReasoningEffort =
        candidateModel.startsWith('gemini-3.6') ||
        candidateModel.startsWith('gemini-3.8') ||
        candidateModel.startsWith('gemini-3.5') ||
        candidateModel.startsWith('gemini-3.1');

      const bodyPayload: Record<string, unknown> = {
        model: candidateModel,
        messages,
      };

      if (supportsReasoningEffort) {
        bodyPayload.reasoning_effort = 'low';
      }

      if (strictSchema) {
        bodyPayload.response_format = {
          type: 'json_schema',
          json_schema: {
            name: 'create_os_structured_output',
            strict: true,
            schema: strictSchema,
          },
        };
      }

      const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        {
          method: 'POST',
          signal: AbortSignal.timeout(35_000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(bodyPayload),
        }
      );

      if (!response.ok) {
        const errText = await response.text();
        const isRetryable =
          response.status === 404 ||
          response.status === 429 ||
          response.status === 500 ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504;
        lastError = new Error(
          `Gemini (${candidateModel}) HTTP ${response.status}: ${errText.slice(0, 320)}`
        );
        if (isRetryable) {
          continue;
        }
        throw lastError;
      }

      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = json.choices?.[0]?.message?.content ?? '';
      if (!text.trim()) {
        lastError = new Error(`Empty response from ${candidateModel}`);
        continue;
      }
      return { text, model: candidateModel };
    } catch (err) {
      lastError =
        err instanceof Error ? err : new Error('Gemini Bearer request failed');
      const isTimeout =
        lastError.name === 'TimeoutError' ||
        lastError.message.toLowerCase().includes('aborted') ||
        lastError.message.toLowerCase().includes('timeout');
      if (isTimeout) {
        continue;
      }
    }
  }

  throw lastError ?? new Error('All Gemini 3.x models failed to respond.');
}

async function executeServerGeminiCall(
  parsed: GeminiBridgeRequestPayload,
  loadedEnv: Record<string, string>
): Promise<{ text: string; model: string }> {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    loadedEnv.GEMINI_API_KEY ||
    loadedEnv.API_KEY ||
    loadedEnv.VITE_GEMINI_API_KEY ||
    ''
  ).trim();

  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY / API_KEY is not configured in the environment.'
    );
    (err as Error & { code?: string }).code = 'MISSING_API_KEY';
    throw err;
  }

  const requestedModel =
    parsed.model ||
    process.env.GEMINI_MODEL ||
    loadedEnv.GEMINI_MODEL ||
    'gemini-3.6-flash';

  const fallbackModels = Array.from(
    new Set([
      requestedModel,
      'gemini-3.6-flash',
      'gemini-3.8-flash',
      'gemini-3.1-flash-lite',
      'gemini-flash-lite-latest',
    ])
  );

  if (apiKey.startsWith('AIza')) {
    const ai = new GoogleGenAI({ apiKey });
    let lastSdkErr: unknown = null;
    for (const candidateModel of fallbackModels) {
      try {
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents:
            parsed.contents as Parameters<
              typeof ai.models.generateContent
            >[0]['contents'],
          config:
            parsed.config as Parameters<
              typeof ai.models.generateContent
            >[0]['config'],
        });
        return { text: response.text ?? '', model: candidateModel };
      } catch (sdkErr) {
        lastSdkErr = sdkErr;
      }
    }
    throw lastSdkErr instanceof Error
      ? lastSdkErr
      : new Error('Gemini SDK call failed');
  }

  return callGeminiViaBearerCompat({
    apiKey,
    models: fallbackModels,
    contents: parsed.contents || [],
    systemInstruction: parsed.config?.systemInstruction,
    responseSchema: parsed.config?.responseSchema,
  });
}

function geminiServerBridgePlugin(loadedEnv: Record<string, string>): Plugin {
  const handleGeminiHttpRequest = async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void
  ) => {
    if (!req.url || !req.url.startsWith('/api/gemini')) {
      next();
      return;
    }

    if (req.method === 'GET' && req.url.startsWith('/api/gemini/status')) {
      const hasKey = Boolean(
        (
          process.env.GEMINI_API_KEY ||
          process.env.API_KEY ||
          process.env.VITE_GEMINI_API_KEY ||
          loadedEnv.GEMINI_API_KEY ||
          loadedEnv.API_KEY ||
          loadedEnv.VITE_GEMINI_API_KEY ||
          ''
        ).trim()
      );
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ configured: hasKey }));
      return;
    }

    if (req.method === 'GET' && req.url.startsWith('/api/gemini/invoke')) {
      try {
        const urlObj = new URL(req.url, 'http://localhost:5173');
        const encoded = urlObj.searchParams.get('q') || '';
        const decodedJson = Buffer.from(encoded, 'base64').toString('utf-8');
        const parsed = JSON.parse(
          decodedJson || '{}'
        ) as GeminiBridgeRequestPayload;
        const result = await executeServerGeminiCall(parsed, loadedEnv);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(result));
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unexpected Gemini API error';
        const code = (err as Error & { code?: string })?.code;
        res.statusCode = code === 'MISSING_API_KEY' ? 503 : 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: message, code }));
      }
      return;
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      return;
    }

    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', async () => {
      try {
        const rawBody = Buffer.concat(chunks).toString('utf-8');
        const parsed = JSON.parse(
          rawBody || '{}'
        ) as GeminiBridgeRequestPayload;
        const result = await executeServerGeminiCall(parsed, loadedEnv);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(result));
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unexpected Gemini API error';
        const code = (err as Error & { code?: string })?.code;
        res.statusCode = code === 'MISSING_API_KEY' ? 503 : 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: message, code }));
      }
    });
  };

  return {
    name: 'create-os-gemini-bridge',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void handleGeminiHttpRequest(req, res, next);
      });

      // Official Vite WebSocket custom event fallback for strict HTTP-filtered preview proxies
      server.ws.on(
        'create-os:gemini-req',
        async (data: GeminiBridgeRequestPayload, client) => {
          const requestId = data?.requestId || '';
          try {
            const result = await executeServerGeminiCall(data, loadedEnv);
            client.send('create-os:gemini-res', {
              requestId,
              ok: true,
              text: result.text,
              model: result.model,
            });
          } catch (err) {
            const message =
              err instanceof Error
                ? err.message
                : 'Unexpected Gemini API error';
            const code = (err as Error & { code?: string })?.code;
            client.send('create-os:gemini-res', {
              requestId,
              ok: false,
              error: message,
              code,
            });
          }
        }
      );
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void handleGeminiHttpRequest(req, res, next);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const clientApiKey = env.VITE_GEMINI_API_KEY || '';

  return {
    plugins: [react(), tailwindcss(), geminiServerBridgePlugin(env)],
    server: {
      host: '0.0.0.0',
      allowedHosts: true,
      cors: true,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host: '0.0.0.0',
      allowedHosts: true,
      cors: true,
    },
    define: {
      'process.env.API_KEY': JSON.stringify(clientApiKey),
    },
  };
});
