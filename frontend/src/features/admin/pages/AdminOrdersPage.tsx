import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, PackageCheck } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { formatVnd } from '../../catalog/services/public-catalog-api.js';
import {
  cancelAdminOrder,
  confirmAdminOrder,
  getAdminOrder,
  getAdminOrders,
  getAdminPayosTransactions,
  getAdminPayosExceptions,
  transitionAdminOrder,
} from '../../orders/services/order-api.js';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

type OrderAction =
  | 'confirm'
  | 'cancel'
  | 'ship'
  | 'deliver'
  | 'delivery-fail'
  | 'retry-delivery'
  | 'receive-return';

const labels: Record<string, string> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  SHIPPING: 'Shipping',
  DELIVERY_FAILED: 'Delivery failed',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};
const filters = [
  ['ALL', 'All'],
  ['PENDING', 'Pending'],
  ['CONFIRMED', 'Confirmed'],
  ['SHIPPING', 'Shipping'],
  ['DELIVERY_FAILED', 'Delivery failed'],
  ['DELIVERED', 'Delivered'],
  ['CANCELLED', 'Cancelled'],
];
const statusPill: Record<string, string> = {
  PENDING: 'bg-warning-100 text-warning-700',
  CONFIRMED: 'bg-primary-50 text-primary-700',
  SHIPPING: 'bg-primary-50 text-primary-700',
  DELIVERY_FAILED: 'bg-danger-100 text-danger-700',
  DELIVERED: 'bg-success-100 text-success-700',
  CANCELLED: 'bg-surface-3 text-ink-600',
};
const actionText: Record<
  OrderAction,
  { title: string; description: string; submit: string }
> = {
  confirm: {
    title: 'Confirm order',
    description:
      'The order will be confirmed and await handoff to the delivery provider.',
    submit: 'Confirm order',
  },
  cancel: {
    title: 'Cancel order',
    description: 'The order will be cancelled and reserved stock released.',
    submit: 'Confirm cancellation',
  },
  ship: {
    title: 'Dispatch order',
    description: 'Stock will be deducted when the order moves to shipping.',
    submit: 'Dispatch',
  },
  deliver: {
    title: 'Confirm successful delivery',
    description:
      'Confirm that the customer received the order and the full COD amount was collected. The order will be marked as paid.',
    submit: 'Delivered and COD collected',
  },
  'delivery-fail': {
    title: 'Record failed delivery',
    description:
      'The delivery will be recorded as failed; stock will not yet be returned.',
    submit: 'Record failure',
  },
  'retry-delivery': {
    title: 'Confirm redelivery',
    description:
      'The order returns to shipping. Stock will not be deducted again and no extra delivery fee is charged.',
    submit: 'Confirm redelivery',
  },
  'receive-return': {
    title: 'Receive returned items',
    description:
      'Confirm only after all items have been returned intact. The order will be cancelled and stock restored once.',
    submit: 'All items received',
  },
};
const errorNotice =
  'rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700';

