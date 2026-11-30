import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  CatalogProductGrid,
  CatalogPageHeader,
  EmptyState,
  PageBreadcrumbs,
  ProductGridSkeleton,
} from '../components/catalog-components.js';
import { Pagination } from '../components/Pagination.js';
import { Button } from '@/components/ui/button';
import {
  getPublicCategories,
  getPublicProducts,
} from '../services/public-catalog-api.js';

export function CategoryPage() {
  const { id = '' } = useParams();
  return <CategoryContent key={id} id={id} />;
}

function CategoryContent({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const categories = useQuery({
    queryKey: ['public-categories'],
    queryFn: getPublicCategories,
    retry: false,
  });
  const products = useQuery({
    queryKey: ['public-products', 'category', id, page],
    queryFn: () => getPublicProducts(page, undefined, id),
    enabled: Boolean(id),
    retry: false,
  });
  const category = categories.data?.find((item) => item.id === id);
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <PageBreadcrumbs
        items={[
          { label: 'Home', to: '/' },
          { label: 'Categories', to: '/categories' },
          { label: category?.name ?? 'Category' },
        ]}
      />
      {categories.isPending || products.isPending ? (
        <>
          <div className="h-[132px] animate-pulse rounded-2xl bg-surface-2" />
          <div className="mt-8">
            <ProductGridSkeleton />
          </div>
        </>
      ) : null}
      {categories.isError ||
      (products.isError && (!categories.data || category)) ? (
        <EmptyState
          role="alert"
          title="Unable to load this category"
          description="Check your connection and try again."
        >
          <Button
            variant="secondary"
            onClick={() => {
              void categories.refetch();
              void products.refetch();
            }}
          >
            Try again
          </Button>
        </EmptyState>
      ) : null}
      {categories.data && !category && !products.isPending ? (
        <EmptyState title="Category not found" description="Browse all categories instead.">
          <Button asChild variant="secondary">
            <Link to="/categories">View categories</Link>
          </Button>
        </EmptyState>
      ) : null}
      {category && products.data ? (
        <>
          <div className="overflow-hidden rounded-2xl bg-gradient-to-r from-primary-50 via-primary-50/60 to-surface-2 p-7 sm:p-9">
            <CatalogPageHeader
              title={category.name}
              meta={
                <span className="tabular-nums">
                  {products.data.total} products
                </span>
              }
            />
          </div>
          <div className="mt-8">
            <CatalogProductGrid products={products.data.items} />
          </div>
          <Pagination
            page={page}
            totalPages={products.data.totalPages}
            label="Category pagination"
            onPageChange={(nextPage) => {
              setPage(nextPage);
              window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            }}
          />
        </>
      ) : null}
    </div>
  );
}
