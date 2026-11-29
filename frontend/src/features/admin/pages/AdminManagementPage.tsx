import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getAdminReviews,
  moderateReview,
} from '../../catalog/services/review-api';
import { Button } from '@/components/ui/button';

export function AdminManagementPage({ kind }: { kind: 'reviews' }) {
  void kind;
  const client = useQueryClient();
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const reviews = useQuery({
    queryKey: ['admin-reviews', filter, page],
    queryFn: () => getAdminReviews(page, filter === 'ALL' ? undefined : filter),
    retry: false,
  });
  const moderate = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: 'APPROVED' | 'HIDDEN';
    }) => moderateReview(id, status),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin-reviews'] }),
  });
  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
          Reviews
        </h1>
        <p className="mt-1 text-sm text-ink-400">Review customer feedback.</p>
      </header>
      <div className="mt-5 flex flex-wrap gap-2">
        {[
          ['ALL', 'All'],
          ['PENDING', 'Pending'],
          ['APPROVED', 'Approved'],
          ['HIDDEN', 'Hidden'],
        ].map(([value, label]) => (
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
      {reviews.isPending ? (
        <p role="status" className="mt-4 text-sm text-ink-400">
          Loading reviews…
        </p>
      ) : null}
      {reviews.isError ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
        >
          <p>Unable to load reviews.</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void reviews.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {moderate.isError ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
        >
          Unable to update review. Please try again.
        </p>
      ) : null}
      {reviews.data && reviews.data.items.length === 0 ? (
        <p className="mt-4 text-sm text-ink-400">No reviews found.</p>
      ) : null}
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {reviews.data?.items.map((review) => (
          <article
            className="rounded-xl border border-line bg-surface p-4"
            key={review.id}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm font-semibold text-ink-900">
                {review.author}
              </strong>
              <span className="text-xs text-ink-400">
                <span className="font-semibold text-star">
                  {review.rating}/5
                </span>{' '}
                · {review.status}
              </span>
            </div>
            <p className="mt-2 text-sm text-ink-600">{review.content}</p>
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
              <span className="min-w-0 truncate text-xs text-ink-400">
                {review.productName}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={moderate.isPending || review.status === 'HIDDEN'}
                  onClick={() =>
                    moderate.mutate({ id: review.id, status: 'HIDDEN' })
                  }
                >
                  Hide
                </Button>
                <Button
                  size="sm"
                  disabled={moderate.isPending || review.status === 'APPROVED'}
                  onClick={() =>
                    moderate.mutate({ id: review.id, status: 'APPROVED' })
                  }
                >
                  Approve
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>
      {reviews.data && reviews.data.total > reviews.data.pageSize ? (
        <nav
          className="mt-6 flex items-center gap-3"
          aria-label="Review pagination"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((value) => value - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-ink-400">
            Page {page} /{' '}
            {Math.ceil(reviews.data.total / reviews.data.pageSize)}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page * reviews.data.pageSize >= reviews.data.total}
            onClick={() => setPage((value) => value + 1)}
          >
            Next
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
