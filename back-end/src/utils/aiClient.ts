import OpenAI, { type ClientOptions } from 'openai';

// All three accept the same requests, so one client serves them. The first with a key is used.
// Groq's Qwen model follows the tailoring prompt best, but its free tier allows only 1,000 output
// tokens a minute, which one or two requests use up.
const PROVIDERS = [
  { key: 'GROQ_API_KEY', baseURL: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b' },
  { key: 'GEMINI_API_KEY', baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: 'gemini-3.5-flash-lite' },
  { key: 'OPENAI_API_KEY', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o' },
];

// Read on each call because .env is loaded after this module.
const provider = () => PROVIDERS.find(({ key }) => process.env[key]) || PROVIDERS[PROVIDERS.length - 1];

export const aiModel = () => process.env.AI_MODEL || provider().model;

/** Groq's models can think before replying, which uses up the reply limit, so keep that off or short. */
export const modelOptions = () => {
  const model = aiModel();
  if (model.includes('gpt-oss')) return { model, reasoning_effort: 'low' as const };
  // Groq accepts "none" for Qwen; the OpenAI types do not list it.
  if (model.startsWith('qwen/')) return { model, reasoning_effort: 'none' as unknown as 'low' };
  return { model };
};

export const createAIClient = (options: Pick<ClientOptions, 'timeout' | 'maxRetries'> = {}) => {
  const { key, baseURL } = provider();
  return new OpenAI({ ...options, apiKey: process.env[key], baseURL });
};
