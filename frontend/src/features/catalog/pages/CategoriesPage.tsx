import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CategoryImage } from '../components/CategoryImage.js';
import {
  CatalogPageHeader,
  EmptyState,
  PageBreadcrumbs,
} from '../components/catalog-components.js';
import { Button } from '@/components/ui/button';
import {
  getPublicCategories,
  getPublicProducts,
} from '../services/public-catalog-api.js';

export function CategoriesPage() {
  const query = useQuery({
    queryKey: ['public-categories'],
    queryFn: getPublicCategories,
    retry: false,
  });
  const previews = useQueries({
    queries: (query.data ?? []).map((category) => ({
      queryKey: ['category-preview', category.id],
      queryFn: () => getPublicProducts(1, undefined, category.id, 8),
      staleTime: 5 * 60 * 1000,
      retry: false,
    })),
  });
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <PageBreadcrumbs
        items={[{ label: 'Home', to: '/' }, { label: 'Categories' }]}
      />
      <CatalogPageHeader
        title="Product categories"
        description="Explore our categories."
      />
      {query.isPending ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div
              key={index}
              className="h-[108px] animate-pulse rounded-xl border border-line bg-surface"
            />
          ))}
        </div>
      ) : null}
      {query.isError ? (
        <EmptyState
          className="mt-8"
          role="alert"
          title="Unable to load categories"
          description="Check your connection and try again."
        >
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </EmptyState>
      ) : null}
      {query.data?.length === 0 ? (
        <p className="mt-8 text-sm text-ink-400">No categories available.</p>
      ) : null}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {query.data?.map((category, index) => (
          <Link
            to={`/categories/${category.id}`}
            key={category.id}
            className="group flex items-center gap-4 rounded-xl border border-line bg-surface p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary-200 hover:shadow-sm"
          >
            <span className="block size-16 shrink-0 overflow-hidden rounded-lg">
              <CategoryImage
                url={
                  previews[index]?.data?.items.find((product) =>
                    product.image?.contentType.startsWith('image/'),
                  )?.image?.url
                }
              />
            </span>
            <h2 className="min-w-0 flex-1 text-sm font-semibold text-ink-900 transition-colors group-hover:text-primary-600">
              {category.name}
            </h2>
            <ArrowRight
              size={17}
              className="shrink-0 text-ink-300 transition-all group-hover:translate-x-0.5 group-hover:text-primary-600"
              aria-hidden="true"
            />
          </Link>
        ))}
      </div>
    </div>
  );
}
