import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, PackageCheck } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { formatVnd } from '../../catalog/services/public-catalog-api.js';
import { getOrder, cancelOrder } from '../services/order-api.js';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { EmptyState } from '../../catalog/components/catalog-components.js';

const labels: Record<string, string> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  SHIPPING: 'Shipping',
  DELIVERY_FAILED: 'Delivery failed',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const statusPills: Record<string, string> = {
  PENDING: 'bg-warning-100 text-warning-700',
  CONFIRMED: 'bg-primary-50 text-primary-700',
  SHIPPING: 'bg-primary-50 text-primary-700',
  DELIVERY_FAILED: 'bg-danger-100 text-danger-700',
  DELIVERED: 'bg-success-100 text-success-700',
  CANCELLED: 'bg-surface-3 text-ink-600',
};

function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        statusPills[status] ?? 'bg-surface-3 text-ink-600'
      }`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {labels[status] ?? status}
    </span>
  );
}

function date(value: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

export function OrderDetailPage({ id }: { id: string }) {
  const { user } = useAuth();
  const location = useLocation();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['order', id],
    queryFn: () => getOrder(id),
    enabled: Boolean(id && user),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.paymentMethod === 'PAYOS' &&
      query.state.data?.paymentStatus === 'UNPAID' &&
      query.state.data?.status === 'PENDING'
        ? 1000
        : false,
  });
  const [error, setError] = useState('');
  const cancelKey = useRef<string | null>(null);
  const cancel = useMutation({
    mutationFn: () =>
      cancelOrder(
        id,
        cancelKey.current ?? (cancelKey.current = crypto.randomUUID()),
        query.data!.version,
      ),
    onSuccess: async (order) => {
      cancelKey.current = null;
      await client.setQueryData(['order', id], order);
      await client.invalidateQueries({ queryKey: ['orders', user?.id] });
    },
    onError: () =>
      setError(
        'Unable to cancel the order. Retry the same request or reload its status.',
      ),
  });
  if (query.isPending)
    return (
      <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <p role="status" className="text-sm text-ink-400">
          Loading orders…
        </p>
      </div>
    );
  if (query.isError || !query.data)
    return (
      <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <EmptyState
          role="alert"
          icon={AlertCircle}
          title="Order not found"
        >
          <Button asChild variant="secondary">
            <Link to="/account/orders">Back to orders</Link>
          </Button>
        </EmptyState>
      </div>
    );
  const order = query.data;
  const paymentReturn = new URLSearchParams(location.search).get('payment');
  if (
    order.paymentMethod === 'PAYOS' &&
    (paymentReturn === 'return' || paymentReturn === 'cancel')
  )
    return (
      <Navigate
        to={`/checkout/payment/${order.id}?payment=${paymentReturn}`}
        replace
      />
    );
  return (
    <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
            YOUR ORDER
          </span>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-ink-950">
            Order {order.id}
          </h1>
          <p className="mt-1.5 text-sm text-ink-400">
            Placed on {date(order.createdAt)}
          </p>
        </div>
        <StatusPill status={order.status} />
      </div>
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0 rounded-xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600"
            >
              <PackageCheck className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-ink-900">
                Delivery details
              </h2>
              <p className="mt-0.5 text-sm font-semibold text-ink-900">
                {order.address.recipientName} · {order.address.recipientPhone}
              </p>
            </div>
          </div>
          <p className="mt-2 text-sm text-ink-500">
            {order.address.addressLine}, {order.address.wardName},{' '}
            {order.address.provinceName}
          </p>
          <Separator className="my-5" />
          <h2 className="text-base font-semibold text-ink-900">Products</h2>
          <div className="mt-1 divide-y divide-line">
            {order.items.map((item) => (
              <div
                className="flex items-start justify-between gap-3 py-3"
                key={item.id}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink-900">
                    {item.productName}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-400">
                    {Object.values(item.options)
                      .map(({ label, value }) => `${label}: ${value}`)
                      .join(' · ') ||
                      item.sku ||
                      'No variant'}{' '}
                    · Qty {item.quantity}
                  </p>
                </div>
                <b className="shrink-0 text-sm font-bold tabular-nums text-ink-900">
                  {formatVnd(BigInt(item.unitPrice) * BigInt(item.quantity))}
                </b>
              </div>
            ))}
          </div>
          <div className="mt-2 space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink-500">Subtotal</span>
              <strong className="font-semibold tabular-nums text-ink-900">
                {formatVnd(order.subtotal)}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink-500">Shipping</span>
              <strong className="font-semibold tabular-nums text-ink-900">
                {formatVnd(order.shippingFee)}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-line pt-3 text-base">
              <span className="font-semibold text-ink-900">
                Total ·{' '}
                {order.paymentMethod === 'PAYOS' ? 'payOS' : 'Cash on delivery'}
              </span>
              <strong className="font-bold tabular-nums text-ink-950">
                {formatVnd(order.totalAmount)}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink-500">Payment status</span>
              <strong className="font-semibold text-ink-900">
                {order.paymentStatus === 'PAID' ? 'Paid' : 'Unpaid'}
              </strong>
            </div>
          </div>
          {order.firstShippedAt ||
          order.deliveredAt ||
          order.customerNote ||
          order.cancelReason ? (
            <div className="mt-4 space-y-1.5 text-sm text-ink-500">
              {order.firstShippedAt ? (
                <p>Dispatched: {date(order.firstShippedAt)}</p>
              ) : null}
              {order.deliveredAt ? (
                <p>Delivered: {date(order.deliveredAt)}</p>
              ) : null}
              {order.customerNote ? <p>Note: {order.customerNote}</p> : null}
              {order.cancelReason ? (
                <p>Cancellation reason: {order.cancelReason}</p>
              ) : null}
            </div>
          ) : null}
          {order.status === 'PENDING' && order.paymentStatus === 'UNPAID' ? (
            <div className="mt-5 flex flex-wrap gap-3">
              {order.paymentMethod === 'PAYOS' &&
              order.paymentStatus === 'UNPAID' &&
              order.status === 'PENDING' ? (
                <Button asChild>
                  <Link to={`/checkout/payment/${order.id}`}>
                    Continue payment
                  </Link>
                </Button>
              ) : null}
              <Button
                variant="secondary"
                disabled={cancel.isPending}
                onClick={() => {
                  setError('');
                  cancel.mutate();
                }}
              >
                {cancel.isPending ? 'Cancelling…' : 'Cancel order'}
              </Button>
            </div>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="mt-4 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
            >
              {error}
            </p>
          ) : null}
        </section>
        <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-base font-semibold text-ink-900">
            Order history
          </h2>
          <div className="mt-4">
            {order.history.map((entry, index) => (
              <div
                className="relative flex gap-3 pb-5 last:pb-0"
                key={`${entry.toStatus}-${entry.createdAt}-${index}`}
              >
                {index < order.history.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-7 left-3 h-[calc(100%-1.5rem)] w-px bg-line"
                  />
                ) : null}
                <span className="relative z-10 mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-success-100 text-success-700">
                  <PackageCheck className="size-3.5" />
                </span>
                <div className="min-w-0">
                  <strong className="block text-sm font-semibold text-ink-800">
                    {labels[entry.toStatus] ?? entry.toStatus}
                  </strong>
                  <small className="mt-0.5 block text-xs text-ink-400">
                    {date(entry.createdAt)} · {entry.actor}
                    {entry.reason ? ` · ${entry.reason}` : ''}
                  </small>
                </div>
              </div>
            ))}
          </div>
          <Link
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 transition-colors hover:underline"
            to="/account/orders"
          >
            <ArrowLeft size={15} /> Order list
          </Link>
        </section>
      </div>
    </div>
  );
}
