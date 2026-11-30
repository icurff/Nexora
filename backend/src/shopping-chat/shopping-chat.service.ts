import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import { createHash, randomUUID } from 'node:crypto';
import type {
  ChatProduct,
  ChatProductFilters,
} from '../catalog/products/product.service.js';
import { ProductService } from '../catalog/products/product.service.js';
import { AppCacheService } from '../shared/cache/cache.service.js';
import type { ShoppingChatMessageDto } from './shopping-chat.dto.js';

const CONVERSATION_TTL_SECONDS = 30 * 60;
const MAX_HISTORY_MESSAGES = 6;
const MAX_RESPONSE_CANDIDATES = 30;
const MAX_PRODUCT_CARDS = 4;
const MAX_RESPOND_PRODUCTS = 16;
const MAX_RESPOND_DESCRIPTION_CHARS = 400;
const MAX_IMAGE_SEARCH_ITEMS = 12;
// Shared cache entries are identical for every account; TTLs keep prices and
// stock within a small staleness window instead of hitting PostgreSQL on
// every request.
const PRODUCT_CACHE_PREFIX = 'nexora:cache:chat-product:';
const PRODUCT_CACHE_TTL_SECONDS = 60;
const PRODUCT_MISS_CACHE_TTL_SECONDS = 30;
const IMAGE_CANDIDATES_CACHE_PREFIX = 'nexora:cache:image-search:';
const IMAGE_CANDIDATES_TTL_SECONDS = 300;
const LOCK_TTL_MILLISECONDS = 90_000;
const LOCK_WAIT_MILLISECONDS = 95_000;
const IMAGE_RETRY_TEXT = '[Khách gửi ảnh]';
const REFRESH_LOCK_SCRIPT =
  'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("PEXPIRE", KEYS[1], ARGV[2]) end return 0';
const CREATE_CONVERSATION_SCRIPT =
  'if redis.call("GET", KEYS[1]) ~= ARGV[1] then return 0 end redis.call("SET", KEYS[2], ARGV[2], "EX", ARGV[3]) return 1';
const SAVE_RESPONSE_SCRIPT =
  'if redis.call("GET", KEYS[1]) ~= ARGV[1] then return 0 end local ttl = redis.call("PTTL", KEYS[2]) if ttl <= 0 then return 0 end local state = cjson.decode(redis.call("GET", KEYS[2])) if state.pendingClientMessageId ~= ARGV[2] then return 0 end redis.call("SET", KEYS[2], ARGV[3], "KEEPTTL") return 1';
const RELEASE_LOCK_SCRIPT =
  'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) end return 0';

type ChatCard = Pick<
  ChatProduct,
  | 'sourceId'
  | 'productId'
  | 'variantId'
  | 'name'
  | 'priceVnd'
  | 'available'
  | 'options'
  | 'imageUrl'
>;
type CachedProduct = ChatProduct | { missing: true };
type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  cards: ChatCard[];
  hasImage: boolean;
  clientMessageId?: string;
  payloadHash?: string;
};
type Conversation = {
  messages: ChatMessage[];
  expiresAt: string;
  filters?: Record<string, unknown>;
  lastCardSourceIds?: string[];
  imageVector?: number[];
  pendingClientMessageId?: string;
};
type Plan = {
  action: 'reply' | 'clarify' | 'search' | 'inspect' | 'compare';
  filters: Record<string, unknown>;
  sourceIds: string[];
  candidates: Array<{ sourceId: string; score: number }>;
  text?: string;
  imageVector?: number[];
  priceRelativeToSourceId?: string | null;
  useImage?: boolean;
};

