import { BadGatewayException, ConflictException } from '@nestjs/common';
import { Redis } from 'ioredis';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { ChatProduct } from '../catalog/products/product.service.js';
import { ProductService } from '../catalog/products/product.service.js';
import type { ShoppingChatMessageDto } from './shopping-chat.dto.js';
import { ShoppingChatService } from './shopping-chat.service.js';

const TTL_SECONDS = 1_800;

// In-memory stand-in for AppCacheService (Redis) with the same surface.
class FakeCache {
  private store = new Map<string, string>();

  isReady() {
    return true;
  }

  getJson<T>(key: string): Promise<T | null> {
    const value = this.store.get(key);
    return Promise.resolve(value ? (JSON.parse(value) as T) : null);
  }

  mgetJson<T>(keys: string[]): Promise<Array<T | null>> {
    return Promise.resolve(
      keys.map((key) => {
        const value = this.store.get(key);
        return value ? (JSON.parse(value) as T) : null;
      }),
    );
  }

  setJson(key: string, value: unknown): Promise<void> {
    this.store.set(key, JSON.stringify(value));
    return Promise.resolve();
  }

  clear() {
    this.store.clear();
  }
}

function agentResponse(path: string, body: Record<string, unknown>) {
  if (path === '/shopping/image-search')
    return Response.json({
      candidates: [{ sourceId: 'test-source', score: 0.9 }],
    });
  if (path === '/shopping/plan') {
    const text = typeof body.text === 'string' ? body.text : '';
    if (text === 'invalid plan')
      return Response.json({ action: 'invented-action' });
    if (text === 'find item')
      return Response.json({
        action: 'search',
        filters: { maxPriceVnd: '200000', maxExclusive: true },
        sourceIds: ['test-source'],
        candidates: [{ sourceId: 'test-source', score: 0.7 }],
        text: 'A matching item.',
      });
    if (text === 'find unfiltered')
      return Response.json({
        action: 'search',
        filters: {},
        sourceIds: ['test-source'],
        candidates: [{ sourceId: 'test-source', score: 0.7 }],
        text: '',
      });
    if (text === 'inspect black')
      return Response.json({
        action: 'inspect',
        filters: {
          maxPriceVnd: '200000',
          maxExclusive: true,
          requiredOptions: { color: 'black' },
        },
        sourceIds: [],
        candidates: [],
        text: '',
      });
    if (text === 'inspect black below 200k')
      return Response.json({
        action: 'inspect',
        filters: {
          maxPriceVnd: '200000',
          maxExclusive: true,
          requiredOptions: { color: 'black' },
        },
        sourceIds: [],
        candidates: [],
        text: '',
      });
    if (body.imageBase64) {
      return Response.json({
        action: 'reply',
        filters: {},
        sourceIds: [],
        candidates: [],
        text: 'Image received.',
        imageVector: [0.25, 0.75],
      });
    }
    return Response.json({
      action: 'reply',
      filters: {},
      sourceIds: [],
      candidates: [],
      text: 'Reply for ' + text,
    });
  }
  return Response.json({
    text: 'Here is the item.',
    selectedSourceIds: ['test-source'],
  });
}

function userMessage(
  text: string,
  clientMessageId: string,
): ShoppingChatMessageDto {
  return { text, clientMessageId };
}

// The suite exercises locks, TTLs and Lua scripts against a real Redis, which
// CI does not provide. Follow the chat-products gate: skip unless the local
// Redis is explicitly requested.
const runRedisCheck = process.env.RUN_SHOPPING_CHAT_REDIS_TESTS === 'true';
const redisSuite = runRedisCheck ? describe : describe.skip;

