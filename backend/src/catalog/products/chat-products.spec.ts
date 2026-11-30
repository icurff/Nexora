import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../database/prisma.service.js';
import { ProductRepository } from './product.repository.js';
import { ProductService } from './product.service.js';

type ChatVariant = {
  id: bigint;
  priceVnd: bigint;
  deletedAt: Date | null;
  options: Record<string, string>;
  inventory: { onHand: number; reserved: number } | null;
};

function product(
  sourceId: string,
  options: {
    id?: bigint;
    status?: string;
    priceVnd?: bigint | null;
    variants?: ChatVariant[];
    images?: Array<{
      variantId: bigint | null;
      isPrimary: boolean;
      imageAsset: { contentType: string; publicUrl: string };
    }>;
    onHand?: number;
    reserved?: number;
  } = {},
) {
  return {
    id: options.id ?? 1n,
    retailrocketItemId: sourceId,
    status: options.status ?? 'ACTIVE',
    name: 'Catalog test item',
    description: 'Test description',
    priceVnd: options.priceVnd ?? null,
    optionConfig: {
      order: ['color'],
      options: { color: { label: 'Màu sắc' } },
    },
    category: { id: 4n, name: 'Test category' },
    inventory:
      options.onHand === undefined
        ? null
        : { onHand: options.onHand, reserved: options.reserved ?? 0 },
    variants: options.variants ?? [],
    images: options.images ?? [],
  };
}

function variant(
  id: bigint,
  priceVnd: bigint,
  color: string,
  onHand: number,
  reserved = 0,
): ChatVariant {
  return {
    id,
    priceVnd,
    deletedAt: null,
    options: { color },
    inventory: { onHand, reserved },
  };
}

function image(variantId: bigint | null, publicUrl: string, isPrimary = false) {
  return {
    variantId,
    isPrimary,
    imageAsset: { contentType: 'image/jpeg', publicUrl },
  };
}

function serviceWithProducts(products: ReturnType<typeof product>[]) {
  const repository = {
    publicChatProducts: vi.fn().mockResolvedValue(products),
  };
  return {
    service: new ProductService(repository as never, {} as never),
    repository,
  };
}

describe('ProductService.resolveChatProducts', () => {
  it('applies required SKU options and price bounds to the same SKU', async () => {
    const item = product('source-sku', {
      variants: [
        variant(11n, 700n, 'Đen', 8, 8),
        variant(12n, 900n, 'Đen', 8, 3),
        variant(13n, 600n, 'Xanh', 8),
      ],
    });
    const { service } = serviceWithProducts([item]);

    const result = await service.resolveChatProducts(['source-sku'], {
      requiredOptions: { color: 'đen' },
      minPriceVnd: '700',
      minExclusive: true,
      maxPriceVnd: '900',
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      sourceId: 'source-sku',
      variantId: '12',
      priceVnd: '900',
      available: 5,
      options: { color: 'Đen' },
    });
  });

  it('applies inclusive and exclusive bounds without converting VND to floating point', async () => {
    const first = product('boundary-equal', {
      variants: [variant(21n, 900719925474099312345n, 'Đen', 5)],
    });
    const second = product('boundary-above', {
      id: 2n,
      variants: [variant(22n, 900719925474099312346n, 'Đen', 5)],
    });
    const { service } = serviceWithProducts([first, second]);
    const boundary = '900719925474099312345';

    const inclusive = await service.resolveChatProducts(
      ['boundary-equal', 'boundary-above'],
      { minPriceVnd: boundary, maxPriceVnd: boundary },
    );
    const exclusive = await service.resolveChatProducts(
      ['boundary-equal', 'boundary-above'],
      { minPriceVnd: boundary, minExclusive: true },
    );

    expect(inclusive.map((item) => item.sourceId)).toEqual(['boundary-equal']);
    expect(exclusive.map((item) => item.sourceId)).toEqual(['boundary-above']);
  });

  it('uses product price and inventory when no SKU exists', async () => {
    const item = product('source-no-sku', {
      priceVnd: 850000n,
      onHand: 9,
      reserved: 2,
      images: [image(null, '/catalog/no-sku.jpg', true)],
    });
    const { service } = serviceWithProducts([item]);

    const result = await service.resolveChatProducts(['source-no-sku'], {
      minPriceVnd: '800000',
      maxPriceVnd: '900000',
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      variantId: null,
      priceVnd: '850000',
      available: 7,
      options: {},
      imageUrl: '/catalog/no-sku.jpg',
    });
  });

  it('omits missing and inactive products while preserving the supplied order', async () => {
    const active = product('active-source', {
      id: 31n,
      priceVnd: 1000n,
      onHand: 3,
    });
    const { service, repository } = serviceWithProducts([active]);

    const result = await service.resolveChatProducts([
      'missing-source',
      'active-source',
      'inactive-source',
    ]);

    expect(repository.publicChatProducts).toHaveBeenCalledWith([
      'missing-source',
      'active-source',
      'inactive-source',
    ]);
    expect(result.map((item) => item.sourceId)).toEqual(['active-source']);
  });

  it('uses the matched SKU image before the primary product image', async () => {
    const item = product('source-images', {
      variants: [variant(41n, 500n, 'Đen', 2)],
      images: [
        image(null, '/catalog/product-primary.jpg', true),
        image(41n, '/catalog/black-sku.jpg'),
        image(42n, '/catalog/other-sku.jpg'),
      ],
    });
    const { service } = serviceWithProducts([item]);

    const result = await service.resolveChatProducts(['source-images'], {
      requiredOptions: { color: 'đen' },
    });

    expect(result[0]?.imageUrl).toBe('/catalog/black-sku.jpg');
  });

  it('rejects invalid price bounds before querying the catalog', async () => {
    const { service, repository } = serviceWithProducts([]);

    await expect(
      service.resolveChatProducts(['source'], { maxPriceVnd: '10.5' }),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_CHAT_PRICE_FILTER' },
    });
    await expect(
      service.resolveChatProducts(['source'], {
        minPriceVnd: '200',
        maxPriceVnd: '100',
      }),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_CHAT_PRICE_RANGE' },
    });
    expect(repository.publicChatProducts).not.toHaveBeenCalled();
  });
});

