import { Recommendations } from '../../catalog/components/Recommendations';
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/hooks/useAuth.js';
import {
  useCart,
  useRemoveCartItem,
  useUpdateCartItem,
} from '../hooks/useCart.js';
import { cartKey } from '../hooks/useCart.js';
import type { CartItem } from '../services/cart-api.js';
import { formatVnd } from '../../catalog/services/public-catalog-api.js';
import {
  EmptyState,
  PageBreadcrumbs,
} from '../../catalog/components/catalog-components.js';
import { Button } from '@/components/ui/button';

function optionSummary(
  options: Record<string, string>,
  labels: Record<string, string>,
) {
  return Object.entries(options)
    .map(([code, value]) => `${labels[code] ?? code}: ${value}`)
    .join(' · ');
}

function unavailableMessage(item: CartItem) {
  if (item.unavailableReason === 'SKU_SELECTION_REQUIRED')
    return 'This product now has variants. Return to its details to choose one.';
  if (item.unavailableReason === 'UNAVAILABLE')
    return 'This product or variant is no longer available.';
  if (item.unavailableReason === 'OUT_OF_STOCK')
    return 'This product is out of stock.';
  if (item.unavailableReason === 'INSUFFICIENT_STOCK')
    return `Only ${item.available} items remain. Reduce the quantity.`;
  return '';
}

