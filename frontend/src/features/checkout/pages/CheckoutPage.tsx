import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ShoppingBag } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { CheckoutAddressPicker } from '../../account/components/AddressBook.js';
import { useAddresses } from '../../account/hooks/useAddresses.js';
import { useCart, cartKey } from '../../cart/hooks/useCart.js';
import type { CartItem } from '../../cart/services/cart-api.js';
import { formatVnd } from '../../catalog/services/public-catalog-api.js';
import { ApiError } from '../../../services/api-client.js';
import {
  getOrderByKey,
  placeOrder,
  type Order,
} from '../../orders/services/order-api.js';
import { EmptyState } from '../../catalog/components/catalog-components.js';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

const SHIPPING_FEE = 1_000n;
function orderDestination(order: Order) {
  return order.paymentMethod === 'PAYOS' &&
    order.paymentStatus === 'UNPAID' &&
    order.status === 'PENDING'
    ? `/checkout/payment/${order.id}`
    : `/account/orders/${order.id}`;
}
const attemptStorageKey = (userId: string) => `nexora_checkout_key_${userId}`;
async function payloadFingerprint(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export function CheckoutPage() {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const cart = useCart();
  const addressesQuery = useAddresses(Boolean(user));
  const [selectedAddress, setSelectedAddress] = useState('');
  const [selectedItems, setSelectedItems] = useState<string[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'PAYOS'>('COD');
  const [activeAttemptKey, setActiveAttemptKey] = useState<string | null>(null);
  const [resolvedAttemptKey, setResolvedAttemptKey] = useState<string | null>(
    null,
  );
  const requestedIds = (location.state as { selectedItemIds?: string[] } | null)
    ?.selectedItemIds;
  const eligible = useMemo(
    () => (cart.data?.items ?? []).filter((item) => !item.unavailableReason),
    [cart.data],
  );
  const eligibleIds = eligible.map((item) => item.id);
  const effectiveSelection =
    selectedItems ??
    (requestedIds?.length
      ? requestedIds.filter((id) => eligibleIds.includes(id))
      : eligibleIds);
  let storedAttemptKey = activeAttemptKey;
  if (!storedAttemptKey && user) {
    try {
      const saved = sessionStorage.getItem(attemptStorageKey(user.id));
      storedAttemptKey = saved
        ? (JSON.parse(saved) as { key: string }).key
        : null;
    } catch {
      storedAttemptKey = null;
    }
  }
  const pendingRecovery = Boolean(
    storedAttemptKey && resolvedAttemptKey !== storedAttemptKey,
  );

  useEffect(() => {
    if (
      !user ||
      !cart.data ||
      !storedAttemptKey ||
      resolvedAttemptKey === storedAttemptKey
    )
      return;
    const key = storedAttemptKey;
    let cancelled = false;
    void getOrderByKey(key)
      .then((order) => {
        if (!cancelled) navigate(orderDestination(order), { replace: true });
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 404)
          setResolvedAttemptKey(key);
        else
          setError(
            'The previous order result is unknown. Reload the page to check again.',
          );
      });
    return () => {
      cancelled = true;
    };
  }, [cart.data, navigate, resolvedAttemptKey, storedAttemptKey, user]);

  const items = eligible.filter((item) => effectiveSelection.includes(item.id));
  const subtotal = items.reduce(
    (sum, item) => sum + BigInt(item.priceVnd) * BigInt(item.quantity),
    0n,
  );
  const addresses = addressesQuery.data ?? [];
  const activeAddress =
    addresses.find((item) => item.id === selectedAddress) ??
    addresses.find((item) => item.isDefault) ??
    addresses[0];

  async function submit() {
    if (
      !user ||
      !activeAddress ||
      items.length === 0 ||
      pending ||
      pendingRecovery
    )
      return;
    setPending(true);
    setError('');
    let key: string;
    try {
      const saved = sessionStorage.getItem(attemptStorageKey(user.id));
      const signature = await payloadFingerprint({
        items: items
          .map((item) => [item.id, item.quantity, item.priceVnd])
          .sort(),
        address: [activeAddress.id, activeAddress.updatedAt],
        customerNote,
        paymentMethod,
      });
      const existing = saved
        ? (JSON.parse(saved) as { key: string; signature: string })
        : null;
      if (existing && existing.signature !== signature) {
        try {
          const prior = await getOrderByKey(existing.key);
          navigate(orderDestination(prior), { replace: true });
          return;
        } catch (cause) {
          if (cause instanceof ApiError && cause.status === 404) {
            setError(
              'The previous order details do not match. Re-enter the note and keep the same products and address to retry.',
            );
            return;
          }
          throw cause;
        }
      }
      key =
        existing?.signature === signature ? existing.key : crypto.randomUUID();
      sessionStorage.setItem(
        attemptStorageKey(user.id),
        JSON.stringify({ key, signature }),
      );
    } catch {
      setError(
        'Unable to safely save the recovery key. Enable session storage and try again.',
      );
      return;
    }
    setActiveAttemptKey(key);
    try {
      const order = await placeOrder({
        idempotencyKey: key,
        items: items.map((item) => ({
          cartItemId: item.id,
          quantity: item.quantity,
          unitPrice: item.priceVnd,
        })),
        addressId: activeAddress.id,
        addressUpdatedAt: activeAddress.updatedAt,
        customerNote,
        paymentMethod,
      });
      try {
        sessionStorage.removeItem(attemptStorageKey(user.id));
      } catch {
        /* Ignore storage cleanup failure. */
      }
      setActiveAttemptKey(null);
      await client.invalidateQueries({ queryKey: cartKey(user.id) });
      navigate(orderDestination(order), { replace: true });
    } catch (cause) {
      if (
        cause instanceof ApiError &&
        [
          'PRICE_CHANGED',
          'CART_CHANGED',
          'INSUFFICIENT_STOCK',
          'PRODUCT_NOT_SELLABLE',
          'SKU_NOT_SELLABLE',
          'ADDRESS_CHANGED',
        ].includes(cause.code ?? '')
      ) {
        await Promise.all([
          client.invalidateQueries({ queryKey: cartKey(user.id) }),
          addressesQuery.refetch(),
        ]);
        setError(
          cause.code === 'PRICE_CHANGED'
            ? 'Product prices have changed. Review them before placing your order.'
            : cause.code === 'INSUFFICIENT_STOCK'
              ? 'An item no longer has enough stock. Your cart has been refreshed.'
              : 'Your cart or address has changed. Review and confirm again.',
        );
      } else {
        setError(
          'The order result is unknown. Retry to check the same request.',
        );
      }
    } finally {
      setPending(false);
    }
  }

  if (status === 'loading')
    return (
      <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
        <p role="status" className="text-sm text-ink-400">
          Checking your account…
        </p>
      </div>
    );
  if (!user)
    return (
      <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
        <EmptyState
          icon={ShoppingBag}
          title="Sign in to check out"
          description="Sign in to place an order."
        >
          <Button asChild>
            <Link to="/login">Sign in</Link>
          </Button>
        </EmptyState>
      </div>
    );

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5">
        <CheckoutAddressPicker
          value={activeAddress?.id}
          onChange={setSelectedAddress}
        />
        <section className="rounded-xl border border-line bg-surface p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-50 text-xs font-bold text-primary-700">
              2
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink-900">
                Order items
              </h2>
              <p className="mt-0.5 text-xs text-ink-400">
                Prices and quantities are checked when you place the order.
              </p>
            </div>
          </div>
          {cart.isPending ? (
            <p role="status" className="mt-3 text-sm text-ink-400">
              Loading cart…
            </p>
          ) : null}
          {cart.isError ? (
            <p
              role="alert"
              className="mt-3 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
            >
              Unable to load the cart.{' '}
              <button
                className="font-semibold underline underline-offset-2 hover:no-underline"
                onClick={() => void cart.refetch()}
              >
                Try again
              </button>
            </p>
          ) : null}
          {cart.data && eligible.length === 0 ? (
            <p className="mt-3 rounded-md border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-ink-600">
              There are no available items in your cart.{' '}
              <Link
                className="font-semibold text-primary-600 underline-offset-2 hover:underline"
                to="/cart"
              >
                Back to cart
              </Link>
            </p>
          ) : null}
          {eligible.map((item: CartItem) => (
            <label
              className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-0"
              key={item.id}
            >
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-primary"
                checked={effectiveSelection.includes(item.id)}
                onChange={() =>
                  setSelectedItems((current) => {
                    const selected = current ?? effectiveSelection;
                    return selected.includes(item.id)
                      ? selected.filter((id) => id !== item.id)
                      : [...selected, item.id];
                  })
                }
              />
              <span className="min-w-0 flex-1">
                <strong className="block text-sm font-semibold text-ink-800">
                  {item.product.name}
                </strong>
                <small className="block text-xs text-ink-400">
                  {item.variant &&
                  Object.values(item.variant.options).length > 0
                    ? `${Object.values(item.variant.options).join(' · ')} · `
                    : ''}
                  Qty {item.quantity}
                </small>
              </span>
              <b className="shrink-0 text-sm font-bold tabular-nums text-ink-900">
                {formatVnd(BigInt(item.priceVnd) * BigInt(item.quantity))}
              </b>
            </label>
          ))}
          {cart.data?.items.some((item) => item.unavailableReason) ? (
            <p
              role="alert"
              className="mt-3 rounded-md bg-warning-100 px-3.5 py-2.5 text-sm text-warning-700"
            >
              Some unavailable items were excluded from checkout. Please
              review your cart.
            </p>
          ) : null}
        </section>
        <section className="rounded-xl border border-line bg-surface p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-50 text-xs font-bold text-primary-700">
              3
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink-900">
                Payment method
              </h2>
              <p className="mt-0.5 text-xs text-ink-400">
                Choose how you would like to pay.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-line-strong bg-white p-4 text-sm font-medium text-ink-700 transition-colors has-checked:border-primary-600 has-checked:bg-primary-50/60 has-checked:text-primary-700">
              <input
                type="radio"
                name="paymentMethod"
                className="size-4 accent-primary"
                checked={paymentMethod === 'COD'}
                onChange={() => setPaymentMethod('COD')}
              />
              Cash on delivery
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-line-strong bg-white p-4 text-sm font-medium text-ink-700 transition-colors has-checked:border-primary-600 has-checked:bg-primary-50/60 has-checked:text-primary-700">
              <input
                type="radio"
                name="paymentMethod"
                className="size-4 accent-primary"
                checked={paymentMethod === 'PAYOS'}
                onChange={() => setPaymentMethod('PAYOS')}
              />
              payOS
            </label>
          </div>
          <label className="mt-4 block">
            <span className="text-sm font-medium text-ink-700">
              Delivery note (optional)
            </span>
            <Textarea
              className="mt-2"
              value={customerNote}
              maxLength={1000}
              onChange={(event) => setCustomerNote(event.target.value)}
              rows={3}
            />
          </label>
          <div className="mt-4 flex justify-between py-1.5 text-sm">
            <span className="text-ink-500">Subtotal</span>
            <strong className="tabular-nums text-ink-800">
              {formatVnd(subtotal)}
            </strong>
          </div>
          <div className="flex justify-between py-1.5 text-sm">
            <span className="text-ink-500">Shipping</span>
            <strong className="tabular-nums text-ink-800">
              {formatVnd(SHIPPING_FEE)}
            </strong>
          </div>
          <div className="mt-3 flex justify-between border-t border-line pt-3 text-base font-bold text-ink-950">
            <span>Total</span>
            <strong className="tabular-nums">
              {formatVnd(subtotal + SHIPPING_FEE)}
            </strong>
          </div>
        </section>
        {error ? (
          <p
            role="alert"
            className="rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
          >
            {error}
          </p>
        ) : null}
        {addressesQuery.isError ? (
          <p
            role="alert"
            className="rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
          >
            Unable to load addresses.{' '}
            <button
              className="font-semibold underline underline-offset-2 hover:no-underline"
              onClick={() => void addressesQuery.refetch()}
            >
              Try again
            </button>
          </p>
        ) : null}
        {addresses.length === 0 ? (
          <p className="rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700">
            Add an address in your{' '}
            <Link
              className="font-semibold underline underline-offset-2 hover:no-underline"
              to="/account?section=addresses"
            >
              address book
            </Link>{' '}
            before placing your order.
          </p>
        ) : null}
        {pendingRecovery ? (
          <p role="status" className="text-sm text-ink-400">
            Checking the previous order…
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button variant="secondary" asChild>
            <Link to="/cart">
              <ArrowLeft size={16} /> Back to cart
            </Link>
          </Button>
          <Button
            size="lg"
            disabled={
              !activeAddress ||
              items.length === 0 ||
              pending ||
              pendingRecovery
            }
            onClick={() => void submit()}
          >
            {pendingRecovery
              ? 'Checking previous order…'
              : pending
                ? 'Placing order…'
                : 'Place order'}
          </Button>
        </div>
      </div>
    </div>
  );
}
