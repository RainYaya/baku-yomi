/**
 * [INPUT]: 不依赖其它模块；分块函数由调用方传入
 * [OUTPUT]: 导出 deliveryTag、speechChunks 与 TagStyle
 * [POS]: worker 合成前的文本层。generate.ts 调用 speechChunks 决定每段送进 TTS 的文本。
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 *
 * Tags are control tokens; they are never spoken. Only Irodori-TTS reads
 * them, so callers opt in through TagStyle. The wordings follow the model's
 * skill reference: a narration tag for prose, character-acting tags for a
 * line that opens with a quotation mark.
 */
export type TagStyle = 'irodori' | '';

const NARRATION = '[calm, measured narration]';
const QUESTION = '[curious, questioning]';
const HESITANT = '[thoughtful, hesitant]';
const EXCLAIM = '[animated, energetic]';
const TALK = '[casual, conversational]';

/**
 * The delivery tag for one pair. Decide it from the whole pair, not from a
 * chunk: a long quotation splits at 、 and every chunk of it must keep the
 * dialogue tag the pair earned. A line is dialogue only when the quotation
 * mark opens it — narration may quote someone mid-way and stays narration.
 */
export function deliveryTag(text: string): string {
  const opening = text.trimStart();
  if (!opening.startsWith('「')) return NARRATION;

  // A question mark outranks the ellipsis: 「本当に……？」 is a question.
  if (/[？?]/.test(opening)) return QUESTION;
  if (opening.includes('…')) return HESITANT;
  if (/[！!]/.test(opening)) return EXCLAIM;
  return TALK;
}

const LEADING_TAGS = /^(?:\[[^\]]*\]\s*)+/;
const WRAPPED = /^<([a-z]+)>([\s\S]*)<\/\1>$/;

/**
 * The texts to synthesize for one pair. A pair annotated ahead of time keeps
 * its tags and scope on every chunk it splits into; an unannotated pair gets
 * the automatic delivery tag on every chunk. Tags never count toward the
 * chunk length, so a long line does not split just because of its tag.
 */
export function speechChunks(
  pair: { japanese: string; ttsText?: string },
  tagStyle: TagStyle,
  split: (text: string) => string[]
): string[] {
  const annotated = pair.ttsText?.trim();
  if (annotated) {
    const lead = (LEADING_TAGS.exec(annotated)?.[0] ?? '').trimEnd();
    let body = annotated.slice(lead.length).trim();
    let scope = '';
    const wrapped = WRAPPED.exec(body);
    if (wrapped) {
      scope = wrapped[1];
      body = wrapped[2];
    }
    return split(body).map((chunk) =>
      scope ? `${lead}<${scope}>${chunk}</${scope}>` : `${lead}${chunk}`
    );
  }

  const tag = tagStyle ? deliveryTag(pair.japanese) : '';
  return split(pair.japanese).map((chunk) => `${tag}${chunk}`);
}