redisSuite('ShoppingChatService with local Redis', () => {
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  const products = {
    resolveChatProducts: vi
      .fn<ProductService['resolveChatProducts']>()
      .mockResolvedValue([
        {
          sourceId: 'test-source',
          productId: '101',
          variantId: '201',
          name: 'Test item',
          priceVnd: '150000',
          available: 2,
          options: { color: 'black' },
          imageUrl: '/catalog/test-item.jpg',
          description: 'Test item description',
          category: { id: '1', name: 'Test category' },
        } satisfies ChatProduct,
      ]),
  };
  const cache = new FakeCache();
  // AppCacheService has private members, so the stand-in needs a cast like the
  // product stub above.
  const service = new ShoppingChatService(products as never, cache as never);
  const testAccounts = new Set<string>();
  let requestLog: Array<{
    path: string;
    body: Record<string, unknown>;
  }> = [];

  const agentFetch = vi.fn(
    (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
      );
      const rawBody = init?.body;
      const body =
        typeof rawBody === 'string'
          ? (JSON.parse(rawBody) as Record<string, unknown>)
          : {};
      requestLog.push({ path: url.pathname, body });
      return agentResponse(url.pathname, body);
    },
  );

  beforeAll(async () => {
    if (!runRedisCheck) return;
    await redis.ping();
    vi.stubGlobal('fetch', agentFetch);
  });

  afterEach(async () => {
    for (const accountId of testAccounts) {
      await redis.del('nexora:shopping-chat:conversation:' + accountId);
      await redis.del('nexora:shopping-chat:lock:' + accountId);
    }
    testAccounts.clear();
    // Tests that stub fetch for custom agent behavior must fall back to the
    // shared stub so later tests keep their transport.
    vi.stubGlobal('fetch', agentFetch);
    requestLog = [];
    cache.clear();
    products.resolveChatProducts.mockClear();
  });

  describe('imageSearch', () => {
    afterEach(() => {
      // Restore the shared agent stub so other suites keep their transport.
      vi.stubGlobal('fetch', agentFetch);
      requestLog = [];
      products.resolveChatProducts.mockClear();
    });

    it('resolves candidate source IDs into public product items', async () => {
      const result = await service.imageSearch({
        buffer: Buffer.from('fake-image'),
      } as never);
      expect(requestLog[0]?.path).toBe('/shopping/image-search');
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        id: '101',
        name: 'Test item',
        priceVnd: '150000',
      });
      expect(result.items[0]?.image?.url).toBe('/catalog/test-item.jpg');
    });

    it('returns an empty list when the agent has no candidates', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Response.json({ candidates: [] })),
      );
      const result = await service.imageSearch({
        buffer: Buffer.from('fake-image'),
      } as never);
      expect(result.items).toEqual([]);
    });

    it('maps agent image validation failures to INVALID_CHAT_IMAGE', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Response.json({ detail: 'Invalid image' }, { status: 400 }),
        ),
      );
      await expect(
        service.imageSearch({ buffer: Buffer.from('x') } as never),
      ).rejects.toMatchObject({
        response: { code: 'INVALID_CHAT_IMAGE' },
      });
    });

    it('reuses cached candidates and product snapshots for the same image', async () => {
      const buffer = Buffer.from('same-image-bytes');
      await service.imageSearch({ buffer } as never);
      await service.imageSearch({ buffer } as never);
      const agentCalls = requestLog.filter(
        (request) => request.path === '/shopping/image-search',
      );
      // The second identical request never reaches the agent or PostgreSQL.
      expect(agentCalls).toHaveLength(1);
      expect(products.resolveChatProducts).toHaveBeenCalledTimes(1);
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    service.onModuleDestroy();
    redis.disconnect();
  });

  function account() {
    const accountId = 'chat-spec-' + crypto.randomUUID();
    testAccounts.add(accountId);
    return accountId;
  }

  it('isolates each account and permits simultaneous requests for separate accounts', async () => {
    const firstAccount = account();
    const secondAccount = account();

    await Promise.all([
      service.sendMessage(
        firstAccount,
        userMessage('first account', crypto.randomUUID()),
      ),
      service.sendMessage(
        secondAccount,
        userMessage('second account', crypto.randomUUID()),
      ),
    ]);

    const [firstConversation, secondConversation] = await Promise.all([
      service.getConversation(firstAccount),
      service.getConversation(secondAccount),
    ]);
    expect(firstConversation.messages.map((message) => message.text)).toEqual([
      'first account',
      'Reply for first account',
    ]);
    expect(secondConversation.messages.map((message) => message.text)).toEqual([
      'second account',
      'Reply for second account',
    ]);
  });

  it('serializes simultaneous messages for one account without dropping either turn', async () => {
    const accountId = account();

    await Promise.all([
      service.sendMessage(
        accountId,
        userMessage('first simultaneous turn', crypto.randomUUID()),
      ),
      service.sendMessage(
        accountId,
        userMessage('second simultaneous turn', crypto.randomUUID()),
      ),
    ]);

    const messages = (await service.getConversation(accountId)).messages;
    expect(messages).toHaveLength(4);
    expect(
      messages
        .filter((message) => message.role === 'user')
        .map((message) => message.text)
        .sort(),
    ).toEqual(['first simultaneous turn', 'second simultaneous turn']);
    expect(
      messages.filter((message) => message.role === 'assistant'),
    ).toHaveLength(2);
  });

  it('stores a new conversation with a 1,800-second Redis TTL', async () => {
    const accountId = account();
    await service.sendMessage(
      accountId,
      userMessage('hello', crypto.randomUUID()),
    );

    const ttl = await redis.ttl(
      'nexora:shopping-chat:conversation:' + accountId,
    );
    expect(ttl).toBeGreaterThanOrEqual(TTL_SECONDS - 2);
    expect(ttl).toBeLessThanOrEqual(TTL_SECONDS);
  });

  it('does not extend TTL when loading or retrying an already completed request', async () => {
    const accountId = account();
    const clientMessageId = crypto.randomUUID();
    const input = userMessage('same payload', clientMessageId);
    const first = await service.sendMessage(accountId, input);
    const key = 'nexora:shopping-chat:conversation:' + accountId;
    await redis.pexpire(key, 90_000);

    await service.getConversation(accountId);
    const afterRead = await redis.pttl(key);
    const retried = await service.sendMessage(accountId, input);
    const afterRetry = await redis.pttl(key);

    expect(retried.message).toEqual(first.message);
    expect(afterRead).toBeLessThanOrEqual(90_000);
    expect(afterRetry).toBeLessThanOrEqual(90_000);
    expect(
      requestLog.filter((request) => request.path === '/shopping/plan'),
    ).toHaveLength(1);
  });

  it('deletes only the requested account conversation', async () => {
    const firstAccount = account();
    const secondAccount = account();
    await Promise.all([
      service.sendMessage(
        firstAccount,
        userMessage('first', crypto.randomUUID()),
      ),
      service.sendMessage(
        secondAccount,
        userMessage('second', crypto.randomUUID()),
      ),
    ]);

    await service.deleteConversation(firstAccount);

    expect((await service.getConversation(firstAccount)).messages).toEqual([]);
    expect(
      (await service.getConversation(secondAccount)).messages,
    ).toHaveLength(2);
  });

  it('persists an image vector and sends it with the next text turn', async () => {
    const accountId = account();
    const image = {
      buffer: Buffer.from('test image bytes'),
      mimetype: 'image/jpeg',
    } as Express.Multer.File;
    await service.sendMessage(
      accountId,
      userMessage('', crypto.randomUUID()),
      image,
    );
    await service.sendMessage(
      accountId,
      userMessage('find another like that', crypto.randomUUID()),
    );

    const planRequests = requestLog.filter(
      (request) => request.path === '/shopping/plan',
    );
    expect(planRequests[1]?.body).toMatchObject({ imageVector: [0.25, 0.75] });
    const stored = await redis.get(
      'nexora:shopping-chat:conversation:' + accountId,
    );
    expect(stored).toContain('"imageVector":[0.25,0.75]');
    expect(stored).not.toContain('test image bytes');
    expect(
      (await service.getConversation(accountId)).messages[0],
    ).toMatchObject({
      hasImage: true,
      text: '[Khách gửi ảnh]',
    });
  });

  it('returns the saved response for the same ID and rejects a changed payload', async () => {
    const accountId = account();
    const clientMessageId = crypto.randomUUID();
    await service.sendMessage(
      accountId,
      userMessage('original text', clientMessageId),
    );

    await expect(
      service.sendMessage(
        accountId,
        userMessage('changed text', clientMessageId),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      requestLog.filter((request) => request.path === '/shopping/plan'),
    ).toHaveLength(1);
  });

  it('keeps only the user message when the agent returns an invalid plan payload', async () => {
    const accountId = account();

    await expect(
      service.sendMessage(
        accountId,
        userMessage('invalid plan', crypto.randomUUID()),
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);

    const conversation = await service.getConversation(accountId);
    expect(conversation.messages).toHaveLength(1);
    expect(conversation.messages[0]).toMatchObject({
      role: 'user',
      text: 'invalid plan',
    });
  });

  it('returns live Catalog cards after an agent search', async () => {
    const accountId = account();
    const result = await service.sendMessage(
      accountId,
      userMessage('find item', crypto.randomUUID()),
    );

    expect(products.resolveChatProducts).toHaveBeenCalledWith(['test-source'], {
      maxPriceVnd: '200000',
      maxExclusive: true,
      includeUnavailable: false,
    });
    expect(result.message.cards).toMatchObject([
      {
        sourceId: 'test-source',
        productId: '101',
        variantId: '201',
        priceVnd: '150000',
      },
    ]);
  });

  it('rechecks an inspected SKU after its live price exceeds the old budget', async () => {
    const accountId = account();
    products.resolveChatProducts
      .mockResolvedValueOnce([
        {
          sourceId: 'test-source',
          productId: '101',
          variantId: '201',
          name: 'Test item',
          priceVnd: '150000',
          available: 2,
          options: { color: 'black' },
          imageUrl: '/catalog/test-item.jpg',
          description: 'Test item description',
          category: { id: '1', name: 'Test category' },
        },
      ])
      .mockResolvedValueOnce([
        {
          sourceId: 'test-source',
          productId: '101',
          variantId: '201',
          name: 'Test item',
          priceVnd: '250000',
          available: 2,
          options: { color: 'black' },
          imageUrl: '/catalog/test-item.jpg',
          description: 'Test item description',
          category: { id: '1', name: 'Test category' },
        },
      ]);

    await service.sendMessage(
      accountId,
      userMessage('find item', crypto.randomUUID()),
    );

    const result = await service.sendMessage(
      accountId,
      userMessage('inspect black', crypto.randomUUID()),
    );

    expect(products.resolveChatProducts).toHaveBeenNthCalledWith(
      2,
      ['test-source'],
      {
        requiredOptions: { color: 'black' },
        includeUnavailable: true,
      },
    );
    expect(result.message.cards).toMatchObject([
      { sourceId: 'test-source', priceVnd: '250000' },
    ]);
    const inspectPlan = requestLog.find(
      (request) =>
        request.path === '/shopping/plan' &&
        request.body.text === 'inspect black',
    );
    expect(inspectPlan?.body.context).toMatchObject({
      filters: { maxPriceVnd: '200000', maxExclusive: true },
      lastCardSourceIds: ['test-source'],
    });
  });

  it('keeps a price bound when the customer repeats it in the inspect request', async () => {
    const accountId = account();
    await service.sendMessage(
      accountId,
      userMessage('find item', crypto.randomUUID()),
    );
    await service.sendMessage(
      accountId,
      userMessage('inspect black below 200k', crypto.randomUUID()),
    );

    expect(products.resolveChatProducts).toHaveBeenNthCalledWith(
      2,
      ['test-source'],
      {
        maxPriceVnd: '200000',
        maxExclusive: true,
        requiredOptions: { color: 'black' },
        includeUnavailable: true,
      },
    );
  });

  it('uses ranked candidates for searches when sourceIds includes a reference product', async () => {
    const accountId = account();
    requestLog = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.href
              : input.url,
        );
        const rawBody = init?.body;
        const body =
          typeof rawBody === 'string'
            ? (JSON.parse(rawBody) as Record<string, unknown>)
            : {};
        requestLog.push({ path: url.pathname, body });
        if (url.pathname === '/shopping/plan')
          return Response.json({
            action: 'search',
            filters: {},
            sourceIds: ['reference-source'],
            candidates: [{ sourceId: 'test-source', score: 0.8 }],
            text: '',
          });
        return Response.json({
          text: 'Here is the cheaper item.',
          selectedSourceIds: ['test-source'],
        });
      }),
    );

    await service.sendMessage(
      accountId,
      userMessage('find cheaper', crypto.randomUUID()),
    );

    expect(products.resolveChatProducts).toHaveBeenCalledWith(['test-source'], {
      includeUnavailable: false,
    });
  });

  it('shares the product cache across accounts for filterless searches', async () => {
    await service.sendMessage(
      account(),
      userMessage('find unfiltered', crypto.randomUUID()),
    );
    expect(products.resolveChatProducts).toHaveBeenCalledTimes(1);

    // A different account asking the same thing hits the shared cache.
    await service.sendMessage(
      account(),
      userMessage('find unfiltered', crypto.randomUUID()),
    );
    expect(products.resolveChatProducts).toHaveBeenCalledTimes(1);
  });

  it('bypasses the shared product cache when request filters apply', async () => {
    await service.sendMessage(
      account(),
      userMessage('find item', crypto.randomUUID()),
    );
    expect(products.resolveChatProducts).toHaveBeenCalledTimes(1);

    const second = await service.sendMessage(
      account(),
      userMessage('find item', crypto.randomUUID()),
    );
    expect(second.message.text).toBe('Here is the item.');
    expect(products.resolveChatProducts).toHaveBeenCalledTimes(2);
  });
});
