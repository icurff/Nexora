import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { ApiError } from '../../../services/api-client.js';
import { formatVnd } from '../../catalog/services/public-catalog-api.js';
import { PayosPayment } from '../../orders/components/PayosPayment.js';
import { getOrder } from '../../orders/services/order-api.js';
import { Button } from '@/components/ui/button';

export function CheckoutPaymentPage() {
  const { id = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sawUnpaidRef = useRef(false);
  const order = useQuery({
    queryKey: ['order', id],
    queryFn: () => getOrder(id),
    enabled: Boolean(id),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.paymentMethod === 'PAYOS' &&
      query.state.data?.paymentStatus === 'UNPAID' &&
      query.state.data?.status === 'PENDING'
        ? 1000
        : false,
  });
  const loadedOrderId = order.data?.id;
  const paymentStatus = order.data?.paymentStatus;

  useEffect(() => {
    if (!loadedOrderId || !paymentStatus) return;
    if (paymentStatus === 'UNPAID') {
      sawUnpaidRef.current = true;
      return;
    }
    if (paymentStatus === 'PAID') {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      const delay = sawUnpaidRef.current ? 1500 : 0;
      const timer = window.setTimeout(() => {
        navigate(`/account/orders/${loadedOrderId}`, { replace: true });
      }, delay);
      return () => window.clearTimeout(timer);
    }
  }, [loadedOrderId, navigate, paymentStatus, queryClient]);

  if (order.isPending)
    return (
      <div className="mx-auto w-full max-w-[1050px] px-4 py-10 sm:px-6 sm:py-12">
        <p role="status" className="text-sm text-ink-400">
          Loading payment details…
        </p>
      </div>
    );

  if (order.isError || !order.data) {
    const notFound =
      order.error instanceof ApiError &&
      [403, 404].includes(order.error.status);
    return (
      <div className="mx-auto w-full max-w-[1050px] px-4 py-10 sm:px-6 sm:py-12">
        <h1 className="text-3xl font-bold tracking-tight text-ink-950">
          {notFound ? 'Order not found' : 'Unable to load your order'}
        </h1>
        <p className="mt-2 text-sm text-ink-400">
          {notFound
            ? 'This order is unavailable for your account.'
            : 'Please try again to view your payment.'}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {!notFound ? (
            <Button variant="secondary" onClick={() => void order.refetch()}>
              Try again
            </Button>
          ) : null}
          <Link
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 transition-colors hover:underline"
            to="/account/orders"
          >
            <ArrowLeft size={15} /> Order list
          </Link>
        </div>
      </div>
    );
  }

  const current = order.data;
  const canPay =
    current.paymentMethod === 'PAYOS' &&
    current.paymentStatus === 'UNPAID' &&
    current.status === 'PENDING';
  return (
    <div className="mx-auto w-full max-w-[1050px] px-4 py-10 sm:px-6 sm:py-12">
      <Link
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 transition-colors hover:underline"
        to={`/account/orders/${current.id}`}
      >
        <ArrowLeft size={15} /> Order details
      </Link>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-ink-950">
            Payment
          </h1>
          <p className="mt-1.5 text-sm text-ink-400">
            Order <span className="tabular-nums">{current.id}</span>
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            current.paymentStatus === 'PAID'
              ? 'bg-success-100 text-success-700'
              : 'bg-warning-100 text-warning-700'
          }`}
        >
          <span className="size-1.5 rounded-full bg-current" />
          {current.paymentStatus === 'PAID' ? 'Paid' : 'Unpaid'}
        </span>
      </div>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          {searchParams.get('payment') === 'cancel' && canPay ? (
            <p
              role="status"
              className="rounded-md bg-warning-100 px-3.5 py-2.5 text-sm text-warning-700"
            >
              Payment was not completed. You can continue below while the order
              is active.
            </p>
          ) : null}
          {canPay ? (
            <PayosPayment
              orderId={current.id}
              amount={current.totalAmount}
              expiresAt={current.expiresAt}
            />
          ) : current.paymentStatus === 'PAID' ? (
            <section
              role="status"
              className="flex items-start gap-3.5 rounded-xl border border-line bg-surface p-5"
            >
              <CheckCircle2
                size={24}
                className="size-6 shrink-0 text-success-600"
              />
              <div>
                <h2 className="text-base font-semibold text-ink-900">
                  Payment confirmed
                </h2>
                <p className="mt-1 text-sm text-ink-400">
                  Your payment has been received. Redirecting to your order
                  details…
                </p>
              </div>
            </section>
          ) : (
            <section className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-base font-semibold text-ink-900">
                Payment unavailable
              </h2>
              <p className="mt-1 text-sm text-ink-400">
                {current.paymentMethod !== 'PAYOS'
                  ? 'This order uses cash on delivery.'
                  : 'This order is no longer available for payment.'}
              </p>
            </section>
          )}
          <div>
            <Button variant="secondary" asChild>
              <Link to={`/account/orders/${current.id}`}>
                View order details
              </Link>
            </Button>
          </div>
        </div>
        <aside
          aria-label="Order summary"
          className="rounded-xl border border-line bg-surface p-5 lg:sticky lg:top-24"
        >
          <h2 className="text-base font-semibold text-ink-900">
            Order summary
          </h2>
          {current.items.map((item) => (
            <div
              className="flex items-center justify-between gap-4 py-1.5 text-sm"
              key={item.id}
            >
              <span className="min-w-0 text-ink-700">
                {item.productName}{' '}
                <small className="text-xs text-ink-400">
                  × {item.quantity}
                </small>
              </span>
              <strong className="shrink-0 font-semibold tabular-nums text-ink-900">
                {formatVnd(BigInt(item.unitPrice) * BigInt(item.quantity))}
              </strong>
            </div>
          ))}
          <div className="mt-3 flex justify-between py-1.5 text-sm">
            <span className="text-ink-500">Subtotal</span>
            <strong className="tabular-nums text-ink-800">
              {formatVnd(current.subtotal)}
            </strong>
          </div>
          <div className="flex justify-between py-1.5 text-sm">
            <span className="text-ink-500">Shipping</span>
            <strong className="tabular-nums text-ink-800">
              {formatVnd(current.shippingFee)}
            </strong>
          </div>
          <div className="mt-3 flex justify-between border-t border-line pt-3 text-base font-bold text-ink-950">
            <span>Total</span>
            <strong className="tabular-nums">
              {formatVnd(current.totalAmount)}
            </strong>
          </div>
        </aside>
      </div>
    </div>
  );
}