function date(value: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

export function AdminOrdersPage() {
  const { id } = useParams();
  const client = useQueryClient();
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [reason, setReason] = useState('');
  const [deliveryReason, setDeliveryReason] = useState('');
  const [pendingAction, setPendingAction] = useState<OrderAction | null>(null);
  const [error, setError] = useState('');
  const attemptRef = useRef<{ action: string; key: string } | null>(null);
  const list = useQuery({
    queryKey: ['admin-orders', filter, page],
    queryFn: () => getAdminOrders(filter === 'ALL' ? undefined : filter, page),
    enabled: !id,
    retry: false,
  });
  const detail = useQuery({
    queryKey: ['admin-order', id],
    queryFn: () => getAdminOrder(id!),
    enabled: Boolean(id),
    retry: false,
  });
  const transactions = useQuery({
    queryKey: ['admin-payos-transactions', id],
    queryFn: () => getAdminPayosTransactions(id!),
    enabled: Boolean(id && detail.data?.paymentMethod === 'PAYOS'),
    retry: false,
  });
  const paymentExceptions = useQuery({
    queryKey: ['admin-payos-exceptions'],
    queryFn: getAdminPayosExceptions,
    enabled: !id,
    retry: false,
  });
  const beginAttempt = (action: string) => {
    const value =
      attemptRef.current?.action === action
        ? attemptRef.current
        : { action, key: crypto.randomUUID() };
    attemptRef.current = value;
    return value.key;
  };
  const finishAttempt = () => {
    attemptRef.current = null;
  };
  const confirm = useMutation({
    mutationFn: () =>
      confirmAdminOrder(
        id!,
        attemptRef.current?.key ?? beginAttempt('confirm'),
        detail.data!.version,
      ),
    onSuccess: async (order) => {
      finishAttempt();
      setPendingAction(null);
      setError('');
      await client.setQueryData(['admin-order', id], order);
      await client.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: () => {
      setPendingAction(null);
      setError('Unable to confirm the order. Reload to check its status.');
    },
  });
  const cancel = useMutation({
    mutationFn: () =>
      cancelAdminOrder(
        id!,
        attemptRef.current?.key ?? beginAttempt('cancel'),
        detail.data!.version,
        reason,
      ),
    onSuccess: async (order) => {
      finishAttempt();
      setPendingAction(null);
      setError('');
      await client.setQueryData(['admin-order', id], order);
      await client.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: () => {
      setPendingAction(null);
      setError('Unable to cancel the order. Reload to check its status.');
    },
  });
  const lifecycle = useMutation({
    mutationFn: ({
      action,
      reason: actionReason,
    }: {
      action:
        | 'ship'
        | 'deliver'
        | 'delivery-fail'
        | 'retry-delivery'
        | 'receive-return';
      reason?: string;
    }) =>
      transitionAdminOrder(id!, action, {
        idempotencyKey: beginAttempt(action),
        expectedVersion: detail.data!.version,
        ...(actionReason ? { reason: actionReason } : {}),
        ...(action === 'deliver' && detail.data!.paymentMethod === 'COD'
          ? { codCollected: true as const }
          : {}),
        ...(action === 'receive-return'
          ? { allItemsReceived: true as const }
          : {}),
      }),
    onSuccess: async (order) => {
      finishAttempt();
      setPendingAction(null);
      setError('');
      setDeliveryReason('');
      await client.setQueryData(['admin-order', id], order);
      await client.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: async () => {
      setError(
        'The action failed. The order status may have changed; reloading.',
      );
      finishAttempt();
      setPendingAction(null);
      await detail.refetch();
    },
  });

  const submitPendingAction = () => {
    if (!pendingAction) return;
    setError('');
    if (pendingAction === 'confirm') {
      beginAttempt('confirm');
      confirm.mutate();
    } else if (pendingAction === 'cancel') {
      if (!reason.trim()) {
        setError('Enter a cancellation reason.');
        return;
      }
      beginAttempt('cancel');
      cancel.mutate();
    } else if (pendingAction === 'delivery-fail') {
      if (!deliveryReason.trim()) {
        setError('Enter a delivery failure reason.');
        return;
      }
      lifecycle.mutate({
        action: pendingAction,
        reason: deliveryReason.trim(),
      });
    } else {
      lifecycle.mutate({ action: pendingAction });
    }
  };

  const actionBusy =
    confirm.isPending || cancel.isPending || lifecycle.isPending;

  if (!id)
    return (
      <div className="px-4 py-8 sm:px-6 lg:px-8">
        <header>
          <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
            Orders
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            Review new orders, confirm or cancel before delivery.
          </p>
        </header>
        {paymentExceptions.isError ? (
          <p role="alert" className={`mt-4 ${errorNotice}`}>
            Unable to load payOS reconciliation cases.
          </p>
        ) : null}
        {paymentExceptions.data?.length ? (
          <section className="mt-4 rounded-xl border border-line bg-surface p-5">
            <h2 className="text-base font-semibold text-ink-900">
              payOS payments requiring review
            </h2>
            <div className="mt-2 flex flex-col divide-y divide-line">
              {paymentExceptions.data.map((item) => (
                <p
                  key={item.reference}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2.5 text-sm text-ink-600"
                >
                  <Link
                    to={`/admin/orders/${item.orderId}`}
                    className="font-medium text-primary-600 hover:underline"
                  >
                    Order {item.orderId}
                  </Link>
                  <span className="tabular-nums">
                    · {formatVnd(item.amount)}
                  </span>
                  <span className="font-mono text-xs">· {item.reference}</span>
                  <span>· {date(item.receivedAt)}</span>
                  <span>· {item.reviewReason}</span>
                </p>
              ))}
            </div>
          </section>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                filter === value
                  ? 'bg-ink-900 text-white'
                  : 'border border-line-strong bg-white text-ink-500 hover:bg-surface-2'
              }`}
              onClick={() => {
                setFilter(value);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {list.isPending ? (
          <p role="status" className="mt-4 text-sm text-ink-400">
            Loading orders…
          </p>
        ) : null}
        {list.isError ? (
          <p
            role="alert"
            className={`mt-4 flex flex-wrap items-center gap-3 ${errorNotice}`}
          >
            Unable to load orders.{' '}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void list.refetch()}
            >
              Try again
            </Button>
          </p>
        ) : null}
        <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[720px] border-collapse text-sm">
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
              {list.data?.items.map((order) => (
                <tr key={order.id} className="hover:bg-surface-2/60">
                  <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600 tabular-nums">
                    {order.id}
                  </td>
                  <td className="border-t border-line px-4 py-3.5 align-middle">
                    <span className="font-medium text-ink-800">
                      {order.customer.fullName}
                    </span>
                    <small className="block text-xs text-ink-400">
                      {order.customer.email}
                    </small>
                  </td>
                  <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600">
                    {date(order.createdAt)}
                  </td>
                  <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600 tabular-nums">
                    {formatVnd(order.totalAmount)}
                  </td>
                  <td className="border-t border-line px-4 py-3.5 align-middle">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                        statusPill[order.status] ?? 'bg-surface-3 text-ink-600'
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
          {list.data && list.data.items.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-ink-400">
              No orders found.
            </div>
          ) : null}
        </div>
        {list.data && list.data.total > 20 ? (
          <nav
            className="mt-4 flex items-center gap-3"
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
            <span className="text-sm text-ink-400">
              Page {page} / {Math.ceil(list.data.total / 20)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={page * 20 >= list.data.total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </nav>
        ) : null}
      </div>
    );

  if (detail.isPending)
    return (
      <div className="px-4 py-8 sm:px-6 lg:px-8">
        <p role="status" className="text-sm text-ink-400">
          Loading order details…
        </p>
      </div>
    );
  if (detail.isError || !detail.data)
    return (
      <div className="px-4 py-8 sm:px-6 lg:px-8">
        <p role="alert" className={errorNotice}>
          Order not found.
        </p>
        <Link
          to="/admin/orders"
          className="mt-3 inline-flex text-sm font-medium text-primary-600 hover:underline"
        >
          Back to list
        </Link>
      </div>
    );
  const order = detail.data;
  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-2 text-sm text-ink-400">
        <Link to="/admin" className="transition-colors hover:text-primary-600">
          Admin
        </Link>
        <ChevronRight className="size-3.5" />
        <Link
          to="/admin/orders"
          className="transition-colors hover:text-primary-600"
        >
          Orders
        </Link>
        <ChevronRight className="size-3.5" />
        <span className="font-medium text-ink-700">{order.id}</span>
      </div>
      <header className="mt-4">
        <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
          Order {order.id}
        </h1>
        <p className="mt-1 text-sm text-ink-400">
          {date(order.createdAt)} · {labels[order.status]}
        </p>
      </header>
      <section className="mt-5 rounded-xl border border-line bg-surface p-5">
        <h2 className="text-base font-semibold text-ink-900">
          Customer and delivery
        </h2>
        <p className="mt-2 text-sm text-ink-600">
          {order.address.recipientName} · {order.address.recipientPhone}
        </p>
        <p className="text-sm text-ink-600">
          {order.address.addressLine}, {order.address.wardName},{' '}
          {order.address.provinceName}
        </p>
        <h2 className="mt-5 text-base font-semibold text-ink-900">Products</h2>
        <div className="mt-1">
          {order.items.map((item) => (
            <div
              className="flex items-start justify-between gap-4 border-b border-line py-3 last:border-0"
              key={item.id}
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink-900">
                  {item.productName}
                </span>
                <small className="block text-xs text-ink-400">
                  {Object.values(item.options)
                    .map(({ label, value }) => `${label}: ${value}`)
                    .join(' · ') ||
                    item.sku ||
                    'No variant'}{' '}
                  · Qty {item.quantity}
                </small>
              </span>
              <b className="shrink-0 text-sm font-semibold tabular-nums text-ink-900">
                {formatVnd(BigInt(item.unitPrice) * BigInt(item.quantity))}
              </b>
            </div>
          ))}
        </div>
        <div className="mt-2">
          <div className="flex justify-between py-1.5 text-sm text-ink-500">
            <span>Subtotal</span>
            <strong className="font-semibold tabular-nums text-ink-900">
              {formatVnd(order.subtotal)}
            </strong>
          </div>
          <div className="flex justify-between py-1.5 text-sm text-ink-500">
            <span>Shipping</span>
            <strong className="font-semibold tabular-nums text-ink-900">
              {formatVnd(order.shippingFee)}
            </strong>
          </div>
          <div className="mt-1 flex justify-between border-t border-line pt-3 text-base font-bold text-ink-950">
            <span>
              {order.paymentMethod === 'PAYOS' ? 'payOS total' : 'COD total'}
            </span>
            <strong className="tabular-nums">
              {formatVnd(order.totalAmount)}
            </strong>
          </div>
          {order.customerNote ? (
            <p className="mt-3 text-sm text-ink-500">
              Note: {order.customerNote}
            </p>
          ) : null}
          {order.cancelReason ? (
            <p className="mt-1 text-sm text-ink-500">
              Cancellation reason: {order.cancelReason}
            </p>
          ) : null}
          <div className="mt-2 flex justify-between py-1.5 text-sm text-ink-500">
            <span>Payment</span>
            <strong className="font-semibold text-ink-900">
              {order.paymentStatus === 'PAID' ? 'Paid' : 'Unpaid'}
            </strong>
          </div>
        </div>
        {transactions.isError ? (
          <p role="alert" className={`mt-3 ${errorNotice}`}>
            Unable to load payOS transactions.
          </p>
        ) : null}
        {transactions.data?.map((item) => (
          <p
            key={item.reference}
            className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-500"
          >
            <span className="font-medium text-ink-700">payOS</span>
            <span className="tabular-nums">· {formatVnd(item.amount)}</span>
            <span className="font-mono">· {item.reference}</span>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                item.outcome === 'REVIEW'
                  ? 'bg-warning-100 text-warning-700'
                  : 'bg-success-100 text-success-700'
              }`}
            >
              {item.outcome === 'REVIEW' ? 'Requires review' : 'Verified'}
            </span>
            <span>
              · {item.evidenceSource === 'PAYOS_API' ? 'payOS API' : 'Webhook'}
            </span>
            <span>· {date(item.receivedAt)}</span>
            {item.reviewReason ? <span>· {item.reviewReason}</span> : ''}
          </p>
        ))}
        {order.firstShippedAt ? (
          <p className="mt-2 text-sm text-ink-500">
            Dispatched: {date(order.firstShippedAt)}
          </p>
        ) : null}
        {order.deliveredAt ? (
          <p className="mt-2 text-sm text-ink-500">
            Delivered: {date(order.deliveredAt)}
          </p>
        ) : null}
        {order.status === 'PENDING' ? (
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              disabled={
                actionBusy ||
                (order.paymentMethod === 'PAYOS' &&
                  order.paymentStatus !== 'PAID')
              }
              onClick={() => setPendingAction('confirm')}
            >
              {confirm.isPending ? 'Confirming…' : 'Confirm order'}
            </Button>
            {order.paymentStatus === 'UNPAID' ? (
              <Button
                variant="secondary"
                disabled={actionBusy}
                onClick={() => setPendingAction('cancel')}
              >
                Cancel order
              </Button>
            ) : null}
          </div>
        ) : order.status === 'CONFIRMED' && order.paymentStatus === 'UNPAID' ? (
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              variant="secondary"
              disabled={actionBusy}
              onClick={() => setPendingAction('cancel')}
            >
              Cancel confirmed order
            </Button>
          </div>
        ) : null}
        {order.status === 'CONFIRMED' ? (
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              disabled={actionBusy}
              onClick={() => setPendingAction('ship')}
            >
              Dispatch
            </Button>
          </div>
        ) : null}
        {order.status === 'SHIPPING' ? (
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              disabled={actionBusy}
              onClick={() => setPendingAction('deliver')}
            >
              {order.paymentMethod === 'COD'
                ? 'Delivered and COD collected'
                : 'Confirm delivery'}
            </Button>
            <Button
              variant="secondary"
              disabled={actionBusy}
              onClick={() => setPendingAction('delivery-fail')}
            >
              Delivery failed
            </Button>
          </div>
        ) : null}
        {order.status === 'DELIVERY_FAILED' ? (
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              disabled={actionBusy}
              onClick={() => setPendingAction('retry-delivery')}
            >
              Redeliver
            </Button>
            {order.paymentStatus === 'UNPAID' ? (
              <Button
                variant="secondary"
                disabled={actionBusy}
                onClick={() => setPendingAction('receive-return')}
              >
                All items returned to stock
              </Button>
            ) : null}
            {order.paymentStatus === 'PAID' ? (
              <p className="w-full text-sm text-ink-500">
                For prepaid orders, review the returned items and arrange
                reimbursement manually.
              </p>
            ) : null}
          </div>
        ) : null}
        {error ? (
          <p role="alert" className={`mt-4 ${errorNotice}`}>
            {error}
          </p>
        ) : null}
      </section>
      {pendingAction ? (
        <Dialog
          open={pendingAction !== null}
          onOpenChange={(o) => {
            if (!o && !actionBusy) {
              setPendingAction(null);
              setError('');
            }
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{actionText[pendingAction].title}</DialogTitle>
              <DialogDescription>
                {pendingAction === 'deliver' && order.paymentMethod === 'PAYOS'
                  ? 'Confirm that the customer received the order.'
                  : actionText[pendingAction].description}
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                submitPendingAction();
              }}
            >
              {pendingAction === 'deliver' ? (
                <p className="rounded-md bg-surface-2 px-3.5 py-2.5 text-sm text-ink-700">
                  COD amount to collect:{' '}
                  <strong className="tabular-nums text-ink-950">
                    {formatVnd(order.totalAmount)}
                  </strong>
                </p>
              ) : null}
              {pendingAction === 'cancel' ||
              pendingAction === 'delivery-fail' ? (
                <label
                  htmlFor="order-action-reason"
                  className="mt-3 flex flex-col gap-1.5 text-sm font-medium text-ink-700"
                >
                  {pendingAction === 'cancel'
                    ? 'Cancellation reason'
                    : 'Delivery failure reason'}
                  <Textarea
                    id="order-action-reason"
                    value={pendingAction === 'cancel' ? reason : deliveryReason}
                    maxLength={500}
                    required
                    autoFocus
                    onChange={(event) =>
                      pendingAction === 'cancel'
                        ? setReason(event.target.value)
                        : setDeliveryReason(event.target.value)
                    }
                  />
                </label>
              ) : null}
              {pendingAction === 'receive-return' ? (
                <label className="mt-3 flex items-start gap-2.5 text-sm text-ink-700">
                  <input
                    type="checkbox"
                    required
                    className="mt-0.5 size-4 accent-primary-600"
                  />
                  I confirm that all items have been returned to inventory
                  intact.
                </label>
              ) : null}
              {pendingAction === 'deliver' ? (
                <label className="mt-3 flex items-start gap-2.5 text-sm text-ink-700">
                  <input
                    type="checkbox"
                    required
                    className="mt-0.5 size-4 accent-primary-600"
                  />
                  {order.paymentMethod === 'COD'
                    ? 'I confirm delivery and collection of the full COD amount.'
                    : 'I confirm delivery.'}
                </label>
              ) : null}
              <DialogFooter className="mt-4">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={actionBusy}
                  onClick={() => {
                    setPendingAction(null);
                    setError('');
                  }}
                >
                  Not now
                </Button>
                <Button type="submit" disabled={actionBusy}>
                  {actionBusy
                    ? 'Processing…'
                    : pendingAction === 'deliver' &&
                        order.paymentMethod === 'PAYOS'
                      ? 'Confirm delivery'
                      : actionText[pendingAction].submit}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
      <section className="mt-4 rounded-xl border border-line bg-surface p-5">
        <h2 className="text-base font-semibold text-ink-900">Order history</h2>
        <div className="mt-2">
          {order.history.map((item, index) => (
            <p
              key={`${item.toStatus}-${index}`}
              className="flex flex-wrap items-center gap-2 py-1.5 text-sm text-ink-600"
            >
              <PackageCheck className="size-4 shrink-0 text-ink-400" />
              <span className="font-medium text-ink-800">
                {labels[item.toStatus] ?? item.toStatus}
              </span>
              <span>· {item.actor}</span>
              <span>· {date(item.createdAt)}</span>
              {item.reason ? <span>· {item.reason}</span> : ''}
            </p>
          ))}
        </div>
      </section>
      <Link
        to="/admin/orders"
        className="mt-4 inline-flex text-sm font-medium text-primary-600 hover:underline"
      >
        Back to list
      </Link>
    </div>
  );
}
