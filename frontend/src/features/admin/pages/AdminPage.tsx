import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, LoaderCircle, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { checkAdminAccess } from '../../auth/services/password-reset-api';
import { storedAccessToken } from '../../auth/services/auth-api';
import { useAuth } from '../../auth/hooks/useAuth';
import { AdminDashboardPage } from './AdminDashboardPage.js';

export default function AdminPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const accessQuery = useQuery({
    queryKey: ['auth', 'admin-access'],
    queryFn: async () => {
      const token = storedAccessToken();
      if (!token)
        throw new Error('Your session has expired. Please sign in again.');
      return checkAdminAccess(token);
    },
    enabled: isAdmin,
    retry: false,
  });

  if (!isAdmin) {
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
  }

  return (
    <>
      <div className="px-4 pt-6 sm:px-6 lg:px-8">
        <div
          className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${
            accessQuery.isSuccess
              ? 'border-success-200 bg-success-100/60 text-success-700'
              : accessQuery.isError
                ? 'border-danger-200 bg-danger-100/60 text-danger-700'
                : 'border-line bg-surface text-ink-400'
          }`}
        >
          {accessQuery.isPending ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : accessQuery.isSuccess ? (
            <BadgeCheck className="size-4" />
          ) : (
            <ShieldCheck className="size-4" />
          )}
          <span>
            {accessQuery.isSuccess
              ? 'Admin access verified'
              : accessQuery.isError
                ? accessQuery.error.message
                : 'Verifying admin access...'}
          </span>
        </div>
      </div>
      <AdminDashboardPage />
    </>
  );
}
