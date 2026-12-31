const test = require('node:test');
const assert = require('node:assert/strict');

const keys = ['GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'AI_MODEL', 'OPENAI_BASE_URL'];
const all = { GROQ_API_KEY: 'groq-test', GEMINI_API_KEY: 'gemini-test', OPENAI_API_KEY: 'openai-test' };
const GROQ = 'api.groq.com', GEMINI = 'generativelanguage.googleapis.com', OPENAI = 'api.openai.com';
const request = { messages: [{ role: 'user', content: 'Hello' }], temperature: 0.2 };

/** Loads the client with no remembered rate limits, and answers its requests from `replies` by host. */
const withProviders = async (env, replies, run) => {
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const warn = console.warn;
  console.warn = () => {};
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, env);
  const path = require.resolve('../dist/utils/aiClient.js');
  delete require.cache[path];
  const ai = require(path);
  const calls = [];
  const fetch = async (url, init) => {
    const host = new URL(url).hostname;
    calls.push({ host, key: new Headers(init.headers).get('authorization'), body: JSON.parse(init.body) });
    const reply = replies[host];
    if (typeof reply === 'function') return reply(init);
    const { status = 200, headers = {} } = reply || {};
    const body = status === 200 ? { choices: [{ message: { content: host } }] } : { error: { message: `secret detail from ${host}` } };
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  };
  const send = async (options = {}, requestOptions) =>
    (await ai.createAIClient({ fetch, ...options }).chat.completions.create(request, requestOptions)).choices[0].message.content;
  try { await run({ ai, send, calls, hosts: () => calls.map(call => call.host), replies }); } finally {
    console.warn = warn;
    for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  }
};

test('a Groq key comes first and only goes to Groq', () => withProviders(all, {}, async ({ send, calls }) => {
  assert.equal(await send(), GROQ);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].key, 'Bearer groq-test');
  assert.deepEqual(calls[0].body, { ...request, model: 'openai/gpt-oss-120b', reasoning_effort: 'low' });
}));

test('without a Groq key, Gemini is used, then OpenAI', async () => {
  await withProviders({ GEMINI_API_KEY: 'gemini-test', OPENAI_API_KEY: 'openai-test' }, {}, async ({ ai, send, calls }) => {
    assert.equal(await send(), GEMINI);
    assert.equal(calls[0].key, 'Bearer gemini-test');
    assert.match(ai.aiModel(), /^gemini-/);
  });
  await withProviders({ OPENAI_API_KEY: 'openai-test' }, {}, async ({ send, calls }) => {
    assert.equal(await send(), OPENAI);
    assert.equal(calls[0].key, 'Bearer openai-test');
    assert.equal(calls[0].body.model, 'gpt-4o');
  });
});

test('a 429 from Groq is answered by Gemini with its own key and model options', () =>
  withProviders(all, { [GROQ]: { status: 429 } }, async ({ send, calls, hosts }) => {
    assert.equal(await send(), GEMINI);
    assert.deepEqual(hosts(), [GROQ, GEMINI]);
    assert.equal(calls[1].key, 'Bearer gemini-test');
    assert.match(calls[1].body.model, /^gemini-/);
    assert.equal('reasoning_effort' in calls[1].body, false);
    assert.deepEqual(calls[1].body.messages, request.messages);
  }));

test('success metadata follows the provider that answered and the log contains only routing fields', t =>
  withProviders({ ...all, AI_MODEL: 'groq/custom-model' }, { [GROQ]: { status: 429 } }, async ({ ai, calls }) => {
    const info = t.mock.method(console, 'info', () => {});
    const client = ai.createAIClient({ fetch: async (url, init) => {
      const host = new URL(url).hostname;
      calls.push(host);
      const status = host === GROQ ? 429 : 200;
      return new Response(JSON.stringify(status === 200
        ? { model: 'response-alias', choices: [{ message: { content: 'Private completion' } }] }
        : { error: { message: 'Rate limited' } }), { status, headers: { 'content-type': 'application/json' } });
    } });
    const { routing, completion } = await client.chat.completions.createWithProvider({
      messages: [{ role: 'user', content: 'Private CV and job description' }],
    });
    assert.deepEqual(calls, [GROQ, GEMINI]);
    assert.deepEqual(routing, { provider: 'gemini', model: 'gemini-3.5-flash-lite' });
    assert.equal(info.mock.callCount(), 0);
    ai.logSuccessfulTailoring({ ...routing, completion });
    assert.deepEqual(info.mock.calls.map(call => call.arguments), [
      ['[tailoring] completed', '{"provider":"gemini","model":"gemini-3.5-flash-lite"}'],
    ]);
  }));

