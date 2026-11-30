import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ArrowRight, CircleAlert, Plus, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/hooks/useAuth';
import { formatVnd } from '../../catalog/services/public-catalog-api';
import { getAdminOrders } from '../../orders/services/order-api';
import { ApiClient } from '../../../services/api-client';
import { Button } from '@/components/ui/button';

type Dashboard = {
  from: string;
  to: string;
  created: number;
  pending: number;
  cancelled: number;
  deliveryFailed: number;
  merchandisePaid: string;
  shippingPaid: string;
  lowStockThreshold: number;
  lowStock: Array<{ sku: string; productName: string; available: number }>;
};

const labels: Record<string, string> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  SHIPPING: 'Shipping',
  DELIVERY_FAILED: 'Delivery failed',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const statusPill: Record<string, string> = {
  PENDING: 'bg-warning-100 text-warning-700',
  CONFIRMED: 'bg-primary-50 text-primary-700',
  SHIPPING: 'bg-primary-50 text-primary-700',
  DELIVERY_FAILED: 'bg-danger-100 text-danger-700',
  DELIVERED: 'bg-success-100 text-success-700',
  CANCELLED: 'bg-surface-3 text-ink-600',
};

const inputClass =
  'h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-ink-800 outline-none transition-colors placeholder:text-ink-300 focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400';

export function AdminDashboardPage() {
  const { user } = useAuth();
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [range, setRange] = useState({ from: today, to: today });
  const dashboard = useQuery({
    queryKey: ['admin-dashboard', range],
    queryFn: async () =>
      (await ApiClient.get<Dashboard>('/admin/dashboard', { params: range }))
        .data,
    retry: false,
  });
  const orders = useQuery({
    queryKey: ['admin-orders', 'ALL', 1],
    queryFn: () => getAdminOrders(),
    retry: false,
  });
  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
          Welcome, {user?.fullName ?? 'Admin'}
        </h1>
        <p className="mt-1 text-sm text-ink-400">
          Manage your store and recent orders.
        </p>
      </header>
      <form
        className="mt-5 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setRange({ from, to });
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-700">
          From
          <input
            type="date"
            required
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-700">
          To
          <input
            type="date"
            required
            min={from}
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className={inputClass}
          />
        </label>
        <Button variant="secondary" type="submit">
          Apply
        </Button>
      </form>
      {dashboard.isPending ? (
        <p role="status" className="mt-4 text-sm text-ink-400">
          Loading dashboard…
        </p>
      ) : null}
      {dashboard.isError ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
        >
          <CircleAlert className="size-4 shrink-0" />
          <p>Unable to load dashboard.</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void dashboard.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {dashboard.data ? (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {[
              ['New orders', dashboard.data.created],
              ['Pending now', dashboard.data.pending],
              ['Cancelled', dashboard.data.cancelled],
              ['Delivery failures', dashboard.data.deliveryFailed],
              [
                'Merchandise collected',
                formatVnd(dashboard.data.merchandisePaid),
              ],
              ['Shipping collected', formatVnd(dashboard.data.shippingPaid)],
            ].map(([label, value]) => (
              <article
                className="rounded-xl border border-line bg-surface p-4"
                key={label}
              >
                <span className="text-xs font-medium text-ink-400">
                  {label}
                </span>
                <strong className="mt-1.5 block text-xl font-bold tabular-nums text-ink-950">
                  {value}
                </strong>
              </article>
            ))}
          </div>
          <section className="mt-4 rounded-xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-ink-900">
                Low stock SKUs
              </h2>
              <Link
                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:underline"
                to="/admin/inventory"
              >
                View inventory <ArrowRight className="size-3.5" />
              </Link>
            </div>
            <p className="mt-1 text-sm text-ink-400">
              Available stock at or below {dashboard.data.lowStockThreshold}.
            </p>
            {dashboard.data.lowStock.length ? (
              <ul className="mt-3 flex flex-col divide-y divide-line">
                {dashboard.data.lowStock.map((item) => (
                  <li
                    key={item.sku}
                    className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-2.5 text-sm text-ink-600"
                  >
                    <span className="font-medium text-ink-800">
                      {item.productName}
                    </span>
                    <span className="font-mono text-xs text-ink-400">
                      {item.sku}
                    </span>
                    <span className="tabular-nums">
                      {item.available} available
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-ink-400">No low stock SKUs.</p>
            )}
          </section>
        </>
      ) : null}
      <section className="mt-4 rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-ink-900">
            Latest orders
          </h2>
          <Link
            to="/admin/orders"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:underline"
          >
            View all <ArrowRight className="size-3.5" />
          </Link>
        </div>
        {orders.isPending ? (
          <p role="status" className="mt-3 text-sm text-ink-400">
            Loading orders…
          </p>
        ) : null}
        {orders.isError ? (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
          >
            <CircleAlert className="size-4 shrink-0" />
            <p>Unable to load orders.</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void orders.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : null}
        {orders.data?.items.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-400">
            No orders yet.
          </p>
        ) : null}
        {orders.data?.items.length ? (
          <div className="mt-3 overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead className="bg-surface-2 text-left">
                <tr>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Order ID
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Customer
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Order date
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Total
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Status
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.data.items.slice(0, 5).map((order) => (
                  <tr key={order.id} className="hover:bg-surface-2/60">
                    <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600 tabular-nums">
                      {order.id}
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle font-medium text-ink-800">
                      {order.customer.fullName}
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600">
                      {new Intl.DateTimeFormat('en-GB', {
                        dateStyle: 'medium',
                        timeZone: 'Asia/Ho_Chi_Minh',
                      }).format(new Date(order.createdAt))}
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600 tabular-nums">
                      {formatVnd(order.totalAmount)}
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          statusPill[order.status] ??
                          'bg-surface-3 text-ink-600'
                        }`}
                      >
                        {labels[order.status] ?? order.status}
                      </span>
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle">
                      <Link
                        to={`/admin/orders/${order.id}`}
                        className="text-sm font-medium text-primary-600 hover:underline"
                      >
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      <section className="mt-6">
        <h2 className="text-base font-semibold text-ink-900">Common actions</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Link
            to="/admin/products"
            className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 transition-all hover:border-primary-200 hover:shadow-sm"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600">
              <Plus className="size-5" />
            </span>
            <span className="text-sm font-semibold text-ink-900">
              Manage products
            </span>
            <ArrowRight className="ml-auto size-4 shrink-0 text-ink-300" />
          </Link>
          <Link
            to="/admin/orders"
            className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 transition-all hover:border-primary-200 hover:shadow-sm"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600">
              <ShoppingBag className="size-5" />
            </span>
            <span className="text-sm font-semibold text-ink-900">
              Manage orders
            </span>
            <ArrowRight className="ml-auto size-4 shrink-0 text-ink-300" />
          </Link>
        </div>
      </section>
    </div>
  );
}