describe('ProductRepository.publicChatProducts', () => {
  it('queries only active products for the requested source IDs', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const repository = new ProductRepository({
      product: { findMany },
    } as never);

    await repository.publicChatProducts(['active-source', 'inactive-source']);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'ACTIVE',
          retailrocketItemId: {
            in: ['active-source', 'inactive-source'],
          },
        },
      }),
    );
  });
});

const runDatabaseCheck = process.env.RUN_CATALOG_DB_INTEGRATION === 'true';
const databaseCheck = runDatabaseCheck ? it : it.skip;

describe('Catalog chat lookup against the configured local database', () => {
  let prisma: PrismaService;
  let connected = false;

  beforeAll(async () => {
    if (!runDatabaseCheck) return;
    prisma = new PrismaService();
    await prisma.$connect();
    connected = true;
  });

  afterAll(async () => {
    if (connected) await prisma.$disconnect();
  });

  databaseCheck(
    'resolves one public snapshot row using its current Catalog price and image',
    async () => {
      const repository = new ProductRepository(prisma);
      const service = new ProductService(repository, prisma);
      const source = await prisma.product.findFirst({
        where: {
          status: 'ACTIVE',
          retailrocketItemId: { not: null },
        },
        select: { retailrocketItemId: true },
        orderBy: { id: 'asc' },
      });
      expect(source?.retailrocketItemId).toBeTruthy();

      const result = await service.resolveChatProducts([
        source!.retailrocketItemId!,
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]?.sourceId).toBe(source!.retailrocketItemId);
      expect(result[0]?.productId).toMatch(/^[1-9]\d*$/);
      expect(typeof result[0]?.name).toBe('string');
      expect(
        result[0]?.priceVnd === null || /^\d+$/.test(result[0].priceVnd),
      ).toBe(true);
      expect(
        result[0]?.imageUrl === null ||
          result[0].imageUrl.startsWith('/') ||
          /^https?:\/\//i.test(result[0].imageUrl),
      ).toBe(true);

      const missing = await service.resolveChatProducts([
        'chat-test-source-that-does-not-exist',
      ]);
      expect(missing).toEqual([]);
    },
    15_000,
  );

  databaseCheck(
    'applies exact VND bounds to an available real Catalog SKU',
    async () => {
      const candidates = await prisma.product.findMany({
        where: {
          status: 'ACTIVE',
          retailrocketItemId: { not: null },
        },
        select: {
          retailrocketItemId: true,
          variants: {
            where: { deletedAt: null },
            select: {
              id: true,
              priceVnd: true,
              options: true,
              inventory: { select: { onHand: true, reserved: true } },
            },
          },
        },
        orderBy: { id: 'asc' },
        take: 100,
      });
      const candidate = candidates.find((item) =>
        item.variants.some(
          (row) =>
            (row.inventory?.onHand ?? 0) - (row.inventory?.reserved ?? 0) > 0,
        ),
      );
      expect(candidate?.retailrocketItemId).toBeTruthy();
      const selectedVariant = candidate!.variants.find(
        (row) =>
          (row.inventory?.onHand ?? 0) - (row.inventory?.reserved ?? 0) > 0,
      )!;

      const repository = new ProductRepository(prisma);
      const service = new ProductService(repository, prisma);
      const result = await service.resolveChatProducts(
        [candidate!.retailrocketItemId!],
        {
          minPriceVnd: selectedVariant.priceVnd.toString(),
          maxPriceVnd: selectedVariant.priceVnd.toString(),
        },
      );

      expect(result.length).toBeGreaterThan(0);
      expect(
        result.every(
          (item) => item.priceVnd === selectedVariant.priceVnd.toString(),
        ),
      ).toBe(true);
      expect(
        result.some((item) => item.variantId === selectedVariant.id.toString()),
      ).toBe(true);
    },
    15_000,
  );
});
