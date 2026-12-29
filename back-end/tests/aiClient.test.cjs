const test = require('node:test');
const assert = require('node:assert/strict');
const { aiModel, createAIClient, modelOptions } = require('../dist/utils/aiClient.js');

const keys = ['GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'AI_MODEL', 'OPENAI_BASE_URL'];
const withEnv = (values, run) => {
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, values);
  try { run(); } finally {
    for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  }
};

test('a Groq key comes first and only goes to Groq', () => withEnv({ GROQ_API_KEY: 'groq-test', GEMINI_API_KEY: 'gemini-test', OPENAI_API_KEY: 'openai-test' }, () => {
  const client = createAIClient();
  assert.equal(new URL(client.baseURL).hostname, 'api.groq.com');
  assert.equal(client.apiKey, 'groq-test');
  assert.deepEqual(modelOptions(), { model: 'openai/gpt-oss-120b', reasoning_effort: 'low' });
}));

test('a Gemini key sends requests to Google, never to OpenAI', () => withEnv({ GEMINI_API_KEY: 'gemini-test', OPENAI_API_KEY: 'openai-test' }, () => {
  const client = createAIClient({ timeout: 1234, maxRetries: 0 });
  assert.equal(new URL(client.baseURL).hostname, 'generativelanguage.googleapis.com');
  assert.equal(client.apiKey, 'gemini-test');
  assert.equal(client.timeout, 1234);
  assert.equal(client.maxRetries, 0);
  assert.match(aiModel(), /^gemini-/);
}));

test('with only an OpenAI key, OpenAI is used and never receives another key', () => withEnv({ OPENAI_API_KEY: 'openai-test' }, () => {
  const client = createAIClient();
  assert.equal(new URL(client.baseURL).hostname, 'api.openai.com');
  assert.equal(client.apiKey, 'openai-test');
  assert.deepEqual(modelOptions(), { model: 'gpt-4o' });
}));

test('AI_MODEL overrides the default model', () => withEnv({ GEMINI_API_KEY: 'gemini-test', AI_MODEL: 'other-model' }, () => assert.equal(aiModel(), 'other-model')));

test('no key fails clearly', () => withEnv({}, () => assert.throws(() => createAIClient())));
