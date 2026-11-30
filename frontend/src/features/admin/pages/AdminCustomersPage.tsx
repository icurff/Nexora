import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  LockKeyhole,
  Search,
  ShieldCheck,
  UnlockKeyhole,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../../services/api-client';
import {
  getCustomer,
  getCustomers,
  lockCustomer,
  unlockCustomer,
} from '../services/admin-customers-api';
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

const date = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
const dateTime = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
const errorText = (error: unknown) =>
  error instanceof ApiError && error.status === 403
    ? 'Your account cannot manage customers.'
    : 'Unable to load data. Please try again.';
const inputClass =
  'h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-ink-800 outline-none transition-colors placeholder:text-ink-300 focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400';
const errorNotice =
  'rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700';

const statusPill: Record<string, string> = {
  active: 'bg-success-100 text-success-700',
  locked: 'bg-surface-3 text-ink-600',
};

export function AdminCustomersPage() {
  const { id } = useParams();
  const client = useQueryClient();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [reason, setReason] = useState('');
  const [showLock, setShowLock] = useState(false);
  const list = useQuery({
    queryKey: ['admin', 'customers', q, status, page],
    queryFn: () =>
      getCustomers({
        q: q || undefined,
        status: status || undefined,
        page,
        pageSize: 20,
      }),
    enabled: !id,
  });
  const detail = useQuery({
    queryKey: ['admin', 'customer', id],
    queryFn: () => getCustomer(id!),
    enabled: Boolean(id),
  });
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['admin', 'customers'] });
    void client.invalidateQueries({ queryKey: ['admin', 'customer', id] });
  };
  const lock = useMutation({
    mutationFn: () => lockCustomer(id!, reason),
    onSuccess: (customer) => {
      client.setQueryData(['admin', 'customer', id], customer);
      setShowLock(false);
      setReason('');
      refresh();
    },
  });
  const unlock = useMutation({
    mutationFn: () => unlockCustomer(id!),
    onSuccess: (customer) => {
      client.setQueryData(['admin', 'customer', id], customer);
      refresh();
    },
  });

  if (id) {
    if (detail.isPending)
      return (
        <div className="flex items-center gap-2 px-4 py-8 text-sm text-ink-400 sm:px-6 lg:px-8">
          <LoaderCircle className="size-4 animate-spin" /> Loading customer
          details...
        </div>
      );
    if (detail.isError)
      return (
        <div className="flex flex-wrap items-center gap-3 px-4 py-8 sm:px-6 lg:px-8">
          <p className={errorNotice}>{errorText(detail.error)}</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void detail.refetch()}
          >
            Try again
          </Button>
        </div>
      );
    const customer = detail.data;
    return (
      <div className="px-4 py-8 sm:px-6 lg:px-8">
        <Link
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-500 transition-colors hover:text-ink-900"
          to="/admin/users"
        >
          <ArrowLeft className="size-4" /> Customer list
        </Link>
        <header className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
              {customer.fullName}
            </h1>
            <p className="mt-1 text-sm text-ink-400">
              Account information and status.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              statusPill[customer.status.toLowerCase()] ??
              'bg-surface-3 text-ink-600'
            }`}
          >
            {customer.status === 'ACTIVE' ? 'Active' : 'Locked'}
          </span>
        </header>
        <section className="mt-5 rounded-xl border border-line bg-surface p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-900">
            <ShieldCheck className="size-5 text-primary-600" /> Account
            information
          </h2>
          <dl className="mt-4 grid gap-0 sm:grid-cols-2">
            <div className="border-t border-line px-1 py-4 first:border-t-0 sm:[&:nth-child(-n+2)]:border-t-0">
              <dt className="text-xs text-ink-400">Full name</dt>
              <dd className="mt-1 text-sm font-medium text-ink-800 [overflow-wrap:anywhere]">
                {customer.fullName}
              </dd>
            </div>
            <div className="border-t border-line px-1 py-4 first:border-t-0 sm:[&:nth-child(-n+2)]:border-t-0">
              <dt className="text-xs text-ink-400">Email</dt>
              <dd className="mt-1 text-sm font-medium text-ink-800 [overflow-wrap:anywhere]">
                {customer.email}
              </dd>
            </div>
            <div className="border-t border-line px-1 py-4 first:border-t-0 sm:[&:nth-child(-n+2)]:border-t-0">
              <dt className="text-xs text-ink-400">Phone number</dt>
              <dd className="mt-1 text-sm font-medium text-ink-800 [overflow-wrap:anywhere]">
                {customer.phone || 'Not provided'}
              </dd>
            </div>
            <div className="border-t border-line px-1 py-4 first:border-t-0 sm:[&:nth-child(-n+2)]:border-t-0">
              <dt className="text-xs text-ink-400">Created</dt>
              <dd className="mt-1 text-sm font-medium text-ink-800 [overflow-wrap:anywhere]">
                {date(customer.createdAt)}
              </dd>
            </div>
            <div className="border-t border-line px-1 py-4 first:border-t-0 sm:[&:nth-child(-n+2)]:border-t-0">
              <dt className="text-xs text-ink-400">Status</dt>
              <dd className="mt-1 text-sm font-medium text-ink-800 [overflow-wrap:anywhere]">
                {customer.status === 'ACTIVE' ? 'Active' : 'Locked'}
              </dd>
            </div>
            {customer.status === 'LOCKED' ? (
              <>
                <div className="border-t border-line px-1 py-4 first:border-t-0 sm:[&:nth-child(-n+2)]:border-t-0">
                  <dt className="text-xs text-ink-400">Locked at</dt>
                  <dd className="mt-1 text-sm font-medium text-ink-800 [overflow-wrap:anywhere]">
                    {customer.lockedAt ? dateTime(customer.lockedAt) : '—'}
                  </dd>
                </div>
                <div className="border-t border-line px-1 py-4 first:border-t-0 sm:col-span-2 sm:[&:nth-child(-n+2)]:border-t-0">
                  <dt className="text-xs text-ink-400">Lock reason</dt>
                  <dd className="mt-1 text-sm font-medium text-ink-800 [overflow-wrap:anywhere]">
                    {customer.lockReason}
                  </dd>
                </div>
              </>
            ) : null}
          </dl>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {customer.status === 'ACTIVE' ? (
              <Button variant="danger" onClick={() => setShowLock(true)}>
                <LockKeyhole className="size-4" /> Lock account
              </Button>
            ) : (
              <Button
                disabled={unlock.isPending}
                onClick={() => {
                  if (window.confirm('Unlock this account?')) unlock.mutate();
                }}
              >
                <UnlockKeyhole className="size-4" />{' '}
                {unlock.isPending ? 'Unlocking...' : 'Unlock'}
              </Button>
            )}
            {unlock.isError || lock.isError ? (
              <p role="alert" className={errorNotice}>
                {errorText(unlock.error ?? lock.error)}
              </p>
            ) : null}
          </div>
        </section>
        <Dialog open={showLock} onOpenChange={setShowLock}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Lock account</DialogTitle>
              <DialogDescription>
                The customer will be signed out of current sessions. Existing
                orders will not be cancelled.
              </DialogDescription>
            </DialogHeader>
            <div>
              <label
                htmlFor="lock-reason"
                className="text-sm font-medium text-ink-700"
              >
                Lock reason
              </label>
              <Textarea
                id="lock-reason"
                className="mt-1.5"
                maxLength={500}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                autoFocus
              />
              <small className="mt-1 block text-right text-xs text-ink-300">
                {reason.trim().length}/500 characters
              </small>
              {lock.isError ? (
                <p role="alert" className={`mt-2 ${errorNotice}`}>
                  {errorText(lock.error)}
                </p>
              ) : null}
              <DialogFooter className="mt-4">
                <Button
                  variant="secondary"
                  onClick={() => setShowLock(false)}
                  disabled={lock.isPending}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  disabled={!reason.trim() || lock.isPending}
                  onClick={() => lock.mutate()}
                >
                  {lock.isPending ? 'Locking...' : 'Confirm lock'}
                </Button>
              </DialogFooter>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / 20));
  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
          Manage customers
        </h1>
        <p className="mt-1 text-sm text-ink-400">
          Search customers and manage account status.
        </p>
      </header>
      <section className="mt-5 overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap gap-3 border-b border-line p-4">
          <label className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" />
            <input
              aria-label="Search by name or email"
              placeholder="Search name or email..."
              value={q}
              onChange={(event) => {
                setQ(event.target.value);
                setPage(1);
              }}
              className={`${inputClass} pl-9`}
            />
          </label>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className={`${inputClass} w-[170px]`}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="LOCKED">Locked</option>
          </select>
        </div>
        {list.isPending ? (
          <div className="flex items-center gap-2 px-4 py-10 text-sm text-ink-400">
            <LoaderCircle className="size-4 animate-spin" /> Loading
            customers...
          </div>
        ) : list.isError ? (
          <div className="flex flex-wrap items-center gap-3 px-4 py-10">
            <p className={errorNotice}>{errorText(list.error)}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void list.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : list.data.items.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-ink-400">
            No matching customers found.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead className="bg-surface-2 text-left">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      Customer
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      Email
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      Phone
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      Joined
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      Status
                    </th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((customer) => (
                    <tr key={customer.id} className="hover:bg-surface-2/60">
                      <td className="border-t border-line px-4 py-3.5 align-middle">
                        <Link
                          to={`/admin/users/${customer.id}`}
                          className="font-medium text-primary-600 hover:underline"
                        >
                          {customer.fullName}
                        </Link>
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600">
                        {customer.email}
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600">
                        {customer.phone || '—'}
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600">
                        {date(customer.createdAt)}
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                            statusPill[customer.status.toLowerCase()] ??
                            'bg-surface-3 text-ink-600'
                          }`}
                        >
                          {customer.status === 'ACTIVE' ? 'Active' : 'Locked'}
                        </span>
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle">
                        <Link
                          to={`/admin/users/${customer.id}`}
                          className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline"
                        >
                          Details <ChevronRight className="size-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer className="flex items-center justify-between border-t border-line px-4 py-3 text-sm text-ink-400">
              <span>
                {list.data.total} customers · Page {page}/{totalPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Previous page"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => value - 1)}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Next page"
                  disabled={page >= totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
