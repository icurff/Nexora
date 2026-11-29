import { Compass, House, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { StoreFrame } from '../../../layouts/StoreLayout.js';

export function NotFoundPage() {
  return (
    <StoreFrame>
      <div className="mx-auto grid min-h-[60vh] w-full max-w-[1200px] place-items-center px-4 py-16 sm:px-6">
        <div className="text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary-50 text-primary-600">
            <Compass className="size-7" strokeWidth={1.5} />
          </span>
          <p className="mt-6 text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
            Error 404
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink-950 sm:text-4xl">
            This page went missing.
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-400">
            The link may be broken or the page may have moved. Let’s get you
            back to shopping.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg">
              <Link to="/">
                <House size={16} /> Back to home
              </Link>
            </Button>
            <Button asChild variant="secondary" size="lg">
              <Link to="/products">
                <Search size={16} /> Browse products
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </StoreFrame>
  );
}
