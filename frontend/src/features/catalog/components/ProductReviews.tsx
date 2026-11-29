import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { MessageSquare, Star } from 'lucide-react';
import { useAuth } from '../../auth/hooks/useAuth';
import { getReviews, submitReview } from '../services/review-api';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export function ProductReviews({ productId }: { productId: string }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [rating, setRating] = useState(5);
  const [content, setContent] = useState('');
  const reviews = useQuery({
    queryKey: ['reviews', productId],
    queryFn: () => getReviews(productId),
    retry: false,
  });
  const submit = useMutation({
    mutationFn: () => submitReview(productId, { rating, content }),
    onSuccess: async () => {
      setContent('');
      await client.invalidateQueries({ queryKey: ['reviews', productId] });
    },
  });
  const entries = reviews.data ?? [];
  const average = entries.length
    ? entries.reduce((sum, review) => sum + review.rating, 0) / entries.length
    : 0;
  return (
    <section
      className="mt-14 sm:mt-16"
      id="reviews"
      aria-labelledby="reviews-heading"
    >
      <div>
        <h2
          id="reviews-heading"
          className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl"
        >
          Customer reviews
        </h2>
        <p className="mt-1.5 text-sm text-ink-400">
          See what shoppers think about this product.
        </p>
      </div>
      {reviews.isPending ? (
        <p role="status" className="mt-4 text-sm text-ink-400">
          Loading reviews…
        </p>
      ) : null}
      {reviews.isError ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
        >
          Unable to load reviews.{' '}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void reviews.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {reviews.data ? (
        <div
          className="mt-4 flex flex-wrap items-center gap-8 rounded-xl border border-line bg-surface p-5"
          aria-label="Rating summary"
        >
          <div>
            <strong className="text-4xl font-bold tabular-nums text-ink-950">
              {entries.length ? average.toFixed(1) : '—'}{' '}
              <small className="text-base font-medium text-ink-400">/ 5</small>
            </strong>
            <span className="mt-1 block text-sm text-ink-400">
              {entries.length} {entries.length === 1 ? 'review' : 'reviews'}
            </span>
          </div>
          <div className="flex min-w-[220px] flex-1 flex-col gap-2">
            {[5, 4, 3, 2, 1].map((value) => {
              const count = entries.filter(
                (review) => review.rating === value,
              ).length;
              return (
                <div
                  className="flex items-center gap-3 text-xs text-ink-500"
                  key={value}
                  aria-label={`${value} stars: ${count} reviews`}
                >
                  <span className="flex w-10 shrink-0 items-center gap-1 font-medium text-ink-600">
                    {value}{' '}
                    <Star size={13} fill="currentColor" aria-hidden="true" className="text-star" />
                  </span>
                  <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3">
                    <span
                      className="block h-full rounded-full bg-star"
                      style={{
                        width: `${entries.length ? (count / entries.length) * 100 : 0}%`,
                      }}
                    />
                  </span>
                  <span className="w-8 shrink-0 text-right tabular-nums">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      <div className="mt-4 rounded-xl border border-line bg-surface p-5">
        <h3 className="text-base font-semibold text-ink-900">Write a review</h3>
        <p className="mt-1 text-sm text-ink-400">
          Share your experience with other shoppers.
        </p>
        {user ? (
          <form
            className="mt-4 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit.mutate();
            }}
          >
            <fieldset className="border-0 p-0">
              <legend className="text-sm font-semibold text-ink-700">
                Your rating
              </legend>
              <div className="mt-2 flex gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <label
                    key={value}
                    title={`${value} ${value === 1 ? 'star' : 'stars'}`}
                    className={`grid size-10 cursor-pointer place-items-center transition-colors has-focus-visible:rounded-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-500 ${
                      value <= rating ? 'text-star' : 'text-ink-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="rating"
                      value={value}
                      checked={rating === value}
                      onChange={() => setRating(value)}
                      className="sr-only"
                    />
                    <Star
                      size={27}
                      fill={value <= rating ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                    <span className="sr-only">
                      {value} {value === 1 ? 'star' : 'stars'}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="text-sm font-medium text-ink-700">Review</span>
              <Textarea
                className="mt-2"
                value={content}
                required
                maxLength={2000}
                rows={4}
                placeholder="What did you think about this product?"
                onChange={(event) => setContent(event.target.value)}
              />
            </label>
            <Button
              type="submit"
              className="self-start"
              disabled={submit.isPending || !content.trim()}
            >
              {submit.isPending ? 'Submitting…' : 'Submit review'}
            </Button>
            {submit.isSuccess ? (
              <p
                role="status"
                className="rounded-md border border-success-200 bg-success-100/60 px-3.5 py-2.5 text-sm text-success-700"
              >
                Your review is awaiting moderation.
              </p>
            ) : null}
            {submit.isError ? (
              <p
                role="alert"
                className="rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
              >
                Unable to submit your review. Please try again.
              </p>
            ) : null}
          </form>
        ) : (
          <p className="mt-5 text-sm text-ink-500">
            <Link
              className="font-bold text-primary-600 hover:underline"
              to="/login"
              state={{ from: { pathname: `/products/${productId}` } }}
            >
              Sign in
            </Link>{' '}
            to write a review.
          </p>
        )}
      </div>
      <div className="mt-6" aria-label="Reviews">
        {reviews.data?.length === 0 ? (
          <div className="flex items-start gap-3.5 rounded-xl bg-surface-2 p-6">
            <MessageSquare
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-ink-400"
            />
            <div>
              <strong className="block text-sm font-semibold text-ink-800">
                No reviews yet
              </strong>
              <p className="mt-1 text-sm text-ink-500">
                Be the first to share your experience.
              </p>
            </div>
          </div>
        ) : null}
        {reviews.data?.map((review) => (
          <article
            className="border-b border-line py-5 first:pt-0 last:border-0"
            key={review.id}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <strong className="text-sm font-semibold text-ink-900">
                {review.author}
              </strong>
              <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-star">
                <Star size={15} fill="currentColor" aria-hidden="true" />
                {review.rating}/5
              </span>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-600 [overflow-wrap:anywhere]">
              {review.content}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