@Injectable()
export class ShoppingChatService implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly agentUrl =
    process.env.SHOPPING_AGENT_URL ?? 'http://127.0.0.1:8011';

  constructor(
    private readonly products: ProductService,
    private readonly cache: AppCacheService,
  ) {
    this.redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    });
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }

  async getConversation(userId: string) {
    try {
      const conversation = await this.readConversation(userId);
      return {
        messages:
          conversation?.messages.map((message) =>
            this.publicMessage(message),
          ) ?? [],
        expiresAt: conversation?.expiresAt ?? null,
      };
    } catch (error) {
      throw this.storageFailure(error);
    }
  }

  async deleteConversation(userId: string) {
    try {
      await this.redis.del(this.conversationKey(userId));
      return { deleted: true };
    } catch (error) {
      throw this.storageFailure(error);
    }
  }

  // Public storefront image search: rank the catalog by image similarity.
  // No conversation state, no login, and no language model round trip.
  // Candidates and product snapshots are cached under keys shared by all
  // visitors, keyed by image hash and source ID respectively.
  async imageSearch(image: Express.Multer.File) {
    const cacheKey =
      IMAGE_CANDIDATES_CACHE_PREFIX +
      createHash('sha256').update(image.buffer).digest('hex');
    let candidates = await this.cache.getJson<Array<{ sourceId?: unknown }>>(
      cacheKey,
    );
    if (!candidates) {
      try {
        const response = await this.agentRequest<{
          candidates: Array<{ sourceId?: unknown }>;
        }>('/shopping/image-search', {
          imageBase64: image.buffer.toString('base64'),
        });
        candidates = Array.isArray(response.candidates)
          ? response.candidates
          : [];
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() === 400)
          throw new BadRequestException({ code: 'INVALID_CHAT_IMAGE' });
        throw error;
      }
      await this.cache.setJson(
        cacheKey,
        candidates,
        IMAGE_CANDIDATES_TTL_SECONDS,
      );
    }
    const sourceIds = [
      ...new Set(
        candidates.flatMap((candidate) =>
          typeof candidate?.sourceId === 'string' && candidate.sourceId.length > 0
            ? [candidate.sourceId]
            : [],
        ),
      ),
    ];
    const products = await this.resolveCachedProducts(sourceIds);
    return {
      items: products.slice(0, MAX_IMAGE_SEARCH_ITEMS).map((product) => ({
        id: product.productId,
        name: product.name,
        description: product.description,
        category: product.category,
        priceVnd: product.priceVnd,
        available: product.available,
        image: product.imageUrl
          ? {
              id: `${product.productId}-0`,
              url: product.imageUrl,
              altText: product.name,
              sortOrder: 0,
              isPrimary: true,
              contentType: 'image/jpeg',
            }
          : null,
      })),
    };
  }

  async sendMessage(
    userId: string,
    input: ShoppingChatMessageDto,
    image?: Express.Multer.File,
  ) {
    const text = input.text.trim();
    if (!text && !image)
      throw new BadRequestException({ code: 'CHAT_MESSAGE_REQUIRED' });

    const payloadHash = createHash('sha256')
      .update(text)
      .update(image?.buffer ?? Buffer.alloc(0))
      .digest('hex');
    return this.withAccountLock(userId, async (lockToken) => {
      let conversation = await this.readConversation(userId);
      const existingUser = conversation?.messages.find(
        (message) => message.clientMessageId === input.clientMessageId,
      );
      if (existingUser && conversation) {
        if (existingUser.payloadHash !== payloadHash)
          throw new ConflictException({
            code: 'CHAT_MESSAGE_ID_PAYLOAD_MISMATCH',
          });
        const response = this.findAssistantResponse(
          conversation.messages,
          input.clientMessageId,
        );
        if (response)
          return {
            message: this.publicMessage(response),
            expiresAt: conversation.expiresAt,
          };
      } else {
        conversation = conversation ?? {
          messages: [],
          expiresAt: new Date().toISOString(),
        };
        conversation.messages.push({
          id: input.clientMessageId,
          clientMessageId: input.clientMessageId,
          role: 'user',
          text: text || IMAGE_RETRY_TEXT,
          cards: [],
          hasImage: Boolean(image),
          payloadHash,
        });
        conversation.pendingClientMessageId = input.clientMessageId;
        conversation.expiresAt = new Date(
          Date.now() + CONVERSATION_TTL_SECONDS * 1000,
        ).toISOString();
        const stored = await this.createConversation(
          userId,
          conversation,
          lockToken,
        );
        if (!stored)
          throw new ServiceUnavailableException({ code: 'CHAT_LOCK_LOST' });
      }

      if (!conversation)
        throw new ServiceUnavailableException({ code: 'CHAT_STATE_LOST' });
      conversation.pendingClientMessageId = input.clientMessageId;
      const reply = await this.processMessage(conversation, text, image);
      const latest = await this.readConversation(userId);
      if (!latest || latest.pendingClientMessageId !== input.clientMessageId)
        throw new ServiceUnavailableException({
          code: 'CHAT_CONVERSATION_EXPIRED',
        });

      latest.messages.push(reply);
      latest.pendingClientMessageId = undefined;
      latest.imageVector = conversation.imageVector;
      latest.filters = conversation.filters;
      latest.lastCardSourceIds = conversation.lastCardSourceIds;
      const stored = await this.saveResponse(
        userId,
        lockToken,
        input.clientMessageId,
        latest,
      );
      if (!stored)
        throw new ServiceUnavailableException({
          code: 'CHAT_CONVERSATION_EXPIRED',
        });
      return {
        message: this.publicMessage(reply),
        expiresAt: latest.expiresAt,
      };
    });
  }

  private async processMessage(
    conversation: Conversation,
    text: string,
    image?: Express.Multer.File,
  ): Promise<ChatMessage> {
    const turns = conversation.messages
      .slice(-MAX_HISTORY_MESSAGES)
      .map((message) => ({ role: message.role, content: message.text }));
    const lastCards =
      [...conversation.messages]
        .reverse()
        .find((message) => message.role === 'assistant' && message.cards.length)
        ?.cards.filter((card) =>
          (conversation.lastCardSourceIds ?? []).includes(card.sourceId),
        ) ?? [];
    const context = {
      recentTurns: turns,
      lastCardSourceIds: conversation.lastCardSourceIds ?? [],
      lastCards: lastCards.map(({ sourceId, variantId }) => ({
        sourceId,
        variantId,
      })),
      filters: conversation.filters ?? {},
    };
    const plan = await this.agentRequest<Plan>('/shopping/plan', {
      text,
      context,
      ...(image ? { imageBase64: image.buffer.toString('base64') } : {}),
      ...(!image && conversation.imageVector
        ? { imageVector: conversation.imageVector }
        : {}),
    });
    if (
      !plan ||
      !['reply', 'clarify', 'search', 'inspect', 'compare'].includes(
        plan.action,
      )
    )
      throw new BadGatewayException({ code: 'INVALID_SHOPPING_PLAN' });

    if (Array.isArray(plan.imageVector))
      conversation.imageVector = plan.imageVector;
    conversation.filters = plan.filters ?? conversation.filters ?? {};
    const sourceIds = this.requestedSourceIds(plan, context.lastCardSourceIds);
    const filters = this.catalogFiltersForAction(
      plan.action,
      plan.filters ?? {},
      context.filters,
      text,
    );
    if (plan.priceRelativeToSourceId) {
      if (!context.lastCardSourceIds.includes(plan.priceRelativeToSourceId))
        throw new BadGatewayException({ code: 'INVALID_PRICE_REFERENCE' });
      const [reference] = await this.products.resolveChatProducts(
        [plan.priceRelativeToSourceId],
        {
          includeUnavailable: true,
          requiredVariantId:
            context.lastCards.find(
              (card) => card.sourceId === plan.priceRelativeToSourceId,
            )?.variantId ?? undefined,
        },
      );
      if (!reference?.priceVnd)
        throw new BadGatewayException({ code: 'INVALID_PRICE_REFERENCE' });
      filters.maxPriceVnd = reference.priceVnd;
      filters.maxExclusive = true;
    }
    const resolvedProducts =
      sourceIds.length > 0
        ? await this.resolveCachedProducts(sourceIds, {
            bypassCache: !this.isCacheableResolution(filters, plan.action),
            filters: {
              ...filters,
              includeUnavailable: plan.action === 'inspect',
            },
          })
        : [];
    const products = resolvedProducts.slice(0, MAX_RESPONSE_CANDIDATES);
    let answer = plan.text?.trim() ?? '';
    let selectedSourceIds: string[] = [];
    if (
      plan.action !== 'reply' &&
      plan.action !== 'clarify' &&
      !(plan.action === 'search' && products.length === 0)
    ) {
      const response = await this.agentRequest<{
        text: string;
        selectedSourceIds: string[];
      }>('/shopping/respond', {
        text,
        intent: {
          action: plan.action,
          filters: plan.filters,
          previousCardSourceIds: context.lastCardSourceIds,
          requestedSourceIds: sourceIds,
          imageSearch: Boolean(plan.useImage || image),
        },
        products: this.respondProducts(products, context.lastCardSourceIds),
      });
      answer = response.text;
      selectedSourceIds = response.selectedSourceIds;
    }
    if (!answer)
      answer =
        plan.action === 'search' && products.length === 0
          ? 'Mình chưa tìm thấy sản phẩm phù hợp với điều kiện này. Bạn muốn nới lỏng điều kiện nào?'
          : 'Mình chưa tìm được sản phẩm phù hợp. Bạn mô tả thêm nhu cầu nhé.';

    const allowedIds = new Set(products.map((product) => product.sourceId));
    if (
      !Array.isArray(selectedSourceIds) ||
      selectedSourceIds.length > MAX_PRODUCT_CARDS ||
      selectedSourceIds.some((sourceId) => !allowedIds.has(sourceId))
    )
      throw new BadGatewayException({ code: 'INVALID_SHOPPING_RESPONSE' });
    const productBySourceId = new Map(
      products.map((product) => [product.sourceId, product]),
    );
    const cards = selectedSourceIds.flatMap((sourceId) => {
      const product = productBySourceId.get(sourceId);
      return product ? [this.cardFromProduct(product)] : [];
    });
    if (plan.action === 'search')
      conversation.lastCardSourceIds = cards.map((card) => card.sourceId);
    return {
      id: randomUUID(),
      role: 'assistant',
      text: answer,
      cards,
      hasImage: false,
    };
  }

  private requestedSourceIds(plan: Plan, lastCardSourceIds: string[]) {
    if (plan.action === 'search' && Array.isArray(plan.candidates))
      return [
        ...new Set(
          plan.candidates
            .map((candidate) => candidate.sourceId)
            .filter((id) => typeof id === 'string'),
        ),
      ];
    const ids =
      Array.isArray(plan.sourceIds) && plan.sourceIds.length
        ? plan.sourceIds
        : (plan.candidates?.map((candidate) => candidate.sourceId) ?? []);
    if (ids.length)
      return [...new Set(ids.filter((id) => typeof id === 'string'))];
    if (plan.action === 'inspect' || plan.action === 'compare')
      return lastCardSourceIds;
    return [];
  }

  private catalogFiltersForAction(
    action: Plan['action'],
    nextFilters: Record<string, unknown>,
    previousFilters: Record<string, unknown>,
    text: string,
  ): ChatProductFilters {
    const filters = this.catalogFilters(nextFilters);
    if (action !== 'inspect' && action !== 'compare') return filters;
    const asksAboutPrice =
      /\d|\bk\b|nghìn|ngàn|triệu|giá|ngân sách|dưới|trên|tối đa/iu.test(text);
    if (asksAboutPrice) return filters;

    if (filters.maxPriceVnd === previousFilters.maxPriceVnd) {
      delete filters.maxPriceVnd;
      delete filters.maxExclusive;
    }
    if (filters.minPriceVnd === previousFilters.minPriceVnd) {
      delete filters.minPriceVnd;
      delete filters.minExclusive;
    }
    return filters;
  }

  private catalogFilters(filters: Record<string, unknown>): ChatProductFilters {
    const requiredOptions = filters.requiredOptions;
    return {
      ...(typeof filters.minPriceVnd === 'string'
        ? { minPriceVnd: filters.minPriceVnd }
        : {}),
      ...(typeof filters.maxPriceVnd === 'string'
        ? { maxPriceVnd: filters.maxPriceVnd }
        : {}),
      ...(typeof filters.minExclusive === 'boolean'
        ? { minExclusive: filters.minExclusive }
        : {}),
      ...(typeof filters.maxExclusive === 'boolean'
        ? { maxExclusive: filters.maxExclusive }
        : {}),
      ...(requiredOptions &&
      typeof requiredOptions === 'object' &&
      !Array.isArray(requiredOptions)
        ? {
            requiredOptions: Object.fromEntries(
              Object.entries(requiredOptions).filter(
                ([, value]) => typeof value === 'string',
              ),
            ),
          }
        : {}),
    };
  }

  // The respond step only reads grounded text fields; trimming keeps its
  // prompt small for up to 16 candidates. Previously shown cards stay listed
  // so inspect, compare and image-reference turns can still select them.
  // Resolve catalog data for source IDs with a per-product cache that every
  // account shares. Only unfiltered resolutions may use it: filtered calls
  // (price bounds, options, unavailable products) always go to the source of
  // truth so answers never show stale constrained results.
  private async resolveCachedProducts(
    sourceIds: string[],
    options: { bypassCache?: boolean; filters?: ChatProductFilters } = {},
  ): Promise<ChatProduct[]> {
    const ordered = [...new Set(sourceIds.filter((id) => id.length > 0))];
    if (ordered.length === 0) return [];
    if (options.bypassCache || !this.cache.isReady())
      return this.products.resolveChatProducts(ordered, options.filters);
    const cached = await this.cache.mgetJson<CachedProduct>(
      ordered.map((sourceId) => PRODUCT_CACHE_PREFIX + sourceId),
    );
    const bySourceId = new Map<string, ChatProduct | null>();
    const missing: string[] = [];
    ordered.forEach((sourceId, index) => {
      const value = cached[index];
      if (!value) missing.push(sourceId);
      else if ('missing' in value) bySourceId.set(sourceId, null);
      else bySourceId.set(sourceId, value);
    });
    if (missing.length > 0) {
      const resolved = await this.products.resolveChatProducts(
        missing,
        options.filters ?? {},
      );
      const resolvedById = new Map(
        resolved.map((product) => [product.sourceId, product] as const),
      );
      await Promise.all(
        missing.map((sourceId) => {
          const product = resolvedById.get(sourceId);
          return this.cache.setJson(
            PRODUCT_CACHE_PREFIX + sourceId,
            product ?? { missing: true },
            product
              ? PRODUCT_CACHE_TTL_SECONDS
              : PRODUCT_MISS_CACHE_TTL_SECONDS,
          );
        }),
      );
      for (const [sourceId, product] of resolvedById)
        bySourceId.set(sourceId, product);
      for (const sourceId of missing)
        if (!resolvedById.has(sourceId)) bySourceId.set(sourceId, null);
    }
    return ordered.flatMap((sourceId) => {
      const product = bySourceId.get(sourceId);
      return product ? [product] : [];
    });
  }

  // Price bounds, option requirements and inspect-style unavailability checks
  // depend on the request, so those resolutions must not use shared cache.
  private isCacheableResolution(filters: ChatProductFilters, action: Plan['action']) {
    return (
      !filters.minPriceVnd &&
      !filters.maxPriceVnd &&
      !filters.minExclusive &&
      !filters.maxExclusive &&
      !filters.requiredVariantId &&
      Object.keys(filters.requiredOptions ?? {}).length === 0 &&
      action !== 'inspect'
    );
  }

  private respondProducts(products: ChatProduct[], keepSourceIds: string[]) {
    const keep = new Set(keepSourceIds);
    const selected = products.slice(0, MAX_RESPOND_PRODUCTS);
    const includedIds = new Set(selected.map((product) => product.sourceId));
    const extras = products.filter(
      (product) => keep.has(product.sourceId) && !includedIds.has(product.sourceId),
    );
    return [...selected, ...extras].map((product) => ({
      sourceId: product.sourceId,
      name: product.name,
      priceVnd: product.priceVnd,
      available: product.available,
      options: product.options,
      category: product.category?.name ?? null,
      description: product.description.slice(
        0,
        MAX_RESPOND_DESCRIPTION_CHARS,
      ),
    }));
  }

  private cardFromProduct(product: ChatProduct): ChatCard {
    return {
      sourceId: product.sourceId,
      productId: product.productId,
      variantId: product.variantId,
      name: product.name,
      priceVnd: product.priceVnd,
      available: product.available,
      options: product.options,
      imageUrl: product.imageUrl,
    };
  }

  private publicMessage(message: ChatMessage) {
    return {
      id: message.id,
      role: message.role,
      text: message.text,
      cards: message.cards,
      hasImage: message.hasImage,
    };
  }

  private findAssistantResponse(
    messages: ChatMessage[],
    clientMessageId: string,
  ) {
    const userIndex = messages.findIndex(
      (message) => message.clientMessageId === clientMessageId,
    );
    const next = userIndex < 0 ? undefined : messages[userIndex + 1];
    return next?.role === 'assistant' ? next : undefined;
  }

  private conversationKey(userId: string) {
    return 'nexora:shopping-chat:conversation:' + userId;
  }

  private async readConversation(userId: string) {
    const key = this.conversationKey(userId);
    const value = await this.redis.get(key);
    if (!value) return null;
    try {
      return JSON.parse(value) as Conversation;
    } catch {
      await this.redis.del(key);
      return null;
    }
  }

  private async createConversation(
    userId: string,
    conversation: Conversation,
    lockToken: string,
  ) {
    const result = await this.redis.eval(
      CREATE_CONVERSATION_SCRIPT,
      2,
      'nexora:shopping-chat:lock:' + userId,
      this.conversationKey(userId),
      lockToken,
      JSON.stringify(conversation),
      CONVERSATION_TTL_SECONDS,
    );
    return result === 1;
  }

  private async saveResponse(
    userId: string,
    lockToken: string,
    clientMessageId: string,
    conversation: Conversation,
  ) {
    const result = await this.redis.eval(
      SAVE_RESPONSE_SCRIPT,
      2,
      'nexora:shopping-chat:lock:' + userId,
      this.conversationKey(userId),
      lockToken,
      clientMessageId,
      JSON.stringify(conversation),
    );
    return result === 1;
  }

  private async agentRequest<T>(path: string, body: Record<string, unknown>) {
    let response: Response;
    try {
      response = await fetch(this.agentUrl + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError')
        throw new GatewayTimeoutException({ code: 'SHOPPING_AGENT_TIMEOUT' });
      throw new ServiceUnavailableException({
        code: 'SHOPPING_AGENT_UNAVAILABLE',
      });
    }
    if (!response.ok) {
      if (response.status === 400)
        throw new BadRequestException({ code: 'SHOPPING_AGENT_BAD_REQUEST' });
      if (response.status === 503)
        throw new ServiceUnavailableException({
          code: 'SHOPPING_AGENT_UNAVAILABLE',
        });
      throw new BadGatewayException({ code: 'SHOPPING_AGENT_FAILED' });
    }
    try {
      return (await response.json()) as T;
    } catch {
      throw new BadGatewayException({
        code: 'INVALID_SHOPPING_AGENT_RESPONSE',
      });
    }
  }

  private async withAccountLock<T>(
    userId: string,
    operation: (lockToken: string) => Promise<T>,
  ) {
    const lockKey = 'nexora:shopping-chat:lock:' + userId;
    const token = randomUUID();
    const startedAt = Date.now();
    try {
      while (Date.now() - startedAt < LOCK_WAIT_MILLISECONDS) {
        const acquired = await this.redis.set(
          lockKey,
          token,
          'PX',
          LOCK_TTL_MILLISECONDS,
          'NX',
        );
        if (acquired === 'OK') {
          const heartbeat = setInterval(() => {
            void this.redis
              .eval(
                REFRESH_LOCK_SCRIPT,
                1,
                lockKey,
                token,
                LOCK_TTL_MILLISECONDS,
              )
              .catch(() => undefined);
          }, 20_000);
          heartbeat.unref();
          try {
            return await operation(token);
          } finally {
            clearInterval(heartbeat);
            await this.redis
              .eval(RELEASE_LOCK_SCRIPT, 1, lockKey, token)
              .catch(() => undefined);
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } catch (error) {
      throw this.storageFailure(error);
    }
    throw new GatewayTimeoutException({ code: 'CHAT_BUSY' });
  }

  private storageFailure(error: unknown) {
    if (error instanceof HttpException) return error;
    return new ServiceUnavailableException({
      code: 'SHOPPING_CHAT_STORAGE_UNAVAILABLE',
    });
  }
}
