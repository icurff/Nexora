import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  LoaderCircle,
  PackageCheck,
  Search,
} from 'lucide-react';
import {
  getAdminCategories,
  type Category,
} from '../services/admin-categories-api.js';
import { useAuth } from '../../auth/hooks/useAuth.js';
import {
  adjustAdminInventory,
  getAdminInventory,
  getAdminInventoryItem,
  inventoryErrorMessage,
  type InventoryAdjustment,
  type InventoryRow,
} from '../services/admin-inventory-api.js';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

const EMPTY_CATEGORIES: Category[] = [];
function categoryTree(
  items: Category[],
  parentId: string | null = null,
  depth = 0,
): Array<{ item: Category; depth: number }> {
  return items
    .filter((item) => item.parentId === parentId)
    .flatMap((item) => [
      { item, depth },
      ...categoryTree(items, item.id, depth + 1),
    ]);
}
function formatTime(value: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}
function optionsText(row: InventoryRow) {
  if (row.kind === 'PRODUCT') return 'Product-level stock · No SKU';
  const entries = Object.entries(row.optionLabels);
  return entries.length
    ? entries.map(([label, value]) => `${label}: ${value}`).join(' · ')
    : 'Default SKU';
}
type PendingAdjustment = {
  signature: string;
  key: string;
  type: InventoryAdjustment['type'];
  quantity: number;
  reason: string;
  expectedVersion?: string;
};
function pendingStorageKey(actorId: string, skuId: string) {
  return `nexora.inventory.adjustment.${actorId}.${skuId}`;
}
function readPendingAdjustment(
  actorId: string,
  skuId: string,
): PendingAdjustment | null {
  try {
    const value = localStorage.getItem(pendingStorageKey(actorId, skuId));
    if (!value) return null;
    const parsed = JSON.parse(value) as PendingAdjustment;
    if (
      typeof parsed.key === 'string' &&
      typeof parsed.signature === 'string' &&
      ['RESTOCK', 'ADJUSTMENT', 'STOCKTAKE'].includes(parsed.type) &&
      Number.isInteger(parsed.quantity) &&
      typeof parsed.reason === 'string'
    )
      return parsed;
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
  return null;
}

const inputClass =
  'h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-ink-800 outline-none transition-colors placeholder:text-ink-300 focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400';
const labelClass = 'flex flex-col gap-1.5 text-sm font-medium text-ink-700';
const errorNotice =
  'rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700';
const successNotice =
  'rounded-md border border-success-200 bg-success-100/60 px-3.5 py-2.5 text-sm text-success-700';
const statusPill: Record<string, string> = {
  active: 'bg-success-100 text-success-700',
  inactive: 'bg-surface-3 text-ink-600',
};

export function AdminInventoryPage() {
  const [params, setParams] = useSearchParams();
  const skuId = params.get('skuId');
  return (
    <main className="px-4 py-8 sm:px-6 lg:px-8">
      {skuId ? (
        <InventoryDetail
          skuId={skuId}
          onBack={() => {
            const next = new URLSearchParams(params);
            next.delete('skuId');
            next.delete('historyPage');
            setParams(next);
          }}
        />
      ) : (
        <InventoryList params={params} setParams={setParams} />
      )}
    </main>
  );
}

function InventoryList({
  params,
  setParams,
}: {
  params: URLSearchParams;
  setParams: (params: URLSearchParams) => void;
}) {
  const page = Math.max(1, Number(params.get('page') || 1));
  const query = useQuery({
    queryKey: ['admin', 'inventory', params.toString()],
    queryFn: () => getAdminInventory(new URLSearchParams(params)),
    retry: false,
  });
  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: getAdminCategories,
    retry: false,
  });
  const categories = useMemo(
    () => categoryTree(categoriesQuery.data ?? EMPTY_CATEGORIES),
    [categoriesQuery.data],
  );
  const [q, setQ] = useState(params.get('q') ?? '');
  const [categoryId, setCategoryId] = useState(params.get('categoryId') ?? '');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [availability, setAvailability] = useState(
    params.get('availability') ?? '',
  );
  function submit(event: FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams();
    if (q.trim()) next.set('q', q.trim());
    if (categoryId) next.set('categoryId', categoryId);
    if (status) next.set('status', status);
    if (availability) next.set('availability', availability);
    if (params.get('productId'))
      next.set('productId', params.get('productId')!);
    setParams(next);
  }
  const changePage = (nextPage: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(nextPage));
    setParams(next);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
            Manage inventory
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            Track stock by SKU or directly by product.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-ink-600">
          <PackageCheck className="size-4 text-primary-600" />
          <span>{query.data?.total ?? '—'} items</span>
        </div>
      </div>
      <form
        className="mt-4 grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.6fr)_repeat(3,minmax(130px,1fr))_auto] lg:items-end"
        onSubmit={submit}
      >
        <label className={labelClass}>
          <span>Search products or SKU codes</span>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" />
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Product name, NX-SKU…"
              className={`${inputClass} pl-9`}
            />
          </div>
        </label>
        <label className={labelClass}>
          <span>Category</span>
          <select
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className={inputClass}
          >
            <option value="">All categories</option>
            {categories.map(({ item, depth }) => (
              <option key={item.id} value={item.id}>
                {'　'.repeat(depth)}
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          <span>Product</span>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className={inputClass}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </label>
        <label className={labelClass}>
          <span>Stock status</span>
          <select
            value={availability}
            onChange={(event) => setAvailability(event.target.value)}
            className={inputClass}
          >
            <option value="">All</option>
            <option value="IN_STOCK">In stock</option>
            <option value="OUT_OF_STOCK">Out of stock</option>
          </select>
        </label>
        <Button type="submit">
          <Search /> Filter
        </Button>
      </form>
      {params.get('productId') ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-600">
          Filtering by product{' '}
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete('productId');
              next.delete('page');
              setParams(next);
            }}
          >
            Clear filter
          </Button>
        </div>
      ) : null}
      {query.isPending ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-ink-400">
          <LoaderCircle className="size-4 animate-spin" /> Loading inventory…
        </div>
      ) : query.isError ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className={errorNotice}>
            {inventoryErrorMessage(query.error)}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void query.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : !query.data?.items.length ? (
        <div className="mt-4 rounded-xl border border-line bg-surface px-4 py-10 text-center text-sm text-ink-400">
          No matching inventory items found.
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[860px] border-collapse text-sm">
              <thead className="bg-surface-2 text-left">
                <tr>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Product / SKU
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Options
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Status
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    On hand
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Reserved
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Available
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                    Updated
                  </th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((row) => (
                  <tr
                    key={`${row.kind}:${row.skuId ?? row.product.id}`}
                    className="hover:bg-surface-2/60"
                  >
                    <td className="border-t border-line px-4 py-3.5 align-middle">
                      <Link
                        to={`/admin/products/${row.product.id}/edit`}
                        className="flex flex-col gap-0.5 hover:underline"
                      >
                        <strong className="font-semibold text-ink-900">
                          {row.product.name}
                        </strong>
                        <small className="text-xs text-ink-400">
                          {row.kind === 'SKU' ? row.sku : 'Product-level stock'}{' '}
                          · {row.product.category.name}
                        </small>
                      </Link>
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600">
                      {optionsText(row)}
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          statusPill[row.product.status.toLowerCase()] ??
                          'bg-surface-3 text-ink-600'
                        }`}
                      >
                        {row.product.status === 'ACTIVE'
                          ? 'Active'
                          : 'Inactive'}
                      </span>
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600 tabular-nums">
                      {row.onHand.toLocaleString('vi-VN')}
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600 tabular-nums">
                      {row.reserved.toLocaleString('vi-VN')}
                    </td>
                    <td
                      className={`border-t border-line px-4 py-3.5 align-middle tabular-nums ${
                        row.available === 0
                          ? 'font-semibold text-danger-600'
                          : 'text-ink-600'
                      }`}
                    >
                      {row.available.toLocaleString('vi-VN')}
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600">
                      {formatTime(row.updatedAt)}
                    </td>
                    <td className="border-t border-line px-4 py-3.5 align-middle">
                      {row.kind === 'SKU' ? (
                        <button
                          className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline"
                          onClick={() => {
                            const next = new URLSearchParams(params);
                            next.set('skuId', row.skuId);
                            setParams(next);
                          }}
                        >
                          Details <ArrowRight className="size-3.5" />
                        </button>
                      ) : (
                        <Link
                          className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline"
                          to={`/admin/products/${row.product.id}/edit`}
                        >
                          Manage <ArrowRight className="size-3.5" />
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-400">
            <span>
              Page {query.data.page} / {Math.max(1, query.data.totalPages)} ·{' '}
              {query.data.total} items
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => changePage(page - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= query.data.totalPages}
                onClick={() => changePage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function InventoryDetail({
  skuId,
  onBack,
}: {
  skuId: string;
  onBack: () => void;
}) {
  const client = useQueryClient();
  const detail = useQuery({
    queryKey: ['admin', 'inventory-item', skuId],
    queryFn: () => getAdminInventoryItem(skuId),
    retry: false,
  });
  const { user } = useAuth();
  const actorId = user?.id ?? 'unknown';
  const [pendingAdjustment] = useState(() =>
    readPendingAdjustment(actorId, skuId),
  );
  const attempt = useRef<PendingAdjustment | null>(pendingAdjustment);
  const [type, setType] = useState<InventoryAdjustment['type']>(
    pendingAdjustment?.type ?? 'RESTOCK',
  );
  const [quantity, setQuantity] = useState(
    pendingAdjustment ? String(pendingAdjustment.quantity) : '',
  );
  const [reason, setReason] = useState(pendingAdjustment?.reason ?? '');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const mutation = useMutation({
    mutationFn: (input: InventoryAdjustment) =>
      adjustAdminInventory(skuId, input),
    onSuccess: async () => {
      attempt.current = null;
      try {
        localStorage.removeItem(pendingStorageKey(actorId, skuId));
      } catch {
        /* Ignore unavailable storage after success. */
      }
      setError('');
      setSuccess('Inventory updated.');
      setQuantity('');
      setReason('');
      await Promise.all([
        client.invalidateQueries({
          queryKey: ['admin', 'inventory-item', skuId],
        }),
        client.invalidateQueries({ queryKey: ['admin', 'inventory'] }),
      ]);
    },
    onError: (errorValue) => {
      setSuccess('');
      setError(inventoryErrorMessage(errorValue));
      if (
        (errorValue as { code?: string }).code === 'INVENTORY_VERSION_CONFLICT'
      ) {
        attempt.current = null;
        try {
          localStorage.removeItem(pendingStorageKey(actorId, skuId));
        } catch {
          /* Ignore unavailable storage. */
        }
        void client.invalidateQueries({
          queryKey: ['admin', 'inventory-item', skuId],
        });
      }
    },
  });
  const row = detail.data;
  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSuccess('');
    const numeric = Number(quantity);
    if (!Number.isInteger(numeric) || quantity.trim() === '') {
      setError('Enter a valid whole-number quantity.');
      return;
    }
    if (!reason.trim()) {
      setError('Enter a reason for the adjustment.');
      return;
    }
    if (type === 'RESTOCK' && numeric <= 0) {
      setError('The restock quantity must be greater than zero.');
      return;
    }
    if (type === 'ADJUSTMENT' && numeric === 0) {
      setError('The adjustment must not be zero.');
      return;
    }
    if (type === 'STOCKTAKE' && numeric < 0) {
      setError('Stocktake quantity cannot be negative.');
      return;
    }
    if (!row) return;
    const signature = JSON.stringify([type, numeric, reason.trim()]);
    if (attempt.current?.signature !== signature) {
      attempt.current = {
        signature,
        key: crypto.randomUUID(),
        type,
        quantity: numeric,
        reason: reason.trim(),
        ...(type === 'STOCKTAKE' ? { expectedVersion: row.version } : {}),
      };
      try {
        localStorage.setItem(
          pendingStorageKey(actorId, skuId),
          JSON.stringify(attempt.current),
        );
      } catch {
        /* The API key still protects retries in this page session. */
      }
    }
    mutation.mutate({
      idempotencyKey: attempt.current.key,
      type,
      quantity: numeric,
      reason: reason.trim(),
      ...(type === 'STOCKTAKE'
        ? { expectedVersion: attempt.current.expectedVersion }
        : {}),
    });
  }

  if (detail.isPending)
    return (
      <div className="flex items-center gap-2 text-sm text-ink-400">
        <LoaderCircle className="size-4 animate-spin" /> Loading SKU…
      </div>
    );
  if (detail.isError || !row)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="size-3.5" /> Back to list
        </Button>
        <p role="alert" className={errorNotice}>
          {inventoryErrorMessage(detail.error)}
        </p>
      </div>
    );
  const delta =
    type === 'STOCKTAKE'
      ? Number(quantity || 0) - row.onHand
      : Number(quantity || 0);

  return (
    <>
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft className="size-3.5" /> Inventory list
      </Button>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
            {row.product.name}
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            {row.sku} · {optionsText(row)} ·{' '}
            <Link
              to={`/admin/products/${row.product.id}/edit`}
              className="font-medium text-primary-600 hover:underline"
            >
              Open product
            </Link>
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            statusPill[row.product.status.toLowerCase()] ??
            'bg-surface-3 text-ink-600'
          }`}
        >
          {row.product.status === 'ACTIVE' ? 'Active' : 'Inactive'}
        </span>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <article className="rounded-xl border border-line bg-surface p-4">
          <span className="text-xs font-medium text-ink-400">On hand</span>
          <strong className="mt-1.5 block text-xl font-bold tabular-nums text-ink-950">
            {row.onHand.toLocaleString('vi-VN')}
          </strong>
        </article>
        <article className="rounded-xl border border-line bg-surface p-4">
          <span className="text-xs font-medium text-ink-400">Reserved</span>
          <strong className="mt-1.5 block text-xl font-bold tabular-nums text-ink-950">
            {row.reserved.toLocaleString('vi-VN')}
          </strong>
        </article>
        <article className="rounded-xl border border-line bg-surface p-4">
          <span className="text-xs font-medium text-ink-400">Available</span>
          <strong className="mt-1.5 block text-xl font-bold tabular-nums text-ink-950">
            {row.available.toLocaleString('vi-VN')}
          </strong>
        </article>
      </div>
      {row.deleted ? (
        <div className="mt-4 rounded-md border border-warning-100 bg-warning-100/60 px-3.5 py-2.5 text-sm text-warning-700">
          This SKU has been deleted. Stock and history remain visible, but
          cannot be adjusted.
        </div>
      ) : (
        <form
          className="mt-4 rounded-xl border border-line bg-surface p-5"
          onSubmit={submit}
        >
          <div>
            <h2 className="text-base font-semibold text-ink-900">
              Adjust stock
            </h2>
            <p className="mt-1 text-xs text-ink-400">
              Each change is recorded with the admin account and reason.
            </p>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              Action type
              <select
                value={type}
                onChange={(event) => {
                  setType(event.target.value as InventoryAdjustment['type']);
                  setError('');
                }}
                className={inputClass}
              >
                <option value="RESTOCK">Restock · add stock</option>
                <option value="ADJUSTMENT">Adjust stock up or down</option>
                <option value="STOCKTAKE">Stocktake · set on-hand stock</option>
              </select>
            </label>
            <label className={labelClass}>
              {type === 'STOCKTAKE'
                ? 'On-hand stock after stocktake'
                : type === 'RESTOCK'
                  ? 'Restock quantity'
                  : 'Adjustment (+ / −)'}
              <input
                type="number"
                step="1"
                min={type === 'RESTOCK' || type === 'STOCKTAKE' ? 0 : undefined}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder={
                  type === 'STOCKTAKE'
                    ? String(row.onHand)
                    : 'For example: 12 or -2'
                }
                className={inputClass}
              />
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              Reason
              <Textarea
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                placeholder="For example: supplier delivery or end-of-day stocktake…"
              />
            </label>
          </div>
          <div className="mt-1 rounded-md bg-surface-2 px-3.5 py-2.5 text-sm text-ink-600">
            {type === 'STOCKTAKE' ? (
              <>
                Expected change:{' '}
                <strong
                  className={`font-semibold tabular-nums ${
                    delta < 0 ? 'text-danger-600' : 'text-ink-950'
                  }`}
                >
                  {delta > 0 ? '+' : ''}
                  {delta.toLocaleString('vi-VN')}
                </strong>{' '}
                · Stock after stocktake:{' '}
                <strong className="font-semibold tabular-nums text-ink-950">
                  {Number(quantity || 0).toLocaleString('vi-VN')}
                </strong>
              </>
            ) : (
              <>
                Expected stock after adjustment:{' '}
                <strong className="font-semibold tabular-nums text-ink-950">
                  {(
                    row.onHand +
                    (type === 'RESTOCK'
                      ? Math.max(0, Number(quantity || 0))
                      : Number(quantity || 0))
                  ).toLocaleString('vi-VN')}
                </strong>
              </>
            )}
          </div>
          {error ? (
            <div className={`mt-3 ${errorNotice}`} role="alert">
              {error}
            </div>
          ) : null}
          {success ? (
            <div className={`mt-3 ${successNotice}`} role="status">
              {success}
            </div>
          ) : null}
          <Button className="mt-4" type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <PackageCheck />
            )}{' '}
            {mutation.isPending ? 'Saving…' : 'Confirm adjustment'}
          </Button>
        </form>
      )}
    </>
  );
}
