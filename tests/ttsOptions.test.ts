import assert from 'node:assert/strict';
import test from 'node:test';
import { synthesizeSpeech } from '../worker/tts';
import { chunkCacheKey } from '../worker/generate';
import { readEnv } from '../worker/env';

function captureBody(): { fetcher: typeof fetch; body: () => Record<string, unknown> } {
  let seen: Record<string, unknown> = {};
  const fetcher = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    seen = JSON.parse(String(init?.body));
    return new Response(Buffer.from([0, 1, 2, 3]), { status: 200 });
  }) as typeof fetch;
  return { fetcher, body: () => seen };
}

test('provider options travel with the speech request', async () => {
  const capture = captureBody();

  await synthesizeSpeech({
    baseUrl: 'http://speech.test',
    model: 'irodori-tts',
    voice: 'narrator-a',
    text: 'こんにちは。',
    options: { irodori: { style_caption: '落ち着いた語り。', num_steps: 16 } },
    fetchImpl: capture.fetcher,
  });

  assert.deepEqual(capture.body().irodori, {
    style_caption: '落ち着いた語り。',
    num_steps: 16,
  });
});

test('provider options cannot replace the OpenAI request fields', async () => {
  const capture = captureBody();

  await synthesizeSpeech({
    baseUrl: 'http://speech.test',
    model: 'irodori-tts',
    voice: 'narrator-a',
    text: 'こんにちは。',
    options: { model: 'other', voice: 'other', input: 'other', response_format: 'mp3' },
    fetchImpl: capture.fetcher,
  });

  const body = capture.body();
  assert.equal(body.model, 'irodori-tts');
  assert.equal(body.voice, 'narrator-a');
  assert.equal(body.input, 'こんにちは。');
  assert.equal(body.response_format, 'wav');
});

test('VOICESTUDIO_OPTIONS is parsed as an object and bad JSON is ignored', () => {
  assert.deepEqual(
    readEnv({ VOICESTUDIO_OPTIONS: '{"irodori":{"style_caption":"静かに。"}}' }).options,
    { irodori: { style_caption: '静かに。' } }
  );
  assert.deepEqual(readEnv({ VOICESTUDIO_OPTIONS: 'not json' }).options, {});
  assert.deepEqual(readEnv({ VOICESTUDIO_OPTIONS: '[1,2]' }).options, {});
  assert.deepEqual(readEnv({}).options, {});
});

test('BAKU_TTS_TAGS accepts only the known tag styles', () => {
  assert.equal(readEnv({ BAKU_TTS_TAGS: 'irodori' }).tagStyle, 'irodori');
  assert.equal(readEnv({ BAKU_TTS_TAGS: ' IRODORI ' }).tagStyle, 'irodori');
  assert.equal(readEnv({ BAKU_TTS_TAGS: 'whatever' }).tagStyle, '');
  assert.equal(readEnv({}).tagStyle, '');
});

test('the chunk cache separates different provider options', () => {
  const base = { model: 'irodori-tts', voice: 'narrator-a', text: 'こんにちは。' };

  assert.equal(chunkCacheKey({ ...base, options: {} }), chunkCacheKey(base));
  assert.equal(
    chunkCacheKey({ ...base, options: { irodori: { style_caption: 'a', num_steps: 16 } } }),
    chunkCacheKey({ ...base, options: { irodori: { num_steps: 16, style_caption: 'a' } } })
  );
  assert.notEqual(
    chunkCacheKey({ ...base, options: { irodori: { style_caption: 'a' } } }),
    chunkCacheKey({ ...base, options: { irodori: { style_caption: 'b' } } })
  );
});
