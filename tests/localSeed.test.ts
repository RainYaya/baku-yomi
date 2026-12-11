import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchLocalSeedLibrary, mergeSeedBooks } from '../src/lib/seed/localSeed';

const MANIFEST = {
  books: [
    {
      id: 'local-tenseijingo',
      title: '天声人语',
      author: '合集',
      kind: 'collection',
      file: '/default-library.md',
    },
  ],
};

const MARKDOWN = [
  '# 第一篇',
  '日文の一。',
  '中文一。',
  '',
  '# 第二篇',
  '日文の二。',
  '中文二。',
].join('\n');

function mockFetch(handler: (url: string) => Response) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    handler(String(input))) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

test('loads a collection from the local seed manifest', async () => {
  const restore = mockFetch((url) => {
    if (url.endsWith('/default-library.json')) {
      return new Response(JSON.stringify(MANIFEST), { status: 200 });
    }
    if (url.endsWith('/default-library.md')) {
      return new Response(MARKDOWN, { status: 200 });
    }
    return new Response('', { status: 404 });
  });

  try {
    const books = await fetchLocalSeedLibrary();
    assert.equal(books.length, 1);
    const book = books[0];
    assert.equal(book.id, 'local-tenseijingo');
    assert.equal(book.title, '天声人语');
    assert.equal(book.source?.kind, 'collection');
    assert.equal(book.chapters.length, 2);
    assert.equal(book.chapterSeq, 2);
    assert.equal(book.chapters[0].pairs.length, 1);
    assert.equal(book.chapters[0].pairs[0].japanese, '日文の一。');
    assert.equal(book.chapters[0].pairs[0].chinese, '中文一。');
    assert.equal(book.chapters[1].pairs[0].id, 'local-tenseijingo-ch1-p0');
  } finally {
    restore();
  }
});

test('returns no books when the manifest is absent', async () => {
  const restore = mockFetch(() => new Response('', { status: 404 }));
  try {
    assert.deepEqual(await fetchLocalSeedLibrary(), []);
  } finally {
    restore();
  }
});

test('skips an entry whose file is missing', async () => {
  const restore = mockFetch((url) => {
    if (url.endsWith('/default-library.json')) {
      return new Response(JSON.stringify(MANIFEST), { status: 200 });
    }
    return new Response('', { status: 404 });
  });

  try {
    assert.deepEqual(await fetchLocalSeedLibrary(), []);
  } finally {
    restore();
  }
});

const AUDIO_MANIFEST = {
  books: [
    {
      id: 'audiobook-sample',
      title: '有声样本',
      kind: 'audiobook',
      asset: '/api/audio/sample/asset.json',
    },
  ],
};

const AUDIO_ASSET = {
  version: 1,
  book: {
    id: 'audiobook-sample',
    title: '有声样本',
    author: '作者',
    importedAt: 0,
    chapters: [
      {
        id: 'audiobook-sample-ch0',
        title: '第一章',
        index: 0,
        pairs: [
          {
            id: 'audiobook-sample-ch0-p0',
            japanese: 'おはよう。',
            chinese: '',
            chapterIndex: 0,
            pairIndex: 0,
            startMs: 0,
            endMs: 2000,
          },
        ],
      },
    ],
  },
  audio: {
    chapters: [{ index: 0, file: 'ch000.opus', startMs: 0, durationMs: 60000 }],
  },
};

test('loads an audiobook entry from the local seed manifest', async () => {
  const restore = mockFetch((url) => {
    if (url.endsWith('/default-library.json')) {
      return new Response(JSON.stringify(AUDIO_MANIFEST), { status: 200 });
    }
    if (url.endsWith('/api/audio/sample/asset.json')) {
      return new Response(JSON.stringify(AUDIO_ASSET), { status: 200 });
    }
    return new Response('', { status: 404 });
  });

  try {
    const books = await fetchLocalSeedLibrary();
    assert.equal(books.length, 1);
    const book = books[0];
    assert.equal(book.id, 'audiobook-sample');
    assert.equal(book.source?.kind, 'audiobook');
    assert.equal(book.demo, true);
    assert.deepEqual(book.audio, {
      base: '/api/audio/sample',
      chapters: [
        { index: 0, file: 'ch000.opus', startMs: 0, durationMs: 60000 },
      ],
    });
    assert.equal(book.chapters[0].pairs[0].startMs, 0);
  } finally {
    restore();
  }
});

test('skips an audiobook entry whose asset is missing', async () => {
  const restore = mockFetch((url) => {
    if (url.endsWith('/default-library.json')) {
      return new Response(JSON.stringify(AUDIO_MANIFEST), { status: 200 });
    }
    return new Response('', { status: 404 });
  });

  try {
    assert.deepEqual(await fetchLocalSeedLibrary(), []);
  } finally {
    restore();
  }
});

const OLD_AUDIO_ASSET = {
  ...AUDIO_ASSET,
  audio: {
    chapters: [{ index: 0, file: 'ch000-old.opus', startMs: 0, durationMs: 59000 }],
  },
};

function audiobook(id: string, file: string) {
  return {
    id,
    title: '有声样本',
    author: '作者',
    importedAt: 1000,
    source: { kind: 'audiobook' as const },
    demo: true,
    chapters: [
      {
        id: `${id}-ch0`,
        title: '第一章',
        index: 0,
        pairs: [
          {
            id: `${id}-ch0-p0`,
            japanese: 'おはよう。',
            chinese: '',
            chapterIndex: 0,
            pairIndex: 0,
            startMs: 0,
            endMs: 2000,
          },
        ],
      },
    ],
    audio: { base: '/api/audio/sample', chapters: [{ index: 0, file, startMs: 0, durationMs: 60000 }] },
  };
}

test('seed merge adds only books that are not on the shelf', () => {
  const shelf = [audiobook('a', 'ch000-old.opus')];
  const incoming = [audiobook('a', 'ch000-old.opus'), audiobook('b', 'ch000.opus')];

  const merged = mergeSeedBooks(shelf, incoming);

  assert.equal(merged.length, 2);
  assert.equal(merged[0], shelf[0]);
  assert.equal(merged[1].id, 'b');
});

test('seed merge refreshes an audiobook whose chapter files changed', () => {
  const shelf = [
    { ...audiobook('a', 'ch000-old.opus'), collectionId: 'c1', importedAt: 42 },
  ];
  const incoming = [audiobook('a', 'ch000-new.opus')];

  const merged = mergeSeedBooks(shelf, incoming);

  assert.equal(merged.length, 1);
  assert.equal(merged[0].collectionId, 'c1');
  assert.equal(merged[0].importedAt, 42);
  assert.equal(merged[0].audio?.chapters[0].file, 'ch000-new.opus');
  assert.equal(merged[0].audio?.chapters[0].durationMs, 60000);
});

test('seed merge leaves an up-to-date audiobook untouched', () => {
  const shelf = [audiobook('a', 'ch000.opus')];

  const merged = mergeSeedBooks(shelf, [audiobook('a', 'ch000.opus')]);

  assert.equal(merged[0], shelf[0]);
});

test('seed merge never replaces a text book with an audiobook entry', () => {
  const shelf = [
    {
      id: 'a',
      title: '文本',
      author: '合集',
      chapters: [],
      importedAt: 1,
      source: { kind: 'text' as const },
    },
  ];

  const merged = mergeSeedBooks(shelf, [audiobook('a', 'ch000.opus')]);

  assert.equal(merged[0], shelf[0]);
});
