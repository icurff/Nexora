import { Recommendations } from '../components/Recommendations';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Check,
  ChevronRight,
  Minus,
  PackageCheck,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { useAddCartItem } from '../../cart/hooks/useCart.js';
import { formatVnd, getPublicProduct } from '../services/public-catalog-api.js';
import { trackEvent } from '../../../services/tracking-api';
import { ApiError } from '../../../services/api-client.js';
import { ProductReviews } from '../components/ProductReviews.js';
import { PageBreadcrumbs } from '../components/catalog-components.js';
import { Button } from '@/components/ui/button';

type PendingAdd = { variantId?: string; productId?: string; quantity: number };

export function ProductDetailPage() {
  const { id = '' } = useParams();
  return <ProductDetail key={id} id={id} />;
}

function ProductDetail({ id }: { id: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const addMutation = useAddCartItem();
  const pendingAdd = (location.state as { pendingAdd?: PendingAdd } | null)
    ?.pendingAdd;
  const [quantity, setQuantity] = useState(() =>
    Math.max(1, pendingAdd?.quantity ?? 1),
  );
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [preferredVariantId, setPreferredVariantId] = useState<string | null>(
    () => pendingAdd?.variantId ?? null,
  );
  const [notice, setNotice] = useState(() =>
    pendingAdd
      ? 'You are signed in. Check your selection and confirm to add it to your cart.'
      : '',
  );
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [descriptionOverflows, setDescriptionOverflows] = useState(false);
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const query = useQuery({
    queryKey: ['public-product', id],
    queryFn: () => getPublicProduct(id),
    enabled: Boolean(id),
    retry: false,
  });
  const product = query.data;
  useEffect(() => {
    const element = descriptionRef.current;
    if (!element || descriptionExpanded) return;
    const measure = () =>
      setDescriptionOverflows(element.scrollHeight > element.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [product?.description, descriptionExpanded]);
  const options = useMemo(() => product?.optionConfig.options ?? [], [product]);
  const matchingVariants = useMemo(
    () =>
      product?.variants.filter((variant) =>
        options.every(
          ({ code }) =>
            !selection[code] || selection[code] === variant.options[code],
        ),
      ) ?? [],
    [options, product, selection],
  );
  const selectedVariant = useMemo(() => {
    if (!product) return undefined;
    if (preferredVariantId) {
      const preferred = product.variants.find(
        (variant) => variant.id === preferredVariantId,
      );
      if (preferred) return preferred;
    }
    if (product.variants.length === 1) return product.variants[0];
    if (options.some(({ code }) => !selection[code])) return undefined;
    return product.variants.find((variant) =>
      options.every(({ code }) => selection[code] === variant.options[code]),
    );
  }, [options, preferredVariantId, product, selection]);
  // Log VIEW when show product successful
  const [trackingReady, setTrackingReady] = useState(false);
  const trackedProductIds = useRef(new Set<string>());

  useEffect(() => {
    if (!product?.id || trackedProductIds.current.has(product.id)) {
      return;
    }

    trackedProductIds.current.add(product.id);

    void trackEvent({
      eventType: 'view',
      productId: product.id,
    }).finally(() => setTrackingReady(true));
  }, [product?.id]);

  const gallery = selectedVariant?.images.length
    ? selectedVariant.images
    : (product?.images ?? []);
  const heroImage =
    gallery.find((image) => image.id === selectedImageId) ??
    gallery.find((image) => image.isPrimary) ??
    gallery[0];
  const addErrorCode = (addMutation.error as { code?: string } | null)?.code;
  const addErrorStatus = (addMutation.error as { status?: number } | null)
    ?.status;

  function chooseOption(code: string, value: string) {
    const preferred = product?.variants.find(
      (variant) => variant.id === preferredVariantId,
    );
    const next = { ...preferred?.options, ...selection, [code]: value };
    for (const option of options) {
      if (option.code === code || !next[option.code]) continue;
      const compatible = product?.variants.some((variant) =>
        options.every(
          ({ code: optionCode }) =>
            !next[optionCode] ||
            next[optionCode] === variant.options[optionCode],
        ),
      );
      if (!compatible) delete next[option.code];
    }
    setPreferredVariantId(null);
    setSelection(next);
    setNotice('');
    if (pendingAdd) navigate(location.pathname, { replace: true, state: null });
  }

  async function addToCart() {
    if (!product) return;
    if (product.variants.length ? !selectedVariant : product.priceVnd === null)
      return;
    const target = selectedVariant
      ? { variantId: selectedVariant.id }
      : { productId: product.id };
    setNotice('');
    if (!user) {
      navigate('/login', {
        state: {
          from: { pathname: `/products/${id}` },
          pendingAdd: { ...target, quantity },
        },
      });
      return;
    }
    try {
      await addMutation.mutateAsync({ ...target, quantity });
      setNotice('Added to your cart.');
      setPreferredVariantId(null);
      if (pendingAdd)
        navigate(location.pathname, { replace: true, state: null });
    } catch {
      // The API error is displayed below; the selection stays available to edit.
    }
  }

  if (query.isPending)
    return (
      <div
        className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12"
        role="status"
      >
        <p className="text-sm text-ink-400">Loading product...</p>
      </div>
    );
  if (query.isError || !product)
    return (
      <div
        className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12"
        role="alert"
      >
        <div className="rounded-xl border border-dashed border-line-strong bg-surface px-6 py-10 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-ink-950">
            {query.error instanceof ApiError && query.error.status === 404
              ? 'Product not found'
              : 'Unable to load product'}
          </h1>
          <p className="mt-2 text-sm text-ink-400">
            {query.error instanceof ApiError && query.error.status === 404
              ? 'This product does not exist or is no longer available.'
              : 'Check your connection and try again.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {!(query.error instanceof ApiError && query.error.status === 404) ? (
              <Button
                variant="secondary"
                onClick={() => void query.refetch()}
              >
                Try again
              </Button>
            ) : null}
            <Button asChild>
              <Link to="/products">Back to products</Link>
            </Button>
          </div>
        </div>
      </div>
    );

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <PageBreadcrumbs
        items={[
          { label: 'Home', to: '/' },
          { label: 'Products', to: '/products' },
          {
            label: product.category.name,
            to: `/categories/${product.category.id}`,
            className: 'max-w-[140px] sm:max-w-[220px] truncate',
          },
          {
            label: product.name,
            className: 'max-w-[180px] sm:max-w-[280px]',
          },
        ]}
      />
      <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-14">
        <div className="min-w-0">
          <div className="relative grid aspect-square place-items-center overflow-hidden rounded-2xl bg-surface-2">
            {heroImage &&
            failedImageUrl !== heroImage.url &&
            heroImage.contentType.startsWith('video/') ? (
              <video
                src={heroImage.url}
                controls
                preload="metadata"
                onError={() => setFailedImageUrl(heroImage.url)}
                className="h-full w-full object-contain"
              />
            ) : heroImage && failedImageUrl !== heroImage.url ? (
              <img
                src={heroImage.url}
                alt={heroImage.altText || product.name}
                onError={() => setFailedImageUrl(heroImage.url)}
                className="h-full w-full object-contain mix-blend-multiply"
              />
            ) : (
              <span className="px-4 text-center text-xs font-medium text-ink-300">
                No image available
              </span>
            )}
          </div>
          {gallery.length > 1 ? (
            <div className="mt-2.5 flex gap-2.5">
              {gallery.map((image) => (
                <button
                  type="button"
                  key={image.id}
                  aria-label={`View image of ${image.altText || product.name}`}
                  onClick={() => {
                    setSelectedImageId(image.id);
                    setFailedImageUrl(null);
                  }}
                  className={`size-16 overflow-hidden rounded-lg border-2 bg-white p-1 transition-colors ${
                    image.id === heroImage?.id
                      ? 'border-primary-600'
                      : 'border-line hover:border-line-strong'
                  }`}
                >
                  {image.contentType.startsWith('video/') ? (
                    <video
                      src={image.url}
                      muted
                      preload="metadata"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <img
                      src={image.url}
                      alt=""
                      className="h-full w-full object-contain"
                    />
                  )}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="min-w-0">
          <Link
            className="inline-flex items-center gap-0.5 self-start rounded-full bg-primary-50 px-3 py-1 text-xs font-semibold text-primary-700 transition-colors hover:bg-primary-100"
            to={`/categories/${product.category.id}`}
          >
            {product.category.name}
            <ChevronRight size={15} aria-hidden="true" />
          </Link>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-ink-950 sm:text-4xl">
            {product.name}
          </h1>
          <div className="mt-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                (selectedVariant?.available ??
                  (!product.variants.length ? product.available : 0)) > 0
                  ? 'bg-success-100 text-success-700'
                  : product.variants.length && !selectedVariant
                    ? 'bg-warning-100 text-warning-700'
                    : 'bg-danger-100 text-danger-700'
              }`}
            >
              <span className="size-1.5 rounded-full bg-current" />
              {(selectedVariant?.available ??
                (!product.variants.length ? product.available : 0)) > 0
                ? 'In stock'
                : product.variants.length && !selectedVariant
                  ? 'Choose an option'
                  : 'Out of stock'}
            </span>
          </div>
          <strong className="mt-5 block text-2xl font-bold tabular-nums text-ink-950 sm:text-3xl">
            {selectedVariant
              ? formatVnd(selectedVariant.priceVnd)
              : product.variants.length
                ? (() => {
                    const relevantVariants = Object.keys(selection).length
                      ? matchingVariants
                      : product.variants;
                    const prices = relevantVariants.map((variant) =>
                      BigInt(variant.priceVnd),
                    );
                    const min = prices.reduce(
                      (current, price) => (price < current ? price : current),
                      prices[0] ?? BigInt(product.variants[0].priceVnd),
                    );
                    const max = prices.reduce(
                      (current, price) => (price > current ? price : current),
                      prices[0] ?? min,
                    );
                    if (min === max) return formatVnd(min);
                    return Object.keys(selection).length
                      ? `${formatVnd(min)} – ${formatVnd(max)}`
                      : `From ${formatVnd(min)}`;
                  })()
                : product.priceVnd === null
                  ? 'Price unavailable'
                  : formatVnd(product.priceVnd)}
          </strong>
          <div className="my-6 h-px bg-line" />
          {pendingAdd &&
          ((pendingAdd.productId &&
            (pendingAdd.productId !== product.id ||
              product.variants.length > 0)) ||
            (pendingAdd.variantId &&
              product.variants.every(
                (variant) => variant.id !== pendingAdd.variantId,
              ))) ? (
            <div
              role="alert"
              className="mt-3 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
            >
              The selected variant is no longer available. Please choose
              another.
            </div>
          ) : null}
          {product.variants.length
            ? options.map((option) => {
                const values = [
                  ...new Set(
                    product.variants
                      .map((variant) => variant.options[option.code])
                      .filter(Boolean),
                  ),
                ];
                return (
                  <fieldset className="mt-5 border-0 p-0" key={option.code}>
                    <legend className="text-sm font-semibold text-ink-700">
                      {option.label}
                    </legend>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {values.map((value) => {
                        const enabled = product.variants.some(
                          (variant) => variant.options[option.code] === value,
                        );
                        return (
                          <button
                            type="button"
                            key={value}
                            disabled={!enabled}
                            className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                              selection[option.code] === value
                                ? 'border-primary-600 bg-primary-50 text-primary-700'
                                : 'border-line-strong bg-white text-ink-600 hover:border-primary-200'
                            }${
                              !enabled
                                ? ' cursor-not-allowed opacity-40 line-through'
                                : ''
                            }`}
                            onClick={() => chooseOption(option.code, value)}
                          >
                            {value}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })
            : null}
          <div className="mt-7 flex items-center gap-2.5">
            <div className="flex h-11 items-center rounded-md border border-line-strong bg-white">
              <button
                type="button"
                onClick={() =>
                  setQuantity((current) => Math.max(1, current - 1))
                }
                aria-label="Decrease quantity"
                className="grid size-10 place-items-center text-ink-600 transition-colors hover:text-ink-900"
              >
                <Minus size={15} />
              </button>
              <span className="w-10 text-center text-sm font-semibold tabular-nums text-ink-800">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() =>
                  setQuantity((current) =>
                    Math.min(
                      current + 1,
                      (selectedVariant?.available ?? product.available) ||
                        current + 1,
                    ),
                  )
                }
                aria-label="Increase quantity"
                className="grid size-10 place-items-center text-ink-600 transition-colors hover:text-ink-900"
              >
                <Plus size={15} />
              </button>
            </div>
            <Button
              size="lg"
              className="flex-1"
              disabled={
                (product.variants.length
                  ? !selectedVariant || selectedVariant.available < 1
                  : product.available < 1 || product.priceVnd === null) ||
                addMutation.isPending
              }
              onClick={() => void addToCart()}
            >
              <ShoppingCart size={17} />
              {addMutation.isPending ? 'Adding...' : 'Add to cart'}
            </Button>
          </div>
          {addMutation.isError ? (
            <div
              role="alert"
              className="mt-3 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
            >
              {addErrorCode === 'INSUFFICIENT_STOCK'
                ? 'There is not enough stock. Please reload the product.'
                : addErrorStatus === 0
                  ? 'The result is unknown. Your cart has been refreshed; check it before trying again.'
                  : 'Unable to add to cart. Please try again.'}
            </div>
          ) : null}
          {notice ? (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-success-200 bg-success-100/60 px-3.5 py-2.5 text-sm text-success-700">
              <Check size={15} className="mt-0.5 shrink-0" />
              <span>
                {notice}{' '}
                <Link
                  className="font-semibold text-primary-700 underline-offset-2 hover:underline"
                  to="/cart"
                >
                  View cart
                </Link>
              </span>
            </div>
          ) : null}
          <div className="mt-7 grid grid-cols-1 gap-3 border-t border-line pt-5 sm:grid-cols-3">
            <span className="flex items-center gap-2 text-xs text-ink-400">
              <Truck className="size-4 shrink-0 text-primary-600" /> Delivery
              details at checkout
            </span>
            <span className="flex items-center gap-2 text-xs text-ink-400">
              <ShieldCheck className="size-4 shrink-0 text-primary-600" />{' '}
              Product options available
            </span>
            <span className="flex items-center gap-2 text-xs text-ink-400">
              <PackageCheck className="size-4 shrink-0 text-primary-600" />{' '}
              Items are not reserved in your cart
            </span>
          </div>
        </div>
      </div>
      <section
        className="mt-14 border-t border-line pt-7 sm:mt-16"
        aria-labelledby="product-description-heading"
      >
        <h2
          id="product-description-heading"
          className="text-2xl font-bold tracking-tight text-ink-950"
        >
          Product description
        </h2>
        <div className="mt-3 max-w-[78ch]">
          <p
            ref={descriptionRef}
            className={`whitespace-pre-wrap text-sm leading-relaxed text-ink-600 [overflow-wrap:anywhere] ${
              descriptionExpanded
                ? 'max-h-none overflow-hidden'
                : `max-h-[5.25em] overflow-hidden${
                    descriptionOverflows
                      ? ' [mask-image:linear-gradient(to_bottom,#000_40%,transparent_100%)]'
                      : ''
                  }`
            }`}
            id="product-description"
          >
            {product.description}
          </p>
          {descriptionOverflows || descriptionExpanded ? (
            <button
              type="button"
              className="mt-2 block cursor-pointer border-0 bg-transparent py-1 font-bold text-primary-600 transition-colors hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
              aria-expanded={descriptionExpanded}
              aria-controls="product-description"
              onClick={() => setDescriptionExpanded((value) => !value)}
            >
              {descriptionExpanded ? 'View less' : 'View more'}
            </button>
          ) : null}
        </div>
      </section>
      {trackingReady ? (
        <Recommendations surface="detail" productId={product.id} />
      ) : null}
      <ProductReviews productId={product.id} />
    </div>
  );
}
