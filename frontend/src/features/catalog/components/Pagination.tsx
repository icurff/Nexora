import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function Pagination({
  page,
  totalPages,
  onPageChange,
  label,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  label: string;
}) {
  if (totalPages <= 1) return null;

  const pages = [...new Set([1, page - 1, page, page + 1, totalPages])]
    .filter((value) => value >= 1 && value <= totalPages)
    .sort((a, b) => a - b);

  return (
    <nav
      className="mt-10 flex flex-wrap items-center justify-center gap-1.5"
      aria-label={label}
    >
      <Button
        variant="secondary"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        <ArrowLeft size={14} /> Previous
      </Button>
      {pages.map((value, index) => (
        <span key={value} className="flex items-center gap-1.5">
          {index > 0 && value - pages[index - 1] > 1 ? (
            <span aria-hidden="true" className="px-0.5 text-sm text-ink-300">
              …
            </span>
          ) : null}
          <button
            className={`grid h-8 min-w-8 place-items-center rounded-sm px-1.5 text-sm font-medium tabular-nums transition-colors ${
              value === page
                ? 'bg-primary-600 text-white'
                : 'border border-line-strong bg-surface text-ink-600 hover:bg-surface-2 hover:text-ink-900'
            }`}
            aria-label={`Page ${value}`}
            aria-current={value === page ? 'page' : undefined}
            onClick={() => onPageChange(value)}
          >
            {value}
          </button>
        </span>
      ))}
      <Button
        variant="secondary"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next <ArrowRight size={14} />
      </Button>
    </nav>
  );
}