test('server errors and lost connections move on, trying each provider once', () =>
  withProviders(all, { [GROQ]: { status: 503 }, [GEMINI]: () => { throw new TypeError('fetch failed'); } }, async ({ send, hosts }) => {
    assert.equal(await send(), OPENAI);
    assert.deepEqual(hosts(), [GROQ, GEMINI, OPENAI]);
  }));

for (const status of [400, 401]) {
  test(`a ${status} is not retried elsewhere`, () => withProviders(all, { [GROQ]: { status } }, async ({ send, hosts }) => {
    await assert.rejects(send(), error => error.status === status);
    assert.deepEqual(hosts(), [GROQ]);
  }));
}

test('a rate-limited provider is skipped until retry-after has passed', t => withProviders(all, { [GROQ]: { status: 429, headers: { 'retry-after': '120' } } }, async ({ send, hosts, replies }) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  await send();
  replies[GROQ] = {};
  t.mock.timers.setTime(1_800_000_000_000 + 119_000);
  assert.equal(await send(), GEMINI);
  assert.deepEqual(hosts(), [GROQ, GEMINI, GEMINI]);
  t.mock.timers.setTime(1_800_000_000_000 + 121_000);
  assert.equal(await send(), GROQ);
}));

test('retry-after may be a date', () => withProviders(all, { [GROQ]: { status: 429, headers: { 'retry-after': new Date(Date.now() + 60_000).toUTCString() } } }, async ({ send, hosts }) => {
  await send(); await send();
  assert.deepEqual(hosts(), [GROQ, GEMINI, GEMINI]);
}));

test('when every provider is rate limited, the message is clear and names no provider', () => {
  const limited = { status: 429, headers: { 'retry-after': '60' } };
  return withProviders(all, { [GROQ]: limited, [GEMINI]: limited, [OPENAI]: limited }, async ({ ai, send, calls }) => {
    // The second time, no provider is asked at all.
    for (let attempt = 0; attempt < 2; attempt++) {
      const error = await send().catch(caught => caught);
      assert.ok(error instanceof ai.AIBusyError);
      const sent = {};
      const res = { status(code) { sent.status = code; return this; }, json(body) { sent.body = body; } };
      assert.equal(ai.sendIfBusy(error, res), true);
      assert.equal(sent.status, 503);
      assert.match(sent.body.message, /busy.*try again later/i);
      assert.doesNotMatch(JSON.stringify(sent), /groq|gemini|openai|google|secret|429/i);
    }
    assert.equal(calls.length, 3);
    assert.equal(ai.sendIfBusy(new Error('other'), {}), false);
  });
});

test('an outage without any rate limit keeps its original error', () =>
  withProviders({ GROQ_API_KEY: 'groq-test' }, { [GROQ]: { status: 500 } }, async ({ send }) => assert.rejects(send(), error => error.status === 500)));

const hang = init => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));

test('a cancelled request is not sent to another provider', () => withProviders(all, { [GROQ]: hang }, async ({ send, hosts }) => {
  const abort = new AbortController();
  setTimeout(() => abort.abort(), 20);
  await assert.rejects(send({}, { signal: abort.signal }));
  assert.deepEqual(hosts(), [GROQ]);
}));

test("the caller's timeout covers every attempt together", () => withProviders(all, { [GROQ]: hang }, async ({ send, hosts }) => {
  const started = Date.now();
  await assert.rejects(send({ timeout: 100 }));
  assert.ok(Date.now() - started < 1000);
  assert.deepEqual(hosts(), [GROQ]);
}));

test('AI_MODEL overrides only the first provider\'s model', () => withProviders({ ...all, AI_MODEL: 'other-model' }, { [GROQ]: { status: 429 } }, async ({ ai, send, calls }) => {
  assert.equal(ai.aiModel(), 'other-model');
  await send();
  assert.equal(calls[0].body.model, 'other-model');
  assert.match(calls[1].body.model, /^gemini-/);
}));

test('no key fails clearly', () => withProviders({}, {}, async ({ ai }) => assert.throws(() => ai.createAIClient(), /No AI provider key/)));
