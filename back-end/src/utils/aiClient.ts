import type { Response } from 'express';
import OpenAI, { APIConnectionError, APIError, type ClientOptions } from 'openai';
import type { ChatCompletionCreateParamsNonStreaming } from 'openai/resources/chat/completions';

// All three accept the same requests, so one client serves them. They are tried in this order.
// Groq's Qwen model follows the tailoring prompt best, but its free tier allows only 1,000 output
// tokens a minute, which one or two requests use up.
const PROVIDERS = [
  { provider: 'groq', key: 'GROQ_API_KEY', baseURL: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b' },
  { provider: 'gemini', key: 'GEMINI_API_KEY', baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: 'gemini-3.5-flash-lite' },
  { provider: 'openai', key: 'OPENAI_API_KEY', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o' },
];
const DEFAULT_TIMEOUT_MS = 10 * 60_000;
const MAX_WAIT_MS = 24 * 60 * 60_000;

/** AI_MODEL names a model of the first provider, so the others keep their own. */
const configured = () => PROVIDERS.filter(({ key }) => process.env[key])
  .map((provider, index) => ({ ...provider, model: (index === 0 && process.env.AI_MODEL) || provider.model }));

export const aiModel = () => configured()[0]?.model || process.env.AI_MODEL || PROVIDERS[PROVIDERS.length - 1].model;

/** Groq's models can think before replying, which uses up the reply limit, so keep that off or short. */
const modelOptions = (model: string) => {
  if (model.includes('gpt-oss')) return { model, reasoning_effort: 'low' as const };
  // Groq accepts "none" for Qwen; the OpenAI types do not list it.
  if (model.startsWith('qwen/')) return { model, reasoning_effort: 'none' as unknown as 'low' };
  return { model };
};

/** No provider could answer, and at least one was rate limited. The message is safe to show. */
export class AIBusyError extends Error {
  constructor() { super('The AI service is busy right now. Please try again later.'); }
}

/** Answers a request that failed because the AI is busy. Returns false for any other error. */
export function sendIfBusy(error: unknown, res: Response, extra: Record<string, unknown> = {}): boolean {
  if (!(error instanceof AIBusyError)) return false;
  res.status(503).json({ message: error.message, code: 'AI_BUSY', ...extra });
  return true;
}

/** When each rate-limited provider accepts requests again. Kept in memory, so a restart clears it. */
const limitedUntil = new Map<string, number>();

function retryAt(headers: APIError['headers']): number {
  const value = headers?.['retry-after'];
  if (!value) return 0;
  const wait = Number.isFinite(Number(value)) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return wait > 0 ? Date.now() + Math.min(wait, MAX_WAIT_MS) : 0;
}

const unavailable = (error: unknown) => error instanceof APIConnectionError ||
  (error instanceof APIError && (error.status === 429 || (error.status ?? 0) >= 500));

type Request = Omit<ChatCompletionCreateParamsNonStreaming, 'model' | 'reasoning_effort'>;
type RequestOptions = { signal?: AbortSignal };
type AIRouting = { provider: string; model: string };

export function logSuccessfulTailoring({ provider, model }: AIRouting): void {
  console.info('[tailoring] completed', JSON.stringify({ provider, model }));
}

export function logSuccessfulImport({ provider, model }: AIRouting): void {
  console.info('[cv-import] completed', JSON.stringify({ provider, model }));
}

/**
 * Sends a request to the first available provider, and to the next one when that provider is rate
 * limited or down. Each is tried once. `timeout` covers all attempts together.
 */
export const createAIClient = ({ timeout = DEFAULT_TIMEOUT_MS, fetch }: Pick<ClientOptions, 'fetch'> & { timeout?: number } = {}) => {
  const providers = configured();
  if (!providers.length) throw new Error('No AI provider key is set.');

  const createWithProvider = async (request: Request, { signal }: RequestOptions = {}) => {
    const deadline = Date.now() + timeout;
    let rateLimited = false;
    let failure: unknown;
    for (const { provider, key, baseURL, model } of providers) {
      if ((limitedUntil.get(key) ?? 0) > Date.now()) { rateLimited = true; continue; }
      const remaining = deadline - Date.now();
      if (failure && remaining <= 0) break;
      try {
        const client = new OpenAI({ apiKey: process.env[key], baseURL, fetch, timeout: remaining, maxRetries: 0 });
        const completion = await client.chat.completions.create({ ...request, ...modelOptions(model) }, { signal });
        // Use the model selected for the successful attempt. Only routing configuration enters the log.
        return { completion, routing: { provider, model } };
      } catch (error) {
        if (signal?.aborted || !unavailable(error)) throw error;
        const { status, headers } = error as APIError;
        if (status === 429) { rateLimited = true; limitedUntil.set(key, retryAt(headers)); }
        console.warn(`[ai] ${new URL(baseURL).hostname} is unavailable (${status ?? 'no connection'})`);
        failure = error;
      }
    }
    throw rateLimited ? new AIBusyError() : failure;
  };
  const create = async (request: Request, options?: RequestOptions) => (await createWithProvider(request, options)).completion;
  return { chat: { completions: { create, createWithProvider } } };
};
