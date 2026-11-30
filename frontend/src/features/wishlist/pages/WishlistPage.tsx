import { useQueries } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../auth/hooks/useAuth';
import {
  CatalogProductGrid,
  CatalogPageHeader,
  EmptyState,
  PageBreadcrumbs,
} from '../../catalog/components/catalog-components.js';
import { getPublicProduct } from '../../catalog/services/public-catalog-api.js';
import { useWishlist } from '../wishlist-api.js';
import { Button } from '@/components/ui/button';

export function WishlistPage() {
  const { user, status } = useAuth();
  const wishlist = useWishlist();
  const queries = useQueries({
    queries: (wishlist.data ?? []).map((id) => ({
      queryKey: ['public-product', id],
      queryFn: () => getPublicProduct(id),
      retry: false,
    })),
  });
  if (status === 'loading')
    return (
      <div
        className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12"
        role="status"
      >
        <p className="text-sm text-ink-400">Loading wishlist…</p>
      </div>
    );
  if (!user)
    return (
      <Navigate
        to="/login"
        state={{ from: { pathname: '/wishlist' } }}
        replace
      />
    );
  const loading =
    wishlist.isPending || queries.some((query) => query.isPending);
  const error = wishlist.isError || queries.some((query) => query.isError);
  const products = queries.flatMap((query) => {
    const product = query.data;
    if (!product) return [];
    const prices = product.variants.map((variant) => BigInt(variant.priceVnd));
    const priceVnd = prices.length
      ? prices.reduce((a, b) => (a < b ? a : b)).toString()
      : product.priceVnd;
    return [
      {
        id: product.id,
        name: product.name,
        description: product.description,
        category: product.category,
        priceVnd,
        available: product.variants.length
          ? product.variants.reduce(
              (total, variant) => total + variant.available,
              0,
            )
          : product.available,
        image:
          product.images.find((image) => image.isPrimary) ??
          product.images[0] ??
          null,
      },
    ];
  });
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <PageBreadcrumbs
        items={[{ label: 'Home', to: '/' }, { label: 'Wishlist' }]}
      />
      <CatalogPageHeader
        title="Wishlist"
        description="Save products to view later."
      />
      {loading ? (
        <p role="status" className="mt-6 text-sm text-ink-400">
          Loading wishlist…
        </p>
      ) : null}
      {error ? (
        <EmptyState className="mt-6" role="alert" title="Unable to load wishlist.">
          <Button
            variant="secondary"
            onClick={() => {
              void wishlist.refetch();
              queries.forEach((query) => void query.refetch());
            }}
          >
            Try again
          </Button>
        </EmptyState>
      ) : null}
      {!loading && !error ? (
        products.length ? (
          <div className="mt-6">
            <CatalogProductGrid products={products} />
          </div>
        ) : (
          <EmptyState className="mt-6" title="Your wishlist is empty">
            <Button asChild>
              <Link to="/products">Explore products</Link>
            </Button>
          </EmptyState>
        )
      ) : null}
    </div>
  );
}