export function CartPage() {
  const navigate = useNavigate();
  const { user, status } = useAuth();
  const cartQuery = useCart();
  const updateMutation = useUpdateCartItem();
  const removeMutation = useRemoveCartItem();
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const cart = cartQuery.data;
  const items = useMemo(() => cart?.items ?? [], [cart]);
  const eligible = useMemo(
    () => items.filter((item) => !item.unavailableReason),
    [items],
  );
  const eligibleIds = eligible.map((item) => item.id);
  const activeSelection =
    selectedIds === null
      ? eligibleIds
      : selectedIds.filter((id) => eligibleIds.includes(id));
  const selectedSet = new Set(activeSelection);
  const subtotal = items.reduce(
    (sum, item) =>
      selectedSet.has(item.id)
        ? sum + BigInt(item.priceVnd) * BigInt(item.quantity)
        : sum,
    0n,
  );
  const pending = updateMutation.isPending || removeMutation.isPending;

  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') void cartQuery.refetch();
    }
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () =>
      document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [cartQuery]);

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const selected = current ?? eligibleIds;
      return selected.includes(id)
        ? selected.filter((value) => value !== id)
        : [...selected, id];
    });
  }

  async function changeQuantity(item: CartItem, next: number) {
    if (
      !Number.isSafeInteger(next) ||
      next < 1 ||
      next === item.quantity ||
      pending
    )
      return;
    try {
      await updateMutation.mutateAsync({ id: item.id, quantity: next });
    } catch {
      await queryClient.invalidateQueries({ queryKey: cartKey(user?.id) });
    }
  }

  async function removeItem(item: CartItem) {
    if (pending) return;
    try {
      await removeMutation.mutateAsync({ id: item.id });
      setSelectedIds((current) =>
        (current ?? []).filter((id) => id !== item.id),
      );
    } catch {
      await queryClient.invalidateQueries({ queryKey: cartKey(user?.id) });
    }
  }

  const error = updateMutation.error ?? removeMutation.error;
  const errorCode = (error as { code?: string } | null)?.code;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <PageBreadcrumbs
        items={[{ label: 'Home', to: '/' }, { label: 'Cart' }]}
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
            YOUR CART
          </span>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-ink-950 sm:text-4xl">
            Your selected items
          </h1>
          <p className="mt-1.5 text-sm text-ink-400">
            <span className="tabular-nums">
              {items.reduce((sum, item) => sum + item.quantity, 0)}
            </span>{' '}
            items in your cart
          </p>
        </div>
      </div>
      {status === 'loading' || cartQuery.isPending ? (
        <p role="status" className="mt-6 text-sm text-ink-400">
          Loading cart...
        </p>
      ) : null}
      {status === 'unauthenticated' ? (
        <EmptyState
          className="mt-6"
          icon={ShoppingBag}
          title="Sign in to view your cart"
          description="Your cart is saved to your account."
        >
          <Button asChild>
            <Link to="/login" state={{ from: { pathname: '/cart' } }}>
              Sign in
            </Link>
          </Button>
        </EmptyState>
      ) : null}
      {cartQuery.isError && status === 'authenticated' && user ? (
        <EmptyState
          className="mt-6"
          role="alert"
          title="Unable to load your cart"
          description="Check your connection and try again."
        >
          <Button onClick={() => void cartQuery.refetch()}>Try again</Button>
        </EmptyState>
      ) : null}
      {cart && items.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Start with something you love."
        >
          <Button asChild>
            <Link to="/products">
              Explore products <ArrowRight size={16} />
            </Link>
          </Button>
        </EmptyState>
      ) : null}
      {cart && items.length > 0 ? (
        <>
          {error ? (
            <div
              role="alert"
              className="mt-6 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
            >
              {errorCode === 'INSUFFICIENT_STOCK'
                ? 'Quantity exceeds available stock. Your cart has been refreshed.'
                : 'Unable to update the cart. Your cart has been refreshed.'}
            </div>
          ) : null}
          <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="flex min-w-0 flex-col gap-3">
              <label className="flex items-center gap-2.5 text-sm font-medium text-ink-700">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={
                    eligible.length > 0 &&
                    eligible.every((item) => selectedSet.has(item.id))
                  }
                  onChange={(event) =>
                    setSelectedIds(event.target.checked ? eligibleIds : [])
                  }
                />
                Select all available items
              </label>
              {items.map((item) => {
                const message = unavailableMessage(item);
                const price = BigInt(item.priceVnd) * BigInt(item.quantity);
                return (
                  <article
                    key={item.id}
                    className={`flex items-start gap-4 rounded-xl border border-line bg-surface p-4 ${
                      message ? 'opacity-70' : ''
                    }`}
                  >
                    <label className="shrink-0 pt-1.5">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        disabled={Boolean(message)}
                        checked={selectedSet.has(item.id)}
                        onChange={() => toggleSelected(item.id)}
                        aria-label={`Select ${item.product.name}`}
                      />
                    </label>
                    <Link
                      to={`/products/${item.product.id}`}
                      className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2"
                    >
                      {item.product.image ? (
                        <img
                          src={item.product.image.url}
                          alt={item.product.image.altText || item.product.name}
                          className="h-full w-full object-contain mix-blend-multiply"
                        />
                      ) : (
                        <span className="px-2 text-center text-[10px] font-bold tracking-[0.14em] text-ink-300">
                          NEXORA
                        </span>
                      )}
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                      <Link
                        to={`/products/${item.product.id}`}
                        className="text-sm font-semibold text-ink-800 transition-colors hover:text-primary-600"
                      >
                        {item.product.name}
                      </Link>
                      {item.variant ? (
                        <span className="text-xs text-ink-400">
                          {optionSummary(
                            item.variant.options,
                            item.variant.optionLabels,
                          ) || item.variant.sku}
                        </span>
                      ) : null}
                      {message ? (
                        <strong className="text-xs font-medium text-danger-600">
                          {message}
                        </strong>
                      ) : null}
                      <button
                        className="mt-1 inline-flex items-center gap-1 text-xs text-ink-400 transition-colors hover:text-danger-600 disabled:pointer-events-none disabled:opacity-55"
                        disabled={pending}
                        onClick={() => void removeItem(item)}
                      >
                        <X size={14} /> Remove
                      </button>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2.5">
                      <span className="text-xs text-ink-400">
                        {formatVnd(item.priceVnd)} / item
                      </span>
                      <div className="flex h-9 items-center rounded-md border border-line-strong bg-white">
                        <button
                          className="grid size-9 place-items-center text-ink-600 transition-colors hover:text-ink-900 disabled:pointer-events-none disabled:opacity-35"
                          disabled={pending || item.quantity <= 1}
                          onClick={() =>
                            void changeQuantity(item, item.quantity - 1)
                          }
                          aria-label="Decrease"
                        >
                          <Minus size={14} />
                        </button>
                        <input
                          key={`${item.id}-${item.quantity}`}
                          aria-label={`Quantity ${item.product.name}`}
                          inputMode="numeric"
                          defaultValue={item.quantity}
                          disabled={pending}
                          className="w-9 border-0 bg-transparent text-center text-sm tabular-nums text-ink-800 outline-none disabled:text-ink-400"
                          onBlur={(event) => {
                            const parsed = Number(event.currentTarget.value);
                            if (!Number.isSafeInteger(parsed) || parsed < 1)
                              event.currentTarget.value = String(item.quantity);
                            else void changeQuantity(item, parsed);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter')
                              event.currentTarget.blur();
                          }}
                        />
                        <button
                          className="grid size-9 place-items-center text-ink-600 transition-colors hover:text-ink-900 disabled:pointer-events-none disabled:opacity-35"
                          disabled={pending || item.quantity >= item.available}
                          onClick={() =>
                            void changeQuantity(item, item.quantity + 1)
                          }
                          aria-label="Increase"
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      <strong className="text-sm font-bold tabular-nums text-ink-900">
                        {formatVnd(price)}
                      </strong>
                    </div>
                  </article>
                );
              })}
            </div>
            <aside className="rounded-xl border border-line bg-surface p-5 lg:sticky lg:top-24">
              <h2 className="text-base font-semibold text-ink-900">
                Order subtotal
              </h2>
              <div className="mt-2 flex justify-between py-1.5 text-sm">
                <span className="text-ink-500">
                  <span className="tabular-nums">
                    {activeSelection.length}
                  </span>{' '}
                  items selected
                </span>
                <span className="font-medium tabular-nums text-ink-800">
                  {formatVnd(subtotal)}
                </span>
              </div>
              <div className="mt-3 flex justify-between border-t border-line pt-3 text-base font-bold text-ink-950">
                <strong>Subtotal</strong>
                <strong className="tabular-nums">
                  {formatVnd(subtotal)}
                </strong>
              </div>
              <p className="mt-2 text-xs text-ink-400">
                Shipping is calculated at checkout.
              </p>
              <Button
                size="lg"
                className="mt-4 w-full"
                disabled={!activeSelection.length}
                onClick={() =>
                  navigate('/checkout', {
                    state: { selectedItemIds: activeSelection },
                  })
                }
              >
                Checkout
              </Button>
              <Link
                className="mt-3 flex items-center justify-center gap-1.5 text-sm text-primary-600 transition-colors hover:underline"
                to="/products"
              >
                <ArrowLeft size={15} /> Continue shopping
              </Link>
            </aside>
          </div>
        </>
      ) : null}
      {cart && status === 'authenticated' ? (
        <Recommendations
          surface="cart"
          revision={JSON.stringify(
            items.map((item) => [item.product.id, item.quantity]),
          )}
        />
      ) : null}
    </div>
  );
}
