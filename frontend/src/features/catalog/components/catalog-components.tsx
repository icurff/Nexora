import { ArrowRight, ChevronRight, Heart, Search } from 'lucide-react';
import { useState, type ComponentType, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { useToggleWishlist, useWishlist } from '../../wishlist/wishlist-api.js';
import { Skeleton } from '@/components/ui/skeleton';
import type { CatalogProduct } from '../services/public-catalog-api.js';
import { formatVnd as formatCatalogVnd } from '../services/public-catalog-api.js';

export function SectionHeading({
  eyebrow,
  title,
  description,
  link,
  linkText,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  link?: string;
  linkText?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow ? (
          <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
            {eyebrow}
          </span>
        ) : null}
        <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
          {title}
        </h2>
        {description ? (
          <p className="mt-1.5 text-sm text-ink-400">{description}</p>
        ) : null}
      </div>
      {link ? (
        <Link
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-600 transition-colors hover:text-primary-700"
          to={link}
        >
          {linkText ?? 'View all'} <ArrowRight size={16} />
        </Link>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Search,
  title,
  description,
  children,
  className,
  role,
}: {
  icon?: ComponentType<{ className?: string; strokeWidth?: number }>;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  role?: string;
}) {
  return (
    <div
      role={role}
      className={`flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-surface px-6 py-10 text-center ${className ?? ''}`}
    >
      <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-ink-400">
        <Icon className="size-6" strokeWidth={1.5} />
      </span>
      <h3 className="mt-4 text-lg font-semibold text-ink-900">{title}</h3>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm text-ink-400">{description}</p>
      ) : null}
      {children ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-xl border border-line bg-surface p-2">
          <Skeleton className="aspect-[1/0.95] w-full rounded-lg" />
          <div className="space-y-2 p-3">
            <Skeleton className="h-4 w-1/3 rounded-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function CatalogProductImage({ product }: { product: CatalogProduct }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const image = product.image;
  if (!image || failedUrl === image.url) {
    return (
      <span className="px-4 text-center text-xs font-medium text-ink-300">
        No image available
      </span>
    );
  }
  if (image.contentType.startsWith('video/')) {
    return (
      <video
        src={image.url}
        muted
        preload="metadata"
        aria-label={product.name}
        className="h-full w-full object-contain"
      />
    );
  }
  return (
    <img
      src={image.url}
      alt={image.altText || product.name}
      onError={() => setFailedUrl(image.url)}
      className="h-full w-full object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.04]"
    />
  );
}

export function ProductCard({ product }: { product: CatalogProduct }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const wishlist = useWishlist();
  const toggle = useToggleWishlist();
  const liked = wishlist.data?.includes(product.id) ?? false;
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-all duration-200 hover:-translate-y-0.5 hover:border-primary-200 hover:shadow-sm">
      <div className="relative m-2 mb-0 aspect-[1/0.95] overflow-hidden rounded-lg bg-surface-2">
        <Link
          to={`/products/${product.id}`}
          aria-label={`View ${product.name}`}
          className="grid h-full w-full place-items-center"
        >
          <CatalogProductImage product={product} />
        </Link>
        <button
          className={`absolute top-2.5 right-2.5 grid size-9 place-items-center rounded-full bg-white/95 text-ink-500 ring-1 ring-line transition-colors hover:text-danger-600 focus-visible:ring-2 focus-visible:ring-primary-300 ${liked ? 'text-danger-600' : ''}`}
          aria-label={liked ? 'Remove from wishlist' : 'Add to wishlist'}
          disabled={toggle.isPending || (Boolean(user) && !wishlist.data)}
          onClick={() => {
            if (!user) {
              navigate('/login', {
                state: { from: { pathname: `/products/${product.id}` } },
              });
              return;
            }
            toggle.mutate({
              id: product.id,
              liked,
            });
          }}
        >
          <Heart size={17} fill={liked ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <span
          className="max-w-full self-start truncate rounded-full bg-primary-50 px-2.5 py-1 text-xs font-semibold text-primary-700"
          title={product.category.name}
        >
          {product.category.name}
        </span>
        <Link
          to={`/products/${product.id}`}
          className="mt-2 line-clamp-2 text-sm font-semibold text-ink-900 transition-colors hover:text-primary-600"
          title={product.name}
        >
          {product.name}
        </Link>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-4">
          <span className="text-base font-bold tabular-nums text-ink-950">
            {product.priceVnd === null
              ? 'Price unavailable'
              : formatCatalogVnd(product.priceVnd)}
          </span>
          <span
            className={`text-xs font-medium ${product.available > 0 ? 'text-success-600' : 'text-ink-300'}`}
          >
            {product.available > 0 ? 'In stock' : 'Out of stock'}
          </span>
        </div>
      </div>
    </article>
  );
}

export function CatalogProductGrid({
  products,
}: {
  products: CatalogProduct[];
}) {
  const toggle = useToggleWishlist();
  const wishlist = useWishlist();
  if (!products.length)
    return (
      <EmptyState
        title="No products available"
        description="Please check back later or explore another category."
      />
    );
  return (
    <>
      <div className="grid grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
      {toggle.isError || wishlist.isError ? (
        <p role="alert" className="mt-4 text-sm text-danger-600">
          Unable to update wishlist. Please try again.
        </p>
      ) : null}
    </>
  );
}

export function PageBreadcrumbs({
  items,
}: {
  items: Array<{ label: string; to?: string; className?: string }>;
}) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="mb-6 flex min-w-0 items-center gap-1.5 text-sm text-ink-400"
    >
      {items.map((item, index) => (
        <span
          key={`${item.label}-${index}`}
          className="flex min-w-0 items-center gap-1.5"
        >
          {index > 0 ? (
            <ChevronRight size={14} className="shrink-0 text-ink-300" />
          ) : null}
          {item.to ? (
            <Link
              to={item.to}
              className={`shrink-0 transition-colors hover:text-primary-600 ${item.className ?? ''}`}
            >
              {item.label}
            </Link>
          ) : (
            <span
              aria-current="page"
              className={`min-w-0 truncate ${item.className ?? ''}`}
              title={item.label}
            >
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function CatalogPageHeader({
  eyebrow,
  title,
  description,
  meta,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  meta?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? (
          <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
            {eyebrow}
          </span>
        ) : null}
        <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-ink-950 sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 text-sm text-ink-400">{description}</p>
        ) : null}
      </div>
      {meta ? <div className="pb-1 text-sm text-ink-400">{meta}</div> : null}
    </div>
  );
}
