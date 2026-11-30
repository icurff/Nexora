import { useRef, useState } from 'react';
import {
  Heart,
  ImagePlus,
  Menu,
  Search,
  ShoppingCart,
  UserRound,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useWishlist } from '../features/wishlist/wishlist-api';
import type { ReactNode } from 'react';
import { BrandLogo } from '../components/BrandLogo';
import { useCart } from '../features/cart/hooks/useCart';
import { useAuth } from '../features/auth/hooks/useAuth';
import { ShoppingChatWidget } from '../features/shopping-chat/ShoppingChatWidget';

const navLinks = [
  { to: '/products', label: 'Products' },
  { to: '/categories', label: 'Categories' },
];

function CountBadge({ count }: { count: number }) {
  return (
    <span className="absolute top-0.5 right-0 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-white bg-primary-600 px-1 text-[10px] leading-none font-semibold text-white">
      {count}
    </span>
  );
}

export function StoreHeader() {
  const [search, setSearch] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const searchImageInputRef = useRef<HTMLInputElement>(null);
  const { user } = useAuth();
  const cartQuery = useCart();
  const cartCount = user
    ? (cartQuery.data?.items ?? []).reduce(
        (sum, item) => sum + item.quantity,
        0,
      )
    : 0;
  const wishlist = useWishlist();
  const wishlistCount = wishlist.data?.length ?? 0;

  function chooseSearchImage(file?: File | null) {
    if (
      !file ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    )
      return;
    // An uploaded image starts the image search right away; the results page
    // reads the image from router state and shows the preview thumbnail.
    const previewUrl = URL.createObjectURL(file);
    navigate('/search', {
      state: { searchImage: file, previewUrl },
    });
    setSearch('');
    setMobileOpen(false);
  }

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    if (!search.trim()) return;
    navigate(`/search?q=${encodeURIComponent(search.trim())}`);
    setMobileOpen(false);
  }
  const searchForm = (
    <form
      className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-transparent bg-surface-2 px-4 transition-colors focus-within:border-primary-200 focus-within:bg-white focus-within:ring-3 focus-within:ring-primary-100"
      onSubmit={submitSearch}
    >
      <Search className="size-4 shrink-0 text-ink-400" />
      <input
        aria-label="Search products"
        placeholder="What are you looking for?"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        onPaste={(event) => {
          const file = Array.from(event.clipboardData?.files ?? []).find(
            (item) => item.type.startsWith('image/'),
          );
          if (file) {
            event.preventDefault();
            chooseSearchImage(file);
          }
        }}
        className="min-w-0 flex-1 border-0 bg-transparent text-sm text-ink-800 outline-none placeholder:text-ink-300"
      />
      <input
        ref={searchImageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-label="Chọn ảnh để tìm kiếm"
        onChange={(event) => {
          chooseSearchImage(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }}
      />
      <button
        type="button"
        aria-label="Tìm bằng hình ảnh"
        title="Tìm bằng hình ảnh (JPEG, PNG, WebP tối đa 5 MB)"
        className="grid size-7 shrink-0 place-items-center rounded-full text-ink-400 transition-colors hover:bg-white hover:text-ink-700"
        onClick={() => searchImageInputRef.current?.click()}
      >
        <ImagePlus className="size-4" />
      </button>
    </form>
  );
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center gap-3 px-4 sm:px-6 lg:h-[72px] lg:gap-6">
        <button
          className="grid size-10 shrink-0 place-items-center rounded-full text-ink-600 transition-colors hover:bg-surface-2 hover:text-ink-900 lg:hidden"
          onClick={() => setMobileOpen((value) => !value)}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
        <Link
          to="/"
          className="flex h-10 w-[84px] shrink-0 items-center justify-center"
          aria-label="Nexora, home"
        >
          <BrandLogo />
        </Link>
        <nav
          className="hidden items-center gap-7 lg:flex"
          aria-label="Store navigation"
        >
          {navLinks.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `text-sm font-medium transition-colors hover:text-ink-900 ${isActive ? 'text-primary-600' : 'text-ink-500'}`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto hidden min-w-0 max-w-sm flex-1 md:flex">
          {searchForm}
        </div>
        <div className="ml-auto flex items-center gap-1 md:ml-3">
          <Link
            className="relative hidden size-10 place-items-center rounded-full text-ink-500 transition-colors hover:bg-surface-2 hover:text-ink-900 sm:grid"
            to="/wishlist"
            aria-label={
              wishlist.data ? `Wishlist, ${wishlistCount} products` : 'Wishlist'
            }
          >
            <Heart className="size-5" />
            {wishlistCount > 0 ? <CountBadge count={wishlistCount} /> : null}
          </Link>
          <Link
            className="relative grid size-10 place-items-center rounded-full text-ink-500 transition-colors hover:bg-surface-2 hover:text-ink-900"
            to="/cart"
            aria-label={`Cart, ${cartCount} products`}
          >
            <ShoppingCart className="size-5" />
            {cartCount ? <CountBadge count={cartCount} /> : null}
          </Link>
          <Link
            className="ml-2 flex h-9 items-center gap-2 border-l border-line pl-3 text-sm font-medium text-ink-600 transition-colors hover:text-primary-600"
            to="/account"
          >
            <UserRound className="size-5" />
            <span className="hidden sm:inline">Account</span>
          </Link>
        </div>
      </div>
      {mobileOpen ? (
        <div className="border-t border-line bg-white px-4 pb-4 sm:px-6 lg:hidden">
          <div className="mx-auto w-full max-w-[1200px]">
            <div className="pt-3">{searchForm}</div>
            <nav className="mt-2 flex flex-col" aria-label="Mobile navigation">
              {[
                { to: '/products', label: 'Products' },
                { to: '/categories', label: 'Categories' },
                { to: '/wishlist', label: 'Wishlist' },
                { to: '/account', label: 'My account' },
              ].map(({ to, label }) => (
                <Link
                  key={to}
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className="border-b border-line py-3 text-sm font-medium text-ink-700 transition-colors last:border-0 hover:text-primary-600"
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      ) : null}
    </header>
  );
}

const footerColumns = [
  {
    title: 'Explore',
    links: [
      { to: '/products', label: 'Products' },
      { to: '/categories', label: 'Categories' },
      { to: '/account/orders', label: 'Orders' },
    ],
  },
  {
    title: 'Support',
    links: [
      { to: '/policies/shipping', label: 'Shipping' },
      { to: '/policies/returns', label: 'Returns' },
      { to: '/policies/privacy', label: 'Privacy' },
      { to: '/policies/terms', label: 'Terms' },
    ],
  },
];

function StoreFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1.2fr]">
        <div>
          <Link
            to="/"
            className="flex h-11 w-[96px] items-center"
            aria-label="Nexora, home"
          >
            <BrandLogo />
          </Link>
          <p className="mt-4 max-w-[260px] text-sm leading-relaxed text-ink-400">
            Thoughtful choices for everyday life.
          </p>
        </div>
        {footerColumns.map((column) => (
          <div key={column.title}>
            <strong className="text-sm font-semibold text-ink-900">
              {column.title}
            </strong>
            <div className="mt-4 flex flex-col items-start gap-2.5">
              {column.links.map((link) => (
                <Link
                  key={link.to}
                  className="text-sm text-ink-400 transition-colors hover:text-primary-600"
                  to={link.to}
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
        <div>
          <strong className="text-sm font-semibold text-ink-900">
            Here to help
          </strong>
          <p className="mt-4 text-sm text-ink-400">
            Monday – Saturday · 08:00 – 20:00
          </p>
          <a
            className="mt-2.5 inline-block text-sm font-medium text-primary-600 hover:underline"
            href="mailto:hello@nexora.vn"
          >
            hello@nexora.vn
          </a>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-ink-400 sm:px-6">
          <span>© 2026 Nexora. All rights reserved.</span>
          <span>Cash on delivery · payOS</span>
        </div>
      </div>
    </footer>
  );
}

export function StoreLayout() {
  return (
    <StoreFrame>
      <Outlet />
    </StoreFrame>
  );
}

export function StoreFrame({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink-800">
      <StoreHeader />
      <main className="flex-1">{children}</main>
      <StoreFooter />
      <ShoppingChatWidget key={user?.id ?? status} />
    </div>
  );
}
