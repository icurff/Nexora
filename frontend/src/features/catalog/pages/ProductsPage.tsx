import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  CatalogProductGrid,
  CatalogPageHeader,
  EmptyState,
  PageBreadcrumbs,
  ProductGridSkeleton,
} from '../components/catalog-components.js';
import { Pagination } from '../components/Pagination.js';
import { Button } from '@/components/ui/button';
import { getPublicProducts } from '../services/public-catalog-api.js';

export function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const requestedPage = Number(params.get('page') ?? '1');
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
  const products = useQuery({
    queryKey: ['public-products', page],
    queryFn: () => getPublicProducts(page),
    retry: false,
    refetchOnWindowFocus: true,
  });
  const result = products.data;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <PageBreadcrumbs
        items={[{ label: 'Home', to: '/' }, { label: 'Products' }]}
      />
      <CatalogPageHeader
        eyebrow="Nexora store"
        title="All products"
        description="Explore products selected for you."
      />
      {products.isPending ? (
        <div className="mt-8">
          <ProductGridSkeleton />
        </div>
      ) : products.isError ? (
        <EmptyState
          className="mt-8"
          role="alert"
          title="Unable to load products"
          description="Check your connection and try again."
        >
          <Button onClick={() => void products.refetch()}>Try again</Button>
        </EmptyState>
      ) : (
        <>
          <p className="mt-6 text-sm text-ink-400">
            <strong className="font-semibold tabular-nums text-ink-800">
              {result?.total ?? 0}
            </strong>{' '}
            products
          </p>
          <div className="mt-4">
            <CatalogProductGrid products={result?.items ?? []} />
          </div>
          <Pagination
            page={page}
            totalPages={result?.totalPages ?? 0}
            label="Product pagination"
            onPageChange={(nextPage) => {
              const next = new URLSearchParams(params);
              if (nextPage === 1) next.delete('page');
              else next.set('page', String(nextPage));
              setParams(next);
            }}
          />
        </>
      )}
    </div>
  );
}
