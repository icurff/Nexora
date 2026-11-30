import { apiClient } from '../../../services/api-client';

export type CatalogImage = {
  id: string;
  url: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
  contentType: string;
};
export type CatalogVariant = {
  id: string;
  sku: string;
  options: Record<string, string>;
  priceVnd: string;
  available: number;
  images: CatalogImage[];
};
export type CatalogProduct = {
  id: string;
  name: string;
  description: string;
  category: { id: string; name: string };
  priceVnd: string | null;
  available: number;
  image: CatalogImage | null;
};
export type CatalogProductDetail = {
  id: string;
  name: string;
  description: string;
  category: { id: string; name: string };
  optionConfig: { options: Array<{ code: string; label: string }> };
  priceVnd: string | null;
  available: number;
  variants: CatalogVariant[];
  images: CatalogImage[];
};
export type ProductPage = {
  items: CatalogProduct[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type CatalogCategory = {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
};

export async function getPublicCategories(): Promise<CatalogCategory[]> {
  return (await apiClient.get<{ items: CatalogCategory[] }>('/categories')).data
    .items;
}

export async function getPublicProducts(
  page = 1,
  q?: string,
  categoryId?: string,
  pageSize = 20,
): Promise<ProductPage> {
  return (
    await apiClient.get<ProductPage>('/products', {
      params: {
        page,
        pageSize,
        ...(q ? { q } : {}),
        ...(categoryId ? { categoryId } : {}),
      },
    })
  ).data;
}

export async function getPublicProduct(
  id: string,
): Promise<CatalogProductDetail> {
  return (await apiClient.get<CatalogProductDetail>(`/products/${id}`)).data;
}

// Public storefront search by image; ranks the catalog by image similarity.
export async function searchProductsByImage(image: File): Promise<{
  items: CatalogProduct[];
}> {
  const body = new FormData();
  body.set('image', image);
  return (
    await apiClient.post<{ items: CatalogProduct[] }>(
      '/shopping/image-search',
      body,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    )
  ).data;
}

export function formatVnd(value: string | bigint) {
  return `${new Intl.NumberFormat('vi-VN').format(BigInt(value))} ₫`;
}
