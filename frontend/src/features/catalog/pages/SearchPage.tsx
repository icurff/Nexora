import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  CatalogProductGrid,
  EmptyState,
  PageBreadcrumbs,
  ProductGridSkeleton,
} from '../components/catalog-components.js';
import { Pagination } from '../components/Pagination.js';
import { Button } from '@/components/ui/button';
import {
  getPublicProducts,
  searchProductsByImage,
} from '../services/public-catalog-api.js';
import { trackEvent } from '../../../services/tracking-api';

type ImageSearchState = {
  searchImage: File;
  previewUrl: string | null;
};

function readImageSearchState(state: unknown): ImageSearchState | null {
  if (
    state &&
    typeof state === 'object' &&
    (state as ImageSearchState).searchImage instanceof File
  )
    return state as ImageSearchState;
  return null;
}

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const imageSearch = readImageSearchState(location.state);
  const submitted = (params.get('q') ?? '').trim().slice(0, 100);
  const requestedPage = Number(params.get('page') ?? '1');
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;

  useEffect(() => {
    if (submitted)
      void trackEvent({ eventType: 'search', queryLength: submitted.length });
  }, [submitted]);
  const products = useQuery({
    queryKey: ['public-products', 'search', submitted, page],
    queryFn: () => getPublicProducts(page, submitted),
    enabled: Boolean(submitted),
    retry: false,
  });
  const imageResults = useQuery({
    queryKey: ['public-products', 'image-search'],
    queryFn: () => searchProductsByImage(imageSearch!.searchImage),
    enabled: Boolean(imageSearch),
    retry: false,
    staleTime: Infinity,
  });

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <PageBreadcrumbs
        items={[{ label: 'Home', to: '/' }, { label: 'Search' }]}
      />
      <div className="mx-auto max-w-2xl text-center">
        <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
          Search products
        </span>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink-950 sm:text-4xl">
          {imageSearch ? (
            'Results for your image'
          ) : submitted ? (
            <>
              Results for <span className="text-primary-600">“{submitted}”</span>
            </>
          ) : (
            'What are you looking for?'
          )}
        </h1>
        <form
          className="mx-auto mt-6 flex h-12 max-w-xl items-center gap-2 overflow-hidden rounded-full border border-line-strong bg-white pl-5 shadow-xs transition-shadow focus-within:border-primary-200 focus-within:ring-3 focus-within:ring-primary-100"
          onSubmit={(event) => {
            event.preventDefault();
            const keyword = String(
              new FormData(event.currentTarget).get('q') ?? '',
            ).trim();
            setParams(keyword ? { q: keyword } : {});
          }}
        >
          <Search className="size-4.5 shrink-0 text-ink-400" />
          <input
            key={submitted}
            name="q"
            defaultValue={submitted}
            maxLength={100}
            placeholder="Enter a product name or category"
            aria-label="Search keywords"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-ink-800 outline-none placeholder:text-ink-300"
          />
          <button
            type="submit"
            className="h-full shrink-0 bg-primary-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-primary-700"
          >
            Search
          </button>
        </form>
        {imageSearch ? (
          <p className="mt-3.5 text-sm text-ink-400">
            Finding products similar to your image.
          </p>
        ) : !submitted ? (
          <p className="mt-3.5 text-sm text-ink-400">
            Enter a product name or category to get started.
          </p>
        ) : products.isSuccess ? (
          <p className="mt-3.5 text-sm tabular-nums text-ink-400">
            Found {products.data.total} matching products
          </p>
        ) : null}
        {imageSearch?.previewUrl && (
          <img
            src={imageSearch.previewUrl}
            alt="Search image preview"
            className="mx-auto mt-4 size-24 rounded-xl border border-line object-cover"
          />
        )}
      </div>
      {imageSearch ? (
        <div className="mt-10">
          {imageResults.isPending ? (
            <ProductGridSkeleton />
          ) : imageResults.isError ? (
            <EmptyState
              role="alert"
              title="Unable to search by image"
              description="Check your connection and try again."
            >
              <Button onClick={() => void imageResults.refetch()}>
                Try again
              </Button>
            </EmptyState>
          ) : imageResults.data.items.length ? (
            <CatalogProductGrid products={imageResults.data.items} />
          ) : (
            <EmptyState
              title="No similar products found"
              description="Try a different image or search by keywords."
            />
          )}
        </div>
      ) : submitted ? (
        <div className="mt-10">
          {products.isPending ? (
            <ProductGridSkeleton />
          ) : products.isError ? (
            <EmptyState
              role="alert"
              title="Unable to search products"
              description="Check your connection and try again."
            >
              <Button onClick={() => void products.refetch()}>
                Try again
              </Button>
            </EmptyState>
          ) : products.data.items.length ? (
            <>
              <CatalogProductGrid products={products.data.items} />
              <Pagination
                page={page}
                totalPages={products.data.totalPages}
                label="Search results pagination"
                onPageChange={(nextPage) => {
                  const next = new URLSearchParams(params);
                  if (nextPage === 1) next.delete('page');
                  else next.set('page', String(nextPage));
                  setParams(next);
                }}
              />
            </>
          ) : (
            <EmptyState
              title="No products found"
              description="Try different keywords."
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
