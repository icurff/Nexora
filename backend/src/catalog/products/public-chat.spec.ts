import { describe, expect, it, vi } from 'vitest';
import { ProductService } from './product.service.js';

const makeProduct = (
  sourceId: string,
  variants: Array<{
    id: bigint;
    priceVnd: bigint;
    options: Record<string, string>;
    onHand: number;
    reserved?: number;
  }>,
) => ({
  id: sourceId === 'source-a' ? 101n : sourceId === 'source-b' ? 102n : 109n,
  retailrocketItemId: sourceId,
  name: 'Balo công sở',
  description: 'Balo dùng đi làm',
  status: 'ACTIVE',
  priceVnd: null,
  category: { id: 8n, name: 'Balo' },
  optionConfig: { options: { color_code: { label: 'Màu sắc' } } },
  inventory: null,
  variants: variants.map((variant) => ({
    id: variant.id,
    sku: 'BAG-' + variant.id,
    deletedAt: null,
    priceVnd: variant.priceVnd,
    options: variant.options,
    inventory: { onHand: variant.onHand, reserved: variant.reserved ?? 0 },
  })),
  images: [
    {
      variantId: null,
      isPrimary: true,
      imageAsset: { contentType: 'image/jpeg', publicUrl: '/bag.jpg' },
    },
  ],
});

describe('chat product resolution', () => {
  it('keeps source order and maps a color label to the matching live SKU', async () => {
    const repository = {
      publicChatProducts: vi.fn().mockResolvedValue([
        makeProduct('source-b', [
          {
            id: 2n,
            priceVnd: 700_000n,
            options: { color_code: 'nâu' },
            onHand: 3,
          },
          {
            id: 3n,
            priceVnd: 900_000n,
            options: { color_code: 'đen' },
            onHand: 4,
          },
        ]),
        makeProduct('source-a', [
          {
            id: 1n,
            priceVnd: 750_000n,
            options: { color_code: 'đen' },
            onHand: 2,
          },
        ]),
      ]),
    };
    const service = new ProductService(repository as never, {} as never);

    const products = await service.resolveChatProducts(
      ['source-a', 'source-b'],
      {
        maxPriceVnd: '800000',
        maxExclusive: true,
        requiredOptions: { color: 'đen' },
      },
    );

    expect(products.map((product) => product.sourceId)).toEqual(['source-a']);
    expect(products[0]).toMatchObject({
      productId: '101',
      variantId: '1',
      priceVnd: '750000',
      available: 2,
      options: { color_code: 'đen' },
      category: { name: 'Balo' },
    });
  });

  it('uses current availability and includes an unavailable SKU only for inspection', async () => {
    const repository = {
      publicChatProducts: vi.fn().mockResolvedValue([
        makeProduct('retailrocket-9', [
          {
            id: 9n,
            priceVnd: 600_000n,
            options: { color_code: 'đen' },
            onHand: 2,
            reserved: 2,
          },
        ]),
      ]),
    };
    const service = new ProductService(repository as never, {} as never);

    expect(
      await service.resolveChatProducts(['retailrocket-9'], {
        requiredOptions: { màu: 'đen' },
      }),
    ).toEqual([]);
    await expect(
      service.resolveChatProducts(['retailrocket-9'], {
        requiredOptions: { màu: 'đen' },
        includeUnavailable: true,
      }),
    ).resolves.toMatchObject([{ variantId: '9', available: 0 }]);
  });

  it('rejects malformed prices and impossible price ranges', async () => {
    const service = new ProductService(
      { publicChatProducts: vi.fn() } as never,
      {} as never,
    );

    await expect(
      service.resolveChatProducts(['source'], { maxPriceVnd: '1.5' }),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_CHAT_PRICE_FILTER' },
    });
    await expect(
      service.resolveChatProducts(['source'], {
        minPriceVnd: '900000',
        maxPriceVnd: '800000',
      }),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_CHAT_PRICE_RANGE' },
    });
  });
});
