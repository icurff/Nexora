import { Recommendations } from '../components/Recommendations';
import {
  ArrowRight,
  BadgeCheck,
  Package,
  PackageCheck,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { CategoryImage } from '../components/CategoryImage.js';
import {
  EmptyState,
  ProductGridSkeleton,
  SectionHeading,
  CatalogProductGrid,
} from '../components/catalog-components.js';
import { Button } from '@/components/ui/button';
import {
  formatVnd,
  getPublicCategories,
  getPublicProducts,
} from '../services/public-catalog-api.js';

const trustItems = [
  { icon: Truck, title: 'Fast delivery', text: 'Nationwide in 2–4 days' },
  { icon: ShieldCheck, title: 'Secure checkout', text: 'Multiple payment options' },
  { icon: PackageCheck, title: 'Easy returns', text: 'Within 7 days' },
  { icon: BadgeCheck, title: 'Selected for quality', text: 'Shop with confidence' },
];

export function HomePage() {
  const products = useQuery({
    queryKey: ['public-products', 1],
    queryFn: () => getPublicProducts(1),
    retry: false,
  });
  const items = products.data?.items ?? [];
  const featured = items.slice(0, 4);
  const artwork = items.filter((item) =>
    item.image?.contentType.startsWith('image/'),
  );
  const categoryQuery = useQuery({
    queryKey: ['public-categories'],
    queryFn: getPublicCategories,
    retry: false,
  });
  const rootCategories = (categoryQuery.data ?? []).filter(
    (category) => !category.parentId,
  );
  const categories = [...rootCategories]
    .sort(
      (a, b) =>
        Number(a.name.toLowerCase() === 'other') -
        Number(b.name.toLowerCase() === 'other'),
    )
    .slice(0, 4);
  const categoryPreviews = useQueries({
    queries: categories.map((category) => ({
      queryKey: ['category-preview', category.id],
      queryFn: () => getPublicProducts(1, undefined, category.id, 8),
      staleTime: 5 * 60 * 1000,
      retry: false,
    })),
  });
  const grid = (productsToShow: typeof items) =>
    products.isPending ? (
      <ProductGridSkeleton count={4} />
    ) : products.isError ? (
      <EmptyState
        title="Unable to load products"
        role="alert"
        description="Check your connection and try again."
      >
        <Button onClick={() => void products.refetch()}>Try again</Button>
      </EmptyState>
    ) : (
      <CatalogProductGrid products={productsToShow} />
    );
  return (
    <>
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 right-[-120px] size-[520px] rounded-full bg-primary-100/60 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[-180px] left-[-140px] size-[420px] rounded-full bg-surface-3 blur-3xl"
        />
        <div className="relative mx-auto grid w-full max-w-[1200px] items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:py-16">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold tracking-[0.14em] text-primary-700 uppercase shadow-xs">
              <span className="size-1.5 rounded-full bg-primary-500" />
              The new collection
            </span>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-ink-950 sm:text-5xl">
              Little things,
              <br />
              <span className="text-primary-600">everyday joy.</span>
            </h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-ink-500">
              Discover useful, beautiful products selected for your everyday
              life.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <Link to="/products">
                  Explore the collection <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="secondary" size="lg">
                <Link to="/categories">Browse categories</Link>
              </Button>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[460px] pt-6 lg:pt-0">
            <div className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-primary-100 via-primary-50 to-surface-3 shadow-md ring-1 ring-white/60">
              {artwork[0]?.image ? (
                <img
                  src={artwork[0].image.url}
                  alt={artwork[0].name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Package
                  className="size-16 text-primary-300"
                  strokeWidth={1.2}
                />
              )}
            </div>
            <span className="absolute -top-1 right-4 rotate-2 rounded-full bg-ink-900 px-4 py-2 text-[10px] font-bold tracking-[0.14em] text-white uppercase shadow-md sm:right-8">
              Nexora selected
            </span>
            {artwork[1] ? (
              <div className="absolute bottom-0 left-0 w-44 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-line sm:-left-6">
                <div className="grid h-28 place-items-center bg-surface-2 p-3">
                  {artwork[1].image ? (
                    <img
                      src={artwork[1].image.url}
                      alt={artwork[1].name}
                      className="max-h-full max-w-full object-contain mix-blend-multiply"
                    />
                  ) : null}
                </div>
                <div className="p-3">
                  <span className="text-[10px] font-bold tracking-[0.12em] text-ink-400 uppercase">
                    Favorite
                  </span>
                  <p className="mt-1 truncate text-sm font-medium text-ink-800">
                    {artwork[1].name}
                  </p>
                  {artwork[1].priceVnd !== null ? (
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-primary-600">
                      {formatVnd(artwork[1].priceVnd)}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>
      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid w-full max-w-[1200px] grid-cols-2 gap-x-6 gap-y-5 px-4 py-6 sm:px-6 lg:grid-cols-4">
          {trustItems.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600">
                <Icon className="size-5" strokeWidth={1.6} />
              </span>
              <span>
                <strong className="block text-sm font-semibold text-ink-900">
                  {title}
                </strong>
                <small className="mt-0.5 block text-xs text-ink-400">
                  {text}
                </small>
              </span>
            </div>
          ))}
        </div>
      </section>
      <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 sm:px-6">
        <Recommendations surface="home" />
        <section className="mt-14 sm:mt-16" id="shop-categories">
          <SectionHeading
            eyebrow="Shop by category"
            title="Find what you need"
            description="Explore collections selected for you."
            link="/categories"
            linkText="All categories"
          />
          {categoryQuery.isPending ? (
            <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div
                  key={index}
                  className="h-[180px] rounded-xl border border-line bg-surface p-3.5"
                >
                  <div className="h-full animate-pulse rounded-lg bg-surface-2" />
                </div>
              ))}
            </div>
          ) : null}
          {categoryQuery.isError ? (
            <EmptyState
              className="mt-6"
              title="Unable to load categories"
              role="alert"
            >
              <Button
                variant="secondary"
                onClick={() => void categoryQuery.refetch()}
              >
                Try again
              </Button>
            </EmptyState>
          ) : null}
          {categoryQuery.isSuccess && !categories.length ? (
            <p className="mt-6 text-sm text-ink-400">No categories available.</p>
          ) : null}
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {categories.map((category, index) => (
              <Link
                to={`/categories/${category.id}`}
                key={category.id}
                className="group flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary-200 hover:shadow-sm"
              >
                <span className="block aspect-[1.6] w-full overflow-hidden rounded-lg">
                  <CategoryImage
                    url={
                      categoryPreviews[index]?.data?.items.find((product) =>
                        product.image?.contentType.startsWith('image/'),
                      )?.image?.url
                    }
                  />
                </span>
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink-900">
                    {category.name}
                  </span>
                  <ArrowRight
                    size={16}
                    className="shrink-0 text-ink-300 transition-all group-hover:translate-x-0.5 group-hover:text-primary-600"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            ))}
          </div>
        </section>
        <section className="mt-14 sm:mt-16">
          <SectionHeading
            eyebrow="Favorites"
            title="Explore products"
            description="Discover products from our catalog."
            link="/products"
          />
          <div className="mt-6">{grid(featured)}</div>
        </section>
        <section className="mt-14 overflow-hidden rounded-2xl border border-primary-100 bg-primary-50 sm:mt-16">
          <div className="grid items-center gap-6 p-8 sm:p-10 lg:grid-cols-[1fr_auto]">
            <div>
              <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
                Nexora notes · 01
              </span>
              <h2 className="mt-2.5 text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
                Your space deserves thoughtful touches.
              </h2>
              <p className="mt-2 max-w-md text-sm text-ink-500">
                Discover pieces that make your space more inviting.
              </p>
              <Button asChild variant="secondary" className="mt-5">
                <Link to="/products">
                  Explore products <ArrowRight size={16} />
                </Link>
              </Button>
            </div>
            {artwork[2]?.image ? (
              <img
                src={artwork[2].image.url}
                alt={artwork[2].name}
                className="hidden h-52 w-44 place-self-center object-contain mix-blend-multiply lg:block"
              />
            ) : null}
          </div>
        </section>
        <section className="mt-14 sm:mt-16">
          <SectionHeading
            eyebrow="New at Nexora"
            title="A little more inspiration"
            link="/products"
          />
          <div className="mt-6">{grid(items.slice(4, 8))}</div>
        </section>
        <section className="mt-14 rounded-2xl border border-line bg-surface p-6 sm:p-8 sm:mt-16 lg:flex lg:items-center lg:justify-between lg:gap-10">
          <div>
            <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
              Notes from Nexora
            </span>
            <h2 className="mt-2.5 text-xl font-bold tracking-tight text-ink-950 sm:text-2xl">
              Good things, delivered to your inbox.
            </h2>
            <p className="mt-1.5 text-sm text-ink-400">
              Discover new collections and offers.
            </p>
          </div>
          <form
            className="flex h-11 w-full max-w-md shrink-0 overflow-hidden rounded-lg border border-line-strong bg-white transition-shadow focus-within:border-primary-200 focus-within:ring-3 focus-within:ring-primary-100"
            onSubmit={(event) => event.preventDefault()}
          >
            <input
              type="email"
              placeholder="Your email address"
              aria-label="Newsletter email address"
              className="min-w-0 flex-1 bg-transparent px-3.5 text-sm text-ink-800 outline-none placeholder:text-ink-300"
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 bg-primary-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-700"
            >
              Subscribe <ArrowRight size={15} />
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
