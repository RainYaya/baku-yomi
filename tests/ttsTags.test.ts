import assert from 'node:assert/strict';
import test from 'node:test';
import { deliveryTag, speechChunks } from '../worker/tags';
import { chunkText } from '../worker/timeline';

/** The text a single-chunk pair would be synthesized from. */
function tagged(japanese: string): string {
  return speechChunks({ japanese }, 'irodori', chunkText)[0];
}

test('narration opens with one calm narration tag', () => {
  assert.equal(
    tagged('が、事件には関係なさそうでしたのでスルー。'),
    '[calm, measured narration]が、事件には関係なさそうでしたのでスルー。'
  );
});

test('a quoted question is tagged as questioning', () => {
  assert.equal(
    tagged('「なにか引っ掛かることでも？」'),
    '[curious, questioning]「なにか引っ掛かることでも？」'
  );
});

test('a quoted line that trails off is tagged as hesitant', () => {
  assert.match(tagged('「妙だね……」'), /^\[thoughtful, hesitant\]/);
});

test('a question mark outranks an ellipsis', () => {
  assert.match(tagged('「本当に……それでいいの？」'), /^\[curious, questioning\]/);
});

test('a quoted exclamation is tagged as energetic', () => {
  assert.match(tagged('「うわああ！」'), /^\[animated, energetic\]/);
});

test('plain dialogue is tagged as conversational', () => {
  assert.match(tagged('「そうですね」'), /^\[casual, conversational\]/);
});

test('narration that quotes a line inside it keeps the narration tag', () => {
  assert.match(tagged('彼は「行くよ」と言った。'), /^\[calm, measured narration\]/);
});

test('leading whitespace does not hide the opening quote', () => {
  assert.match(tagged('  「そうですね」'), /^\[casual, conversational\]/);
});

test('the delivery tag is exposed on its own for multi-chunk pairs', () => {
  assert.equal(deliveryTag('「なにか引っ掛かることでも？」'), '[curious, questioning]');
  assert.equal(deliveryTag('が、事件には関係なさそうでしたのでスルー。'), '[calm, measured narration]');
});

test('a long annotated pair splits on its text, not on its tag', () => {
  const body = `${'あ'.repeat(150)}。${'い'.repeat(150)}。`;
  const pair = { japanese: body, ttsText: `[calm, measured narration]${body}` };

  const chunks = speechChunks(pair, 'irodori', chunkText);

  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.startsWith('[calm, measured narration]'));
    assert.ok(chunk.length <= 280);
  }
});

test('a scoped annotated pair keeps its scope on every chunk', () => {
  const body = `${'あ'.repeat(150)}。${'い'.repeat(150)}。`;
  const pair = {
    japanese: body,
    ttsText: `[furious, shouting]<forceful>${body}</forceful>`,
  };

  const chunks = speechChunks(pair, 'irodori', chunkText);

  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.startsWith('[furious, shouting]<forceful>'));
    assert.ok(chunk.endsWith('</forceful>'));
  }
});

test('an unannotated pair tags every chunk it splits into', () => {
  const japanese = `${'あ'.repeat(150)}。${'い'.repeat(150)}。`;

  const chunks = speechChunks({ japanese }, 'irodori', chunkText);

  assert.ok(chunks.length > 1);
  for (const chunk of chunks) assert.ok(chunk.startsWith('[calm, measured narration]'));
});

test('a short annotated pair is passed through unchanged', () => {
  const ttsText = '[amused, deadpan]「そうですね」';

  assert.deepEqual(speechChunks({ japanese: '「そうですね」', ttsText }, 'irodori', chunkText), [
    ttsText,
  ]);
});

test('blank ttsText falls back to the automatic tag', () => {
  assert.deepEqual(speechChunks({ japanese: '本文。', ttsText: '   ' }, 'irodori', chunkText), [
    '[calm, measured narration]本文。',
  ]);
  assert.deepEqual(speechChunks({ japanese: '本文。', ttsText: '   ' }, '', chunkText), ['本文。']);
});
