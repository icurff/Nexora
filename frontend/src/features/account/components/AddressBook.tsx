import {
  useId,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { House, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAddresses } from '../hooks/useAddresses';
import { useAddressMutations } from '../hooks/useAddresses';
import type { UserAddress } from '../services/address-api';
import { Notice } from '../../auth/components/Notice';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

const LOCATION_URL =
  'https://raw.githubusercontent.com/thanglequoc/vietnamese-provinces-database/master/json/vn_only_simplified_json_generated_data_vn_units.json';
type Ward = { Code: string; FullName: string; ProvinceCode: string };
type Province = { Code: string; FullName: string; Wards: Ward[] };
type LocationOption = { code: string; label: string };
type AddressForm = {
  recipientName: string;
  recipientPhone: string;
  provinceName: string;
  wardName: string;
  addressLine: string;
  isDefault: boolean;
};

const emptyForm: AddressForm = {
  recipientName: '',
  recipientPhone: '',
  provinceName: '',
  wardName: '',
  addressLine: '',
  isDefault: false,
};

const inputClass =
  'h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-ink-800 outline-none transition-colors placeholder:text-ink-300 focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400';

const retryButtonClass =
  'font-semibold underline underline-offset-2 hover:text-primary-700';

function normalize(value: string) {
  return value
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

async function getProvinces(signal: AbortSignal): Promise<Province[]> {
  const response = await fetch(LOCATION_URL, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('Unable to load locations.');
  const value: unknown = await response.json();
  const isProvince = (item: unknown): item is Province => {
    if (!item || typeof item !== 'object') return false;
    const province = item as Partial<Province>;
    return (
      typeof province.Code === 'string' &&
      typeof province.FullName === 'string' &&
      Array.isArray(province.Wards) &&
      province.Wards.every((value: unknown) => {
        if (!value || typeof value !== 'object') return false;
        const ward = value as Partial<Ward>;
        return (
          typeof ward.Code === 'string' &&
          typeof ward.FullName === 'string' &&
          ward.ProvinceCode === province.Code
        );
      })
    );
  };
  if (!Array.isArray(value) || !value.every(isProvince))
    throw new Error('Location data is in an invalid format.');
  return value as Province[];
}

function LocationSelect({
  value,
  options,
  placeholder,
  disabled = false,
  onChange,
}: {
  value: string;
  options: LocationOption[];
  placeholder: string;
  disabled?: boolean;
  onChange: (code: string) => void;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const selected = options.find((option) => option.code === value);
  const matches = useMemo(() => {
    const query = normalize(search.trim());
    return query
      ? options.filter((option) => normalize(option.label).includes(query))
      : options;
  }, [options, search]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, matches.length - 1));
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    }
    if (event.key === 'Enter' && open && matches[active]) {
      event.preventDefault();
      onChange(matches[active].code);
      setSearch('');
      setOpen(false);
    }
    if (event.key === 'Escape') {
      setSearch('');
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <input
        role="combobox"
        aria-label={placeholder}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={
          open && matches[active]
            ? `${listId}-${matches[active].code}`
            : undefined
        }
        disabled={disabled}
        placeholder={disabled ? 'Select a province or city first' : placeholder}
        value={open ? search : (selected?.label ?? '')}
        onFocus={() => {
          setSearch('');
          setOpen(true);
        }}
        onChange={(event) => {
          setSearch(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        className={inputClass}
      />
      {open && !disabled ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1.5 max-h-60 w-full overflow-y-auto rounded-md border border-line bg-white py-1 shadow-md"
        >
          {matches.length ? (
            matches.map((option, index) => (
              <li
                id={`${listId}-${option.code}`}
                role="option"
                aria-selected={option.code === value}
                key={option.code}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => {
                  onChange(option.code);
                  setSearch('');
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left text-sm ${
                  active === index
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-ink-700 hover:bg-surface-2'
                }`}
              >
                {option.label}
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-sm text-ink-400">No results found</li>
          )}
        </ul>
      ) : null}
    </div>
  );
}

function AddressEditor({
  address,
  provinces,
  loadingLocations,
  locationError,
  retryLocations,
  onCancel,
  onSave,
  saving,
}: {
  address: UserAddress | null;
  provinces: Province[];
  loadingLocations: boolean;
  locationError: string;
  retryLocations: () => void;
  onCancel: () => void;
  onSave: (form: AddressForm) => Promise<void>;
  saving: boolean;
}) {
  const [form, setForm] = useState<AddressForm>(() =>
    address
      ? {
          recipientName: address.recipientName,
          recipientPhone: address.recipientPhone,
          provinceName: address.provinceName,
          wardName: address.wardName,
          addressLine: address.addressLine,
          isDefault: address.isDefault,
        }
      : emptyForm,
  );
  const [formError, setFormError] = useState('');
  const [provinceCode, setProvinceCode] = useState(
    () =>
      provinces.find((item) => item.FullName === address?.provinceName)?.Code ??
      '',
  );
  const provinceOptions = useMemo(
    () =>
      provinces.map(({ Code, FullName }) => ({ code: Code, label: FullName })),
    [provinces],
  );
  const wardOptions = useMemo(
    () =>
      (provinces.find(({ Code }) => Code === provinceCode)?.Wards ?? []).map(
        ({ Code, FullName }) => ({ code: Code, label: FullName }),
      ),
    [provinces, provinceCode],
  );
  const wardCode =
    wardOptions.find(({ label }) => label === form.wardName)?.code ?? '';
  const locationMismatch = Boolean(
    address &&
    !loadingLocations &&
    !locationError &&
    (!provinceCode || !wardCode),
  );

  function set<K extends keyof AddressForm>(key: K, value: AddressForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    if (locationError || loadingLocations) {
      setFormError('Wait for provinces and wards to load before saving.');
      return;
    }
    if (!provinceCode || !wardCode) {
      setFormError('Select a province or city and a ward from the lists.');
      return;
    }
    try {
      await onSave(form);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Unable to save the address. Please try again.',
      );
    }
  }

  return (
    <form
      className="grid max-w-[520px] gap-4 pt-5"
      onSubmit={(event) => void submit(event)}
    >
      <h3 className="text-base font-semibold text-ink-900">
        {address ? 'Edit address' : 'Add a new address'}
      </h3>
      {locationError ? (
        <Notice>
          {locationError}{' '}
          <button type="button" className={retryButtonClass} onClick={retryLocations}>
            Try again
          </button>
        </Notice>
      ) : null}
      {loadingLocations ? (
        <p role="status" className="text-sm text-ink-400">
          Loading provinces and wards…
        </p>
      ) : null}
      {locationMismatch ? (
        <Notice>
          The saved location is no longer available. Please select it again.
        </Notice>
      ) : null}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-700">Recipient</span>
        <input
          className={inputClass}
          required
          maxLength={100}
          autoComplete="name"
          value={form.recipientName}
          onChange={(event) => set('recipientName', event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-700">Phone number</span>
        <input
          className={inputClass}
          required
          maxLength={16}
          type="tel"
          autoComplete="tel"
          value={form.recipientPhone}
          onChange={(event) => set('recipientPhone', event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-700">
          Province or city
        </span>
        <LocationSelect
          value={provinceCode}
          options={provinceOptions}
          placeholder="Search provinces or cities"
          disabled={loadingLocations || Boolean(locationError)}
          onChange={(code) => {
            setProvinceCode(code);
            set(
              'provinceName',
              provinces.find(({ Code }) => Code === code)?.FullName ?? '',
            );
            set('wardName', '');
          }}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-700">
          Ward or commune
        </span>
        <LocationSelect
          value={wardCode}
          options={wardOptions}
          placeholder="Search wards or communes"
          disabled={!provinceCode || loadingLocations || Boolean(locationError)}
          onChange={(code) =>
            set(
              'wardName',
              wardOptions.find((ward) => ward.code === code)?.label ?? '',
            )
          }
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-700">Street address</span>
        <input
          className={inputClass}
          required
          maxLength={300}
          autoComplete="street-address"
          placeholder="House number, street, apartment…"
          value={form.addressLine}
          onChange={(event) => set('addressLine', event.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
        <input
          type="checkbox"
          className="size-4 accent-primary-600"
          checked={form.isDefault}
          onChange={(event) => set('isDefault', event.target.checked)}
        />
        Set as default address
      </label>
      {formError ? (
        <p
          role="alert"
          className="rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
        >
          {formError}
        </p>
      ) : null}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={saving || loadingLocations || Boolean(locationError)}>
          {saving ? 'Saving…' : 'Save address'}
        </Button>
      </div>
    </form>
  );
}

export function AddressBook() {
  const addressesQuery = useAddresses();
  const mutations = useAddressMutations();
  const [editing, setEditing] = useState<UserAddress | null | undefined>(
    undefined,
  );
  const locations = useQuery({
    queryKey: ['locations', 'vn-only-units'],
    queryFn: ({ signal }) => getProvinces(signal),
    enabled: editing !== undefined,
    staleTime: Infinity,
  });
  const [pageError, setPageError] = useState('');
  const addresses = addressesQuery.data ?? [];

  async function save(form: AddressForm) {
    const input = { ...form };
    if (editing) await mutations.update.mutateAsync({ id: editing.id, input });
    else await mutations.create.mutateAsync(input);
    setEditing(undefined);
    setPageError('');
  }

  async function remove(address: UserAddress) {
    if (!window.confirm(`Delete address for ${address.recipientName}?`)) return;
    setPageError('');
    try {
      await mutations.remove.mutateAsync(address.id);
    } catch {
      setPageError('Unable to delete the address. Please try again.');
    }
  }

  async function setDefault(address: UserAddress) {
    setPageError('');
    try {
      await mutations.setDefault.mutateAsync(address.id);
    } catch {
      setPageError('Unable to change the default address. Please try again.');
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div>
          <span className="text-xs font-bold tracking-[0.14em] text-primary-600 uppercase">
            FASTER CHECKOUT
          </span>
          <h2 className="mt-1.5 text-xl font-bold tracking-tight text-ink-950">
            Address book
          </h2>
          <p className="mt-1 text-sm text-ink-400">
            Manage your delivery addresses.
          </p>
        </div>
        {editing === undefined ? (
          <Button size="sm" onClick={() => setEditing(null)}>
            <Plus size={15} /> Add address
          </Button>
        ) : null}
      </div>
      {pageError ? (
        <div className="pt-5">
          <Notice>{pageError}</Notice>
        </div>
      ) : null}
      {editing !== undefined ? (
        <AddressEditor
          key={`${editing?.id ?? 'new'}-${locations.data ? 'ready' : 'loading'}`}
          address={editing}
          provinces={locations.data ?? []}
          loadingLocations={locations.isFetching}
          locationError={
            locations.isError
              ? 'Unable to load locations from GitHub.'
              : ''
          }
          retryLocations={() => void locations.refetch()}
          onCancel={() => setEditing(undefined)}
          onSave={save}
          saving={mutations.create.isPending || mutations.update.isPending}
        />
      ) : null}
      {addressesQuery.isLoading ? (
        <p role="status" className="pt-5 text-sm text-ink-400">
          Loading address book…
        </p>
      ) : null}
      {addressesQuery.isError ? (
        <div className="pt-5">
          <Notice>
            Unable to load the address book.{' '}
            <button
              className={retryButtonClass}
              onClick={() => void addressesQuery.refetch()}
            >
              Try again
            </button>
          </Notice>
        </div>
      ) : null}
      {!addressesQuery.isLoading &&
      addressesQuery.isSuccess &&
      addresses.length === 0 &&
      editing === undefined ? (
        <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-ink-400">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-ink-400">
            <MapPin className="size-6" strokeWidth={1.5} />
          </span>
          <p>You have no saved delivery addresses.</p>
          <Button size="sm" onClick={() => setEditing(null)}>
            <Plus size={15} /> Add address
          </Button>
        </div>
      ) : null}
      {addresses.length ? (
        <div className="grid gap-4 pt-5 sm:grid-cols-2">
          {addresses.map((address) => (
            <article
              className={`rounded-lg border p-4 ${
                address.isDefault
                  ? 'border-primary-200 bg-primary-50/40'
                  : 'border-line bg-surface-2/50'
              }`}
              key={address.id}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-500">
                  {address.isDefault ? (
                    <House size={16} />
                  ) : (
                    <MapPin size={16} />
                  )}
                  {address.isDefault ? 'Delivery address' : 'Other address'}
                </span>
                {address.isDefault ? (
                  <Badge className="border-0 bg-primary-100 text-primary-700">
                    DEFAULT
                  </Badge>
                ) : null}
              </div>
              <strong className="mt-3 block text-sm font-semibold text-ink-900">
                {address.recipientName}
              </strong>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">
                {address.recipientPhone}
                <br />
                {address.addressLine}
                <br />
                {address.wardName}, {address.provinceName}
              </p>
              <div className="mt-3 flex gap-3 border-t border-line pt-3">
                <button
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-500 transition-colors hover:text-primary-600 disabled:opacity-50"
                  onClick={() => {
                    setPageError('');
                    setEditing(address);
                  }}
                >
                  <Pencil size={13} /> Edit
                </button>
                <button
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-500 transition-colors hover:text-danger-600 disabled:opacity-50"
                  disabled={mutations.remove.isPending}
                  onClick={() => void remove(address)}
                >
                  <Trash2 size={13} /> Delete
                </button>
                {!address.isDefault ? (
                  <button
                    className="inline-flex items-center gap-1 text-xs font-medium text-ink-500 transition-colors hover:text-primary-600 disabled:opacity-50"
                    disabled={mutations.setDefault.isPending}
                    onClick={() => void setDefault(address)}
                  >
                    Set as default
                  </button>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function CheckoutAddressPicker({
  value,
  onChange,
}: { value?: string; onChange?: (id: string) => void } = {}) {
  const query = useAddresses();
  const addresses = query.data ?? [];
  const [selected, setSelected] = useState('');
  const selectedId =
    value ??
    (selected && addresses.some(({ id }) => id === selected)
      ? selected
      : (addresses.find(({ isDefault }) => isDefault)?.id ??
        addresses[0]?.id ??
        ''));

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-50 text-xs font-bold text-primary-700"
        >
          1
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-ink-900">
            Delivery address
          </h2>
          <p className="mt-0.5 text-xs text-ink-400">
            Choose the address for your order.
          </p>
        </div>
        <Link
          className="shrink-0 text-sm font-semibold text-primary-600 transition-colors hover:underline"
          to="/account?section=addresses"
        >
          Manage
        </Link>
      </div>
      {query.isLoading ? (
        <p role="status" className="mt-4 text-sm text-ink-400">
          Loading addresses…
        </p>
      ) : null}
      {query.isError ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
        >
          Unable to load addresses.{' '}
          <button
            className={retryButtonClass}
            onClick={() => void query.refetch()}
          >
            Try again
          </button>
        </p>
      ) : null}
      {query.isSuccess && addresses.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-line-strong bg-surface-2/50 px-4 py-6 text-center">
          <p className="text-sm text-ink-500">
            You have no saved delivery addresses.
          </p>
          <Button asChild variant="secondary" size="sm" className="mt-3">
            <Link to="/account?section=addresses">Add address</Link>
          </Button>
        </div>
      ) : null}
      {addresses.length ? (
        <div className="mt-4 flex flex-col gap-3">
          {addresses.map((address) => (
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                selectedId === address.id
                  ? 'border-primary-600 bg-primary-50/50 ring-2 ring-primary-100'
                  : 'border-line-strong bg-white hover:border-primary-200'
              }`}
              key={address.id}
            >
              <input
                type="radio"
                name="checkout-address"
                value={address.id}
                checked={selectedId === address.id}
                onChange={() => {
                  setSelected(address.id);
                  onChange?.(address.id);
                }}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full border-2 ${
                  selectedId === address.id
                    ? 'border-primary-600'
                    : 'border-line-strong'
                }`}
              >
                {selectedId === address.id ? (
                  <span className="size-2.5 rounded-full bg-primary-600" />
                ) : null}
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-ink-900">
                  {address.recipientName} · {address.recipientPhone}
                  {address.isDefault ? (
                    <span className="rounded bg-primary-100 px-1.5 py-0.5 text-[10px] font-bold text-primary-700 uppercase">
                      Default
                    </span>
                  ) : null}
                </span>
                <small className="mt-1 block text-xs text-ink-500">
                  {address.addressLine}, {address.wardName},{' '}
                  {address.provinceName}
                </small>
              </span>
            </label>
          ))}
        </div>
      ) : null}
    </section>
  );
}
