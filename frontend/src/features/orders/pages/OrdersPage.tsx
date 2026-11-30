import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatVnd } from '../../catalog/services/public-catalog-api.js';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { getOrders } from '../services/order-api.js';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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

export function OrdersPage() {
  const { user } = useAuth();
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['orders', user?.id, filter, page],
    queryFn: () => getOrders(filter === 'ALL' ? undefined : filter, page),
    enabled: Boolean(user),
    retry: false,
  });
  return (
    <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div>
        <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
          YOUR ACCOUNT
        </span>
        <h2 className="mt-1.5 text-xl font-bold tracking-tight text-ink-950">
          My orders
        </h2>
        <p className="mt-1 text-sm text-ink-400">
          Track the orders you have placed.
        </p>
      </div>
      <Tabs
        value={filter}
        onValueChange={(value) => {
          setFilter(value);
          setPage(1);
        }}
      >
        <TabsList
          variant="line"
          className="mt-5 w-full justify-start gap-1 overflow-x-auto pb-1.5"
        >
          {[
            ['ALL', 'All'],
            ['PENDING', 'Pending'],
            ['CONFIRMED', 'Confirmed'],
            ['SHIPPING', 'Shipping'],
            ['DELIVERY_FAILED', 'Delivery failed'],
            ['DELIVERED', 'Delivered'],
            ['CANCELLED', 'Cancelled'],
          ].map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="flex-none px-2.5">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {query.isPending ? (
        <p role="status" className="mt-5 text-sm text-ink-400">
          Loading orders…
        </p>
      ) : null}
      {query.isError ? (
        <EmptyState
          className="mt-5"
          role="alert"
          icon={AlertCircle}
          title="Unable to load orders"
        >
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </EmptyState>
      ) : null}
      {query.data?.items.length === 0 ? (
        <EmptyState className="mt-5" icon={ShoppingBag} title="No orders yet">
          <Button asChild>
            <Link to="/products">Continue shopping</Link>
          </Button>
        </EmptyState>
      ) : null}
      <div className="mt-5 flex flex-col gap-3">
        {query.data?.items.map((order) => (
          <article
            className="rounded-xl border border-line bg-surface p-4 transition-colors hover:border-primary-200"
            key={order.id}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-[10px] font-bold tracking-[0.12em] text-ink-300 uppercase">
                  ORDER NUMBER
                </span>
                <strong className="mt-0.5 block text-sm font-semibold tabular-nums text-ink-900">
                  {order.id}
                </strong>
              </div>
              <StatusPill status={order.status} />
            </div>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink-800">
                  {order.items.map((item) => item.productName).join(', ')}
                </p>
                <p className="mt-0.5 text-xs text-ink-400">
                  {date(order.createdAt)} ·{' '}
                  {order.items.reduce(
                    (count, item) => count + item.quantity,
                    0,
                  )}{' '}
                  items
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-4">
                <div className="text-right">
                  <span className="block text-xs text-ink-400">Total</span>
                  <strong className="block text-sm font-bold tabular-nums text-ink-900">
                    {formatVnd(order.totalAmount)}
                  </strong>
                </div>
                <Button asChild variant="secondary" size="sm">
                  <Link to={`/account/orders/${order.id}`}>
                    Details <ArrowRight size={14} />
                  </Link>
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>
      {query.data && query.data.total > 20 ? (
        <nav
          className="mt-5 flex items-center justify-center gap-3 text-sm text-ink-400"
          aria-label="Order pagination"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span className="tabular-nums">
            Page {page} / {Math.ceil(query.data.total / 20)}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page * 20 >= query.data.total}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
