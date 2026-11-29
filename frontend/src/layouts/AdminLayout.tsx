import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Boxes,
  ShoppingBag,
  ShieldCheck,
  Star,
  Store,
  Tags,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../features/auth/hooks/useAuth';
import { useLogout } from '../features/auth/hooks/useAuthMutations';
import { BrandLogo } from '../components/BrandLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const links = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/products', label: 'Products', icon: Package },
  { to: '/admin/inventory', label: 'Inventory', icon: Boxes },
  { to: '/admin/categories', label: 'Categories', icon: Tags },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/admin/reviews', label: 'Reviews', icon: Star },
  { to: '/admin/users', label: 'Customers', icon: Users },
];

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors hover:bg-surface-2 hover:text-ink-900 ${
    isActive ? 'bg-primary-50 text-primary-700' : 'text-ink-500'
  }`;

export function AdminLayout() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const logout = useLogout();
  const location = useLocation();
  const current =
    links.find((item) => item.to === location.pathname) ??
    links.find(
      (item) => item.to !== '/admin' && location.pathname.startsWith(item.to),
    ) ??
    links[0];
  if (user?.role !== 'ADMIN')
    return (
      <main className="grid min-h-screen place-items-center bg-paper px-4 text-ink-800">
        <div className="text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary-50 text-primary-600">
            <ShieldCheck className="size-7" />
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink-950">
            Access denied
          </h1>
          <p className="mt-2 text-sm text-ink-400">
            Your account does not have the ADMIN role.
          </p>
          <Link
            to="/account"
            className="mt-4 inline-flex text-sm font-medium text-primary-600 hover:underline"
          >
            Back to account
          </Link>
        </div>
      </main>
    );
  return (
    <div className="min-h-screen bg-paper text-ink-800">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-line bg-white/90 px-4 backdrop-blur-md sm:px-6">
        <Button
          variant="ghost"
          size="icon-sm"
          className="lg:hidden"
          aria-label="Open menu"
          onClick={() => setOpen(!open)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </Button>
        <NavLink to="/admin" className="flex shrink-0 items-center gap-2.5">
          <BrandLogo className="h-9 w-auto" />
          <Badge variant="secondary">ADMIN</Badge>
        </NavLink>
        <div className="hidden items-center gap-2 text-sm text-ink-400 md:flex">
          <span>Admin workspace</span>
          <ChevronRight size={14} />
          <strong className="font-medium text-ink-700">{current.label}</strong>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="size-2 rounded-full bg-success-600" />
          <span className="hidden text-sm text-ink-500 sm:block">
            {user?.fullName ?? 'Minh Anh'}
          </span>
          <span className="grid size-8 place-items-center rounded-full bg-primary-50 text-xs font-bold text-primary-700">
            {(user?.fullName ?? 'MA')
              .split(' ')
              .slice(-2)
              .map((x) => x[0])
              .join('')}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Sign out"
            onClick={() => void logout.mutateAsync()}
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </header>
      <div className="flex">
        {open ? (
          <div
            className="fixed inset-0 z-40 bg-ink-950/40 lg:hidden"
            onClick={() => setOpen(false)}
          />
        ) : null}
        <aside
          className={`fixed inset-y-0 left-0 z-50 flex h-full w-64 shrink-0 flex-col border-r border-line bg-white transition-transform lg:static lg:z-auto lg:translate-x-0 ${
            open ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="px-4 pt-5 pb-2 text-[10px] font-bold tracking-[0.14em] text-ink-300 uppercase">
            MAIN MENU
          </div>
          <nav className="flex flex-col gap-0.5 px-2">
            {links.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                end={end}
                to={to}
                onClick={() => setOpen(false)}
                className={navLinkClass}
              >
                <Icon className="size-[18px]" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto border-t border-line p-3">
            <NavLink to="/" className={navLinkClass}>
              <Store className="size-4" /> Back to store
            </NavLink>
            <div className="flex justify-between px-3 py-2 text-[10px] font-bold tracking-[0.12em] text-ink-300 uppercase">
              NEXORA ADMIN <span>v1.0.0</span>
            </div>
          </div>
        </aside>
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
