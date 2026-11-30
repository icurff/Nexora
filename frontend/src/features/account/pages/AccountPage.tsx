import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import {
  ArrowRight,
  Check,
  ChevronRight,
  LogOut,
  MapPin,
  Package,
  Pencil,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  Link,
  Navigate,
  useNavigate,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { PasswordField } from '../../auth/components/FormField';
import { Notice } from '../../auth/components/Notice';
import { errorMessage, fieldError } from '../../auth/services/auth-api';
import { useAuth } from '../../auth/hooks/useAuth';
import { getMyProfile } from '../../auth/services/auth-api';
import { useAuthStore } from '../../../context/auth-store';
import { ApiError } from '../../../services/api-client';
import {
  useChangePassword,
  useLogout,
  useUpdateProfile,
} from '../../auth/hooks/useAuthMutations';
import { Button } from '@/components/ui/button';
import { PageBreadcrumbs } from '../../catalog/components/catalog-components.js';
import { OrdersPage } from '../../orders/pages/OrdersPage.js';
import { OrderDetailPage } from '../../orders/pages/OrderDetailPage.js';
import { AddressBook } from '../components/AddressBook';

type AccountSection = 'profile' | 'addresses' | 'orders' | 'security';

const inputClass =
  'h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-ink-800 outline-none transition-colors placeholder:text-ink-300 focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400';

export default function AccountPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const setAuthenticated = useAuthStore((state) => state.setAuthenticated);
  const setUnauthenticated = useAuthStore((state) => state.setUnauthenticated);
  const profileQuery = useQuery({
    queryKey: ['account', 'profile'],
    queryFn: getMyProfile,
    retry: false,
  });
  const changePasswordMutation = useChangePassword();
  const logoutMutation = useLogout();
  const profileMutation = useUpdateProfile();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { id: orderId } = useParams();
  const isOrdersPath = location.pathname.startsWith('/account/orders');
  const requestedSection = searchParams.get('section');
  const section: AccountSection =
    requestedSection === 'addresses' ||
    requestedSection === 'orders' ||
    requestedSection === 'security'
      ? requestedSection
      : 'profile';
  const activeSection = isOrdersPath ? 'orders' : section;
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [logoutError, setLogoutError] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);
  useEffect(() => {
    if (profileQuery.data) setAuthenticated(profileQuery.data);
    if (
      profileQuery.error instanceof ApiError &&
      profileQuery.error.status === 401
    ) {
      setUnauthenticated();
      queryClient.removeQueries({ queryKey: ['cart'] });
    }
  }, [
    profileQuery.data,
    profileQuery.error,
    queryClient,
    setAuthenticated,
    setUnauthenticated,
  ]);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }>();

  if (!user) return <Navigate to="/login" replace />;

  async function submitPassword(form: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) {
    try {
      await changePasswordMutation.mutateAsync(form);
      navigate('/login?passwordChanged=1', { replace: true });
    } catch {
      // The API error is rendered below.
    }
  }

  async function signOut() {
    setLogoutError('');
    try {
      await logoutMutation.mutateAsync();
      navigate('/login?loggedOut=1', { replace: true });
    } catch {
      setLogoutError('Unable to revoke your session. Please try again.');
    }
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileSaved(false);
    try {
      const updated = await profileMutation.mutateAsync({
        fullName,
        phone: phone.trim() || null,
      });
      setFullName(updated.fullName);
      setPhone(updated.phone ?? '');
      setProfileSaved(true);
    } catch {
      // The API error is shown beside the profile form.
    }
  }

  const menu: { id: AccountSection; label: string; icon: typeof UserRound }[] =
    [
      { id: 'profile', label: 'Personal information', icon: UserRound },
      { id: 'addresses', label: 'Address book', icon: MapPin },
      { id: 'orders', label: 'My orders', icon: Package },
      { id: 'security', label: 'Account security', icon: ShieldCheck },
    ];

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
      <PageBreadcrumbs
        items={[{ label: 'Home', to: '/' }, { label: 'My account' }]}
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
            YOUR ACCOUNT
          </span>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-ink-950">
            Hello, {user.fullName.split(' ').slice(-1)[0]}.
          </h1>
          <p className="mt-1.5 text-sm text-ink-400">
            Manage your details, orders, and account settings.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void signOut()}
          disabled={logoutMutation.isPending}
        >
          <LogOut size={15} />
          {logoutMutation.isPending ? 'Signing out...' : 'Sign out'}
        </Button>
      </div>
      {logoutError ? (
        <div className="mt-4">
          <Notice>{logoutError}</Notice>
        </div>
      ) : null}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="flex items-center gap-3 border-b border-line p-4">
            {user.avatarUrl ? (
              <img
                className="size-11 shrink-0 rounded-full object-cover"
                src={user.avatarUrl}
                alt={`Profile picture of ${user.fullName}`}
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-50 text-sm font-bold text-primary-700">
                {initials(fullName || user.fullName)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <strong className="block truncate text-sm font-semibold text-ink-900">
                {fullName || user.fullName}
              </strong>
              <small className="block truncate text-xs text-ink-400">
                {user.email}
              </small>
              <span className="mt-0.5 block text-xs font-medium text-primary-600">
                {user.role === 'ADMIN' ? 'Administrator' : 'Customer'}
              </span>
            </div>
          </div>
          <nav aria-label="Account navigation" className="flex flex-col py-1.5">
            {menu.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={`flex w-full items-center gap-3 px-4 py-3 text-sm font-medium transition-colors hover:bg-surface-2 hover:text-ink-900 ${
                  activeSection === id
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-ink-500'
                }`}
                onClick={() => {
                  navigate(
                    id === 'profile' ? '/account' : id === 'orders' ? '/account/orders' : `/account?section=${id}`,
                  );
                }}
              >
                <Icon size={17} />
                <span>{label}</span>
                <ChevronRight className="ml-auto size-4 text-ink-300" />
              </button>
            ))}
            {user.role === 'ADMIN' ? (
              <Link
                className="flex w-full items-center gap-3 px-4 py-3 text-sm font-medium text-primary-700 transition-colors hover:bg-primary-50"
                to="/admin"
              >
                <ShieldCheck size={17} />
                <span>Admin area</span>
                <ArrowRight className="ml-auto size-4 text-primary-300" />
              </Link>
            ) : null}
          </nav>
        </aside>
        <section className="min-w-0">
          {activeSection === 'profile' ? (
            <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4 border-b border-line pb-5">
                <div>
                  <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
                    YOUR PROFILE
                  </span>
                  <h2 className="mt-1.5 text-xl font-bold tracking-tight text-ink-950">
                    Personal information
                  </h2>
                  <p className="mt-1 text-sm text-ink-400">
                    Update your contact details.
                  </p>
                </div>
                {user ? (
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-400"
                  >
                    <Pencil className="size-4" />
                  </span>
                ) : null}
              </div>
              <form className="grid gap-4 pt-5 sm:grid-cols-2" onSubmit={saveProfile}>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium text-ink-700">
                    Full name
                  </span>
                  <input
                    className={inputClass}
                    value={fullName}
                    required
                    minLength={1}
                    maxLength={100}
                    disabled={profileMutation.isPending}
                    onChange={(event) => {
                      setFullName(event.target.value);
                    }}
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium text-ink-700">Email</span>
                  <input className={inputClass} value={user.email} disabled />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium text-ink-700">
                    Phone number
                  </span>
                  <input
                    className={inputClass}
                    value={phone}
                    maxLength={30}
                    disabled={profileMutation.isPending}
                    onChange={(event) => {
                      setPhone(event.target.value);
                    }}
                    placeholder="Enter phone number"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium text-ink-700">
                    Account created
                  </span>
                  <input
                    className={inputClass}
                    value={new Date(user.createdAt).toLocaleDateString(
                      'vi-VN',
                      { timeZone: 'Asia/Ho_Chi_Minh' },
                    )}
                    disabled
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 sm:col-span-2">
                  <span
                    aria-live="polite"
                    className="inline-flex items-center gap-1 text-xs text-success-600"
                  >
                    {profileSaved ? (
                      <>
                        <Check size={14} /> Changes saved.
                      </>
                    ) : null}
                  </span>
                  {user ? (
                    <Button
                      type="submit"
                      disabled={
                        profileMutation.isPending ||
                        fullName.trim().length === 0
                      }
                    >
                      {profileMutation.isPending ? 'Saving...' : 'Save changes'}{' '}
                      <ArrowRight size={15} />
                    </Button>
                  ) : null}
                </div>
                {profileMutation.error ? (
                  <div className="sm:col-span-2">
                    <Notice>
                      {errorMessage(
                        profileMutation.error,
                        'Unable to save your profile. Please try again.',
                      )}
                    </Notice>
                  </div>
                ) : null}
              </form>
            </div>
          ) : null}
          {activeSection === 'addresses' ? <AddressBook /> : null}
          {activeSection === 'orders' ? (
            orderId ? <OrderDetailPage key={orderId} id={orderId} /> : <OrdersPage />
          ) : null}
          {activeSection === 'security' ? (
            <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4 border-b border-line pb-5">
                <div>
                  <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
                    ACCOUNT SECURITY
                  </span>
                  <h2 className="mt-1.5 text-xl font-bold tracking-tight text-ink-950">
                    Security & sign-in
                  </h2>
                  <p className="mt-1 text-sm text-ink-400">
                    Keep your account safe and private.
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600"
                >
                  <ShieldCheck className="size-5" />
                </span>
              </div>
              <div className="grid gap-4 pt-5">
                {changePasswordMutation.error ? (
                  <Notice>
                    {errorMessage(
                      changePasswordMutation.error,
                      'Unable to change your password. Please try again.',
                    )}
                  </Notice>
                ) : null}
                <form
                  className="grid gap-4"
                  onSubmit={handleSubmit(submitPassword)}
                >
                  <PasswordField
                    label="Current password"
                    autoComplete="current-password"
                    {...register('currentPassword', {
                      required: 'Enter your current password.',
                    })}
                    error={
                      errors.currentPassword?.message ??
                      fieldError(
                        changePasswordMutation.error,
                        'currentPassword',
                      )
                    }
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <PasswordField
                      label="New password"
                      autoComplete="new-password"
                      {...register('newPassword', {
                        required: 'Enter a new password.',
                        minLength: {
                          value: 6,
                          message: 'Password must be at least 6 characters.',
                        },
                      })}
                      error={
                        errors.newPassword?.message ??
                        fieldError(changePasswordMutation.error, 'newPassword')
                      }
                    />
                    <PasswordField
                      label="Confirm new password"
                      autoComplete="new-password"
                      {...register('confirmPassword', {
                        required: 'Confirm new password.',
                        validate: (value, values) =>
                          value === values.newPassword ||
                          'Passwords do not match.',
                      })}
                      error={
                        errors.confirmPassword?.message ??
                        fieldError(
                          changePasswordMutation.error,
                          'confirmPassword',
                        )
                      }
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                    <span className="text-xs text-ink-400">
                      You will need to sign in again after changing your
                      password.
                    </span>
                    <Button
                      type="submit"
                      disabled={changePasswordMutation.isPending}
                    >
                      {changePasswordMutation.isPending
                        ? 'Updating...'
                        : 'Update password'}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
