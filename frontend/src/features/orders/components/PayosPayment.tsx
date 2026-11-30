import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Copy } from 'lucide-react';
import { formatVnd } from '../../catalog/services/public-catalog-api.js';
import { createPayosLink } from '../services/order-api.js';

export function PayosPayment({
  orderId,
  amount,
  expiresAt,
}: {
  orderId: string;
  amount: string;
  expiresAt: string;
}) {
  const [copied, setCopied] = useState('');
  const [expired, setExpired] = useState(
    () => Date.now() >= Date.parse(expiresAt),
  );
  useEffect(() => {
    const delay = Math.max(0, Date.parse(expiresAt) - Date.now());
    const timer = window.setTimeout(() => setExpired(true), delay);
    return () => window.clearTimeout(timer);
  }, [expiresAt]);
  const payment = useQuery({
    queryKey: ['payos-payment', orderId],
    queryFn: () => createPayosLink(orderId),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
    enabled: !expired,
  });

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(`${label} copied`);
    } catch {
      setCopied('Unable to copy. Select the text to copy it manually.');
    }
  }

  const details = expired ? null : payment.data?.paymentDetails;
  return (
    <section
      className="rounded-xl border border-line bg-surface p-5"
      aria-labelledby="payos-payment-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="payos-payment-title" className="text-base font-semibold text-ink-900">
            Pay with payOS
          </h2>
          <p className="mt-0.5 text-xs text-ink-400">
            Scan the QR code with your banking app to complete your payment.
          </p>
        </div>
        <strong className="text-xl font-bold tabular-nums text-ink-950">
          {formatVnd(amount)}
        </strong>
      </div>
      {expired ? (
        <p role="status" className="mt-4 text-sm text-ink-400">
          This payment has expired. Please check your order status.
        </p>
      ) : null}
      {!expired && payment.isPending ? (
        <p role="status" className="mt-4 text-sm text-ink-400">
          Preparing payment details…
        </p>
      ) : null}
      {!expired && payment.isError ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
        >
          Payment details are unavailable.{' '}
          <button
            type="button"
            className="font-semibold underline underline-offset-2 hover:no-underline"
            onClick={() => void payment.refetch()}
          >
            Try again
          </button>
        </p>
      ) : null}
      {!expired && payment.data && !details?.qrCode ? (
        <p className="mt-4 rounded-md border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-ink-600">
          Payment details for this existing link are unavailable.{' '}
          <a
            className="font-semibold text-primary-600 underline-offset-2 hover:underline"
            href={payment.data.checkoutUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open your existing payOS payment page
          </a>
          .
        </p>
      ) : null}
      {details?.qrCode ? (
        <div className="mt-4 flex flex-col items-start gap-5 sm:flex-row">
          <div className="shrink-0 rounded-lg border border-line bg-white p-2">
            <QRCodeSVG
              value={details.qrCode}
              size={200}
              level="M"
              marginSize={4}
              aria-label="Bank transfer QR code"
            />
          </div>
          <dl className="grid min-w-0 flex-1 gap-3 text-sm">
            <div>
              <dt className="text-xs text-ink-400">Bank code</dt>
              <dd className="mt-1 font-semibold text-ink-800">
                {details.bin}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-400">Account number</dt>
              <dd className="mt-1 flex items-center gap-2 font-semibold text-ink-800">
                <span className="min-w-0 break-all">
                  {details.accountNumber}
                </span>
                <button
                  type="button"
                  className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-ink-400 transition-colors hover:bg-surface-2 hover:text-primary-600"
                  onClick={() =>
                    void copy(details.accountNumber, 'Account number')
                  }
                  aria-label="Copy account number"
                >
                  <Copy size={15} />
                </button>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-400">Account name</dt>
              <dd className="mt-1 font-semibold text-ink-800">
                {details.accountName}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-400">Transfer note</dt>
              <dd className="mt-1 flex items-center gap-2 font-semibold text-ink-800">
                <span className="min-w-0 break-all">
                  {details.description}
                </span>
                <button
                  type="button"
                  className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-ink-400 transition-colors hover:bg-surface-2 hover:text-primary-600"
                  onClick={() =>
                    void copy(details.description, 'Transfer note')
                  }
                  aria-label="Copy transfer note"
                >
                  <Copy size={15} />
                </button>
              </dd>
            </div>
          </dl>
        </div>
      ) : null}
      {copied ? (
        <p role="status" className="mt-3 text-xs text-ink-400">
          {copied}
        </p>
      ) : null}
      <p className="mt-4 text-xs text-ink-400">
        {expired ? 'Expired' : 'Awaiting payment confirmation · Expires'}{' '}
        {new Intl.DateTimeFormat('vi-VN', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'Asia/Ho_Chi_Minh',
        }).format(new Date(expiresAt))}
      </p>
    </section>
  );
}
