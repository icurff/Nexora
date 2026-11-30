import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CircleAlert,
  LoaderCircle,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import {
  getAdminCategories,
  type Category,
} from '../services/admin-categories-api.js';
import {
  addAdminImages,
  addAdminVariant,
  createAdminProduct,
  deleteAdminImage,
  deleteAdminVariant,
  getAdminProduct,
  getAdminProducts,
  productErrorMessage,
  setAdminProductStock,
  updateAdminImage,
  updateAdminProduct,
  updateAdminVariant,
  uploadAdminImage,
  type AdminProduct,
  type ProductOptionConfig,
  type VariantInput,
} from '../services/admin-products-api.js';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

type VariantDraft = {
  id?: string;
  options: Record<string, string>;
  priceVnd: string;
  onHand: string;
  deleted?: boolean;
};
type ImageDraft = {
  id?: string;
  imageAssetId: string;
  variantId: string;
  altText: string;
  sortOrder: string;
  isPrimary: boolean;
  contentType: string;
  url?: string;
  deleted?: boolean;
};
const EMPTY_CATEGORIES: Category[] = [];
function tree(
  items: Category[],
  parentId: string | null = null,
  depth = 0,
): Array<{ item: Category; depth: number }> {
  return items
    .filter((item) => item.parentId === parentId)
    .flatMap((item) => [{ item, depth }, ...tree(items, item.id, depth + 1)]);
}
function toDraft(product: AdminProduct): {
  name: string;
  description: string;
  categoryId: string;
  status: 'ACTIVE' | 'INACTIVE';
  optionConfig: ProductOptionConfig;
  variants: VariantDraft[];
  images: ImageDraft[];
} {
  return {
    name: product.name,
    description: product.description,
    categoryId: product.categoryId,
    status: product.status,
    optionConfig: product.optionConfig,
    variants: product.variants.map((v) => ({
      id: v.id,
      options: v.options,
      priceVnd: v.priceVnd,
      onHand: '0',
    })),
    images: product.images.map((i) => ({
      id: i.id,
      imageAssetId: i.imageAssetId,
      variantId: i.variantId ?? '',
      altText: i.altText,
      sortOrder: String(i.sortOrder),
      isPrimary: i.isPrimary,
      contentType: i.contentType,
      url: i.url,
    })),
  };
}

const inputClass =
  'h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-ink-800 outline-none transition-colors placeholder:text-ink-300 focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400';
const labelClass = 'flex flex-col gap-1.5 text-sm font-medium text-ink-700';
const statusPill: Record<string, string> = {
  ACTIVE: 'bg-success-100 text-success-700',
  INACTIVE: 'bg-surface-3 text-ink-600',
};
const errorNotice =
  'rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700';
const successNotice =
  'rounded-md border border-success-200 bg-success-100/60 px-3.5 py-2.5 text-sm text-success-700';

export function AdminProductsPage() {
  const { id } = useParams();
  return <AdminProductsContent key={id ?? 'list'} />;
}

function AdminProductsContent() {
  const { id } = useParams();
  const isNew = id === 'new';
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [optionConfig, setOptionConfig] = useState<ProductOptionConfig>({
    options: [],
  });
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [images, setImages] = useState<ImageDraft[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [assetError, setAssetError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dirty, setDirty] = useState(false);
  const [directPrice, setDirectPrice] = useState('');
  const [directStock, setDirectStock] = useState('0');
  const page = Math.max(1, Number(params.get('page') || 1));
  const listQuery = useQuery({
    queryKey: ['admin', 'products', params.toString()],
    queryFn: () => getAdminProducts(new URLSearchParams(params)),
    enabled: !id,
    retry: false,
  });
  const productQuery = useQuery({
    queryKey: ['admin', 'product', id],
    queryFn: () => getAdminProduct(id!),
    enabled: Boolean(id && !isNew),
    retry: false,
  });
  const categoryQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: getAdminCategories,
    retry: false,
  });
  const categories = categoryQuery.data ?? EMPTY_CATEGORIES;
  const flatCategories = useMemo(() => tree(categories), [categories]);
  const product = productQuery.data;

  // Hydrate the editable form after the product query resolves.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (product && !dirty) {
      const draft = toDraft(product);
      setName(draft.name);
      setDescription(draft.description);
      setCategoryId(draft.categoryId);
      setStatus(draft.status);
      setOptionConfig(draft.optionConfig);
      setVariants(draft.variants);
      setImages(draft.images);
      setDirectPrice(product.priceVnd ?? '');
      setDirectStock(String(product.onHand));
    }
  }, [product, dirty]);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!dirty) return;
    const listener = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', listener);
    return () => window.removeEventListener('beforeunload', listener);
  }, [dirty]);
  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error('Enter a product name.');
      if (!description.trim()) throw new Error('Enter a product description.');
      if (!categoryId) throw new Error('Select a category.');
      if (
        optionConfig.options.length > 5 ||
        optionConfig.options.some(
          (option) =>
            !/^[a-z][a-z0-9_]{0,31}$/.test(option.code) || !option.label.trim(),
        ) ||
        new Set(optionConfig.options.map((option) => option.code)).size !==
          optionConfig.options.length
      )
        throw new Error(
          'Check the codes and labels for the product SKU options.',
        );
      const activeVariants = variants.filter((v) => !v.deleted);
      if (
        activeVariants.some(
          (v) =>
            !v.priceVnd ||
            !Number.isSafeInteger(Number(v.priceVnd)) ||
            Number(v.priceVnd) <= 0,
        )
      )
        throw new Error('Check the price for each SKU.');
      if (
        activeVariants.some(
          (v) =>
            !Number.isSafeInteger(Number(v.onHand)) ||
            Number(v.onHand) < 0 ||
            Number(v.onHand) > 2_147_483_647,
        )
      )
        throw new Error('Check initial stock for each SKU.');
      if (
        !activeVariants.length &&
        (!directPrice ||
          !Number.isSafeInteger(Number(directPrice)) ||
          Number(directPrice) <= 0)
      )
        throw new Error('Enter a price for the product without SKUs.');
      if (
        !Number.isSafeInteger(Number(directStock)) ||
        Number(directStock) < 0 ||
        Number(directStock) > 2_147_483_647
      )
        throw new Error('Check product stock.');
      if (
        !images.some(
          (i) =>
            !i.deleted && i.isPrimary && i.contentType.startsWith('image/'),
        )
      )
        throw new Error('Choose a primary product image.');
      if (isNew) {
        const result = await createAdminProduct({
          name: name.trim(),
          description: description.trim(),
          categoryId,
          ...(!activeVariants.length
            ? { priceVnd: Number(directPrice), onHand: Number(directStock) }
            : {}),
          optionConfig,
          variants: activeVariants.map((v) => ({
            options: v.options,
            priceVnd: Number(v.priceVnd),
            onHand: Number(v.onHand),
          })),
          images: images
            .filter((i) => !i.deleted)
            .map((i) => ({
              imageAssetId: i.imageAssetId.trim(),
              ...(i.variantId ? { variantId: i.variantId } : {}),
              altText: i.altText,
              sortOrder: Number(i.sortOrder),
              isPrimary: i.isPrimary,
            })),
        });
        return result;
      }
      await updateAdminProduct(id!, {
        name: name.trim(),
        description: description.trim(),
        categoryId,
        status,
        ...(!activeVariants.length ? { priceVnd: Number(directPrice) } : {}),
      });
      if (
        product?.variants.length === 0 &&
        activeVariants.length > 0 &&
        Number(directStock) !== product.onHand
      )
        await setAdminProductStock(id!, Number(directStock));
      const saved = new Set<string>();
      for (const variant of variants) {
        if (variant.deleted && variant.id) {
          await deleteAdminVariant(variant.id);
          continue;
        }
        if (variant.deleted) continue;
        const payload: Partial<VariantInput> = {
          priceVnd: Number(variant.priceVnd),
        };
        const result = variant.id
          ? await updateAdminVariant(variant.id, payload)
          : await addAdminVariant(id!, {
              options: variant.options,
              priceVnd: Number(variant.priceVnd),
              onHand: Number(variant.onHand),
            });
        if (variant.id) saved.add(variant.id);
        else {
          const match = result.variants.at(-1);
          if (match) saved.add(match.id);
        }
      }
      const added = images.filter((i) => !i.deleted && !i.id);
      if (added.length)
        await addAdminImages(
          id!,
          added.map((i) => ({
            imageAssetId: i.imageAssetId.trim(),
            ...(i.variantId ? { variantId: i.variantId } : {}),
            altText: i.altText,
            sortOrder: Number(i.sortOrder),
            isPrimary: false,
          })),
        );
      const currentPrimary = images.find((i) => !i.deleted && i.isPrimary);
      // Switch the primary image first so an ACTIVE product never temporarily has none.
      if (currentPrimary?.id)
        await updateAdminImage(id!, currentPrimary.id, {
          altText: currentPrimary.altText,
          sortOrder: Number(currentPrimary.sortOrder),
          isPrimary: true,
        });
      const refreshed = await getAdminProduct(id!);
      const newPrimary =
        currentPrimary && !currentPrimary.id
          ? refreshed.images.find(
              (i) => i.imageAssetId === currentPrimary.imageAssetId,
            )
          : undefined;
      if (newPrimary)
        await updateAdminImage(id!, newPrimary.id, { isPrimary: true });
      for (const image of images) {
        if (image.deleted && image.id) {
          await deleteAdminImage(id!, image.id);
          continue;
        }
        if (image.deleted || !image.id || image.id === currentPrimary?.id)
          continue;
        await updateAdminImage(id!, image.id, {
          altText: image.altText,
          sortOrder: Number(image.sortOrder),
          isPrimary: false,
        });
      }
      if (!activeVariants.length && Number(directStock) !== product?.onHand)
        await setAdminProductStock(id!, Number(directStock));
      return getAdminProduct(id!);
    },
    onSuccess: async (result) => {
      setDirty(false);
      setError('');
      setSuccess('Product saved.');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin', 'products'] }),
        client.invalidateQueries({ queryKey: ['admin', 'product', id] }),
      ]);
      if (isNew)
        navigate(`/admin/products/${result.id}/edit`, { replace: true });
    },
    onError: (e) => {
      setError(
        e instanceof Error && !(e as { status?: number }).status
          ? e.message
          : productErrorMessage(e),
      );
      setSuccess('');
    },
  });

  if (!id) {
    const category = params.get('categoryId') ?? '';
    const filterStatus = params.get('status') ?? '';
    return (
      <section className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
              Product
            </h1>
            <p className="mt-1 text-sm text-ink-400">
              Search, filter, and manage products and their SKUs.
            </p>
          </div>
          <Button asChild>
            <Link to="/admin/products/new">
              <Plus /> Create product
            </Link>
          </Button>
        </div>
        <form
          className="mt-4 grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[minmax(200px,1.6fr)_minmax(160px,1fr)_minmax(140px,0.8fr)_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            const next = new URLSearchParams(params);
            const searchText = String(
              new FormData(event.currentTarget).get('q') ?? '',
            ).trim();
            next.set('page', '1');
            if (searchText) next.set('q', searchText);
            else next.delete('q');
            setParams(next);
          }}
        >
          <label className={labelClass}>
            Search product names
            <input
              defaultValue={params.get('q') ?? ''}
              key={params.get('q') ?? ''}
              name="q"
              placeholder="Product name"
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            Category
            <select
              value={category}
              onChange={(e) => {
                const next = new URLSearchParams(params);
                if (e.target.value) next.set('categoryId', e.target.value);
                else next.delete('categoryId');
                next.set('page', '1');
                setParams(next);
              }}
              className={inputClass}
            >
              <option value="">All categories</option>
              {flatCategories.map(({ item, depth }) => (
                <option key={item.id} value={item.id}>
                  {'　'.repeat(depth)}
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Status
            <select
              value={filterStatus}
              onChange={(e) => {
                const next = new URLSearchParams(params);
                if (e.target.value) next.set('status', e.target.value);
                else next.delete('status');
                next.set('page', '1');
                setParams(next);
              }}
              className={inputClass}
            >
              <option value="">All</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </label>
          <Button variant="secondary" type="submit">
            Search
          </Button>
        </form>
        {listQuery.isLoading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-ink-400">
            <LoaderCircle className="size-4 animate-spin" /> Loading products…
          </div>
        ) : listQuery.isError ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p role="alert" className={errorNotice}>
              <CircleAlert className="mr-2 inline size-4 -translate-y-px" />
              {productErrorMessage(listQuery.error)}
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void listQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead className="bg-surface-2 text-left">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      Product
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      Category
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      SKU
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      Starting price
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold whitespace-nowrap tracking-wide text-ink-400 uppercase">
                      Status
                    </th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {listQuery.data?.items.map((item) => (
                    <tr key={item.id} className="hover:bg-surface-2/60">
                      <td className="border-t border-line px-4 py-3.5 align-middle">
                        <Link
                          to={`/admin/products/${item.id}/edit`}
                          className="flex flex-col gap-0.5 hover:underline"
                        >
                          <strong className="font-semibold text-ink-900">
                            {item.name}
                          </strong>
                          <small className="line-clamp-1 text-xs text-ink-400">
                            {item.description.slice(0, 90)}
                          </small>
                        </Link>
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600">
                        {item.category.name}
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600 tabular-nums">
                        {item.variants.length}
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle text-ink-600 tabular-nums">
                        {item.variants.length
                          ? `${new Intl.NumberFormat('vi-VN').format(Math.min(...item.variants.map((v) => Number(v.priceVnd))))} ₫`
                          : '—'}
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusPill[item.status] ?? 'bg-surface-3 text-ink-600'}`}
                        >
                          {item.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="border-t border-line px-4 py-3.5 align-middle">
                        <Link
                          className="text-sm font-medium text-primary-600 hover:underline"
                          to={`/admin/products/${item.id}/edit`}
                        >
                          Edit
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!listQuery.data?.items.length ? (
                <div className="px-4 py-10 text-center text-sm text-ink-400">
                  No matching products.
                </div>
              ) : null}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-400">
              <span>
                {listQuery.data?.total ?? 0} products · Page {page} /{' '}
                {Math.max(1, listQuery.data?.totalPages ?? 1)}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => {
                    const next = new URLSearchParams(params);
                    next.set('page', String(page - 1));
                    setParams(next);
                  }}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= (listQuery.data?.totalPages ?? 1)}
                  onClick={() => {
                    const next = new URLSearchParams(params);
                    next.set('page', String(page + 1));
                    setParams(next);
                  }}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </section>
    );
  }

  if (!isNew && (productQuery.isLoading || categoryQuery.isLoading))
    return (
      <div className="flex items-center gap-2 px-4 py-8 text-sm text-ink-400 sm:px-6 lg:px-8">
        <LoaderCircle className="size-4 animate-spin" /> Loading form…
      </div>
    );
  if (!isNew && productQuery.isError)
    return (
      <div className="px-4 py-8 sm:px-6 lg:px-8">
        <p role="alert" className={errorNotice}>
          {productErrorMessage(productQuery.error)}
        </p>
        <Link
          to="/admin/products"
          className="mt-3 inline-flex text-sm font-medium text-primary-600 hover:underline"
        >
          Back to products
        </Link>
      </div>
    );
  const updateVariant = (index: number, patch: Partial<VariantDraft>) => {
    setVariants((current) =>
      current.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    );
    setDirty(true);
  };
  const addVariantRow = () => {
    setVariants((current) => [
      ...current,
      {
        options: Object.fromEntries(
          optionConfig.options.map((o) => [o.code, '']),
        ),
        priceVnd: '',
        onHand: '0',
      },
    ]);
    setDirty(true);
  };
  const updateProductOption = (
    index: number,
    field: 'code' | 'label',
    value: string,
  ) => {
    const previousCode = optionConfig.options[index]?.code;
    const nextOptions = optionConfig.options.map((option, optionIndex) =>
      optionIndex === index ? { ...option, [field]: value } : option,
    );
    setOptionConfig({ options: nextOptions });
    if (
      field === 'code' &&
      previousCode !== undefined &&
      previousCode !== value
    )
      setVariants((current) =>
        current.map((variant) => {
          const options = { ...variant.options };
          const previousValue = options[previousCode];
          delete options[previousCode];
          if (value) options[value] = previousValue ?? '';
          else options[''] = previousValue ?? '';
          return { ...variant, options };
        }),
      );
    setDirty(true);
  };
  const addProductOption = () => {
    if (optionConfig.options.length >= 5) return;
    setOptionConfig((current) => ({
      options: [...current.options, { code: '', label: '' }],
    }));
    setVariants((current) =>
      current.map((variant) => ({
        ...variant,
        options: { ...variant.options, '': '' },
      })),
    );
    setDirty(true);
  };
  const removeProductOption = (index: number) => {
    const code = optionConfig.options[index]?.code;
    setOptionConfig((current) => ({
      options: current.options.filter(
        (_, optionIndex) => optionIndex !== index,
      ),
    }));
    if (code)
      setVariants((current) =>
        current.map((variant) => {
          const options = { ...variant.options };
          delete options[code];
          return { ...variant, options };
        }),
      );
    else
      setVariants((current) =>
        current.map((variant) => {
          const options = { ...variant.options };
          delete options[''];
          return { ...variant, options };
        }),
      );
    setDirty(true);
  };
  const uploadSelectedImages = async () => {
    if (!selectedFiles.length) {
      setAssetError('Select one or more images or videos before uploading.');
      return;
    }
    setUploading(true);
    setAssetError('');
    const uploaded: ImageDraft[] = [];
    const failed: File[] = [];
    for (const file of selectedFiles) {
      try {
        const asset = await uploadAdminImage(file);
        uploaded.push({
          imageAssetId: asset.imageAssetId,
          variantId: '',
          altText: '',
          sortOrder: '',
          isPrimary: false,
          contentType: asset.contentType,
          url: asset.url,
        });
      } catch (uploadError) {
        failed.push(file);
        setAssetError(`${file.name}: ${productErrorMessage(uploadError)}`);
      }
    }
    if (uploaded.length) {
      setImages((current) => {
        let needsPrimary = !current.some(
          (image) => !image.deleted && image.isPrimary,
        );
        return [
          ...current,
          ...uploaded.map((image, index) => {
            const isPrimary =
              needsPrimary && image.contentType.startsWith('image/');
            if (isPrimary) needsPrimary = false;
            return {
              ...image,
              sortOrder: String(current.length + index),
              isPrimary,
            };
          }),
        ];
      });
      setDirty(true);
    }
    setSelectedFiles(failed);
    if (!failed.length) setAssetError('');
    setUploading(false);
  };
  return (
    <section className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            className="inline-flex items-center gap-2 text-sm font-medium text-ink-500 transition-colors hover:text-ink-900"
            to="/admin/products"
          >
            <ArrowLeft className="size-3.5" /> Product list
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
            {isNew ? 'Create product' : 'Edit product'}
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            Create a product with content and images; add SKUs now or later.
          </p>
        </div>
        {!isNew ? (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusPill[status] ?? 'bg-surface-3 text-ink-600'}`}
          >
            {status === 'ACTIVE' ? 'Active' : 'Inactive'}
          </span>
        ) : null}
      </div>
      {error || success ? (
        <div
          className={`mt-4 ${error ? errorNotice : successNotice}`}
          role="status"
        >
          {error || success}
        </div>
      ) : null}
      <form
        className="mt-4 grid gap-4"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          setError('');
          setSuccess('');
          void save.mutateAsync();
        }}
      >
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="text-base font-semibold text-ink-900">
            Product details
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className={`${labelClass} sm:col-span-2`}>
              Product name
              <input
                required
                maxLength={200}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setDirty(true);
                }}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Category
              <select
                required
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setDirty(true);
                }}
                className={inputClass}
              >
                <option value="">Select a category</option>
                {flatCategories.map(({ item, depth }) => (
                  <option key={item.id} value={item.id}>
                    {'　'.repeat(depth)}
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              Description
              <Textarea
                required
                maxLength={10000}
                rows={5}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setDirty(true);
                }}
              />
            </label>
            {!isNew ? (
              <label className={labelClass}>
                Status
                <select
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value as 'ACTIVE' | 'INACTIVE');
                    setDirty(true);
                  }}
                  className={inputClass}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </label>
            ) : null}
          </div>
        </section>
        <section className="rounded-xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink-900">
                Product SKU options
              </h2>
              <p className="mt-1 text-xs text-ink-400">
                Each product defines its own options, such as color and size.
                Categories do not impose options.
              </p>
            </div>
            {isNew ? (
              <Button
                type="button"
                variant="secondary"
                disabled={optionConfig.options.length >= 5}
                onClick={addProductOption}
              >
                <Plus /> Add option
              </Button>
            ) : null}
          </div>
          {isNew ? (
            <div className="mt-4 flex flex-col gap-3">
              {optionConfig.options.map((option, index) => (
                <div
                  className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
                  key={`product-option-${index}`}
                >
                  <label className={labelClass}>
                    Option code
                    <input
                      value={option.code}
                      onChange={(event) =>
                        updateProductOption(index, 'code', event.target.value)
                      }
                      placeholder="color"
                      className={inputClass}
                    />
                  </label>
                  <label className={labelClass}>
                    Display name
                    <input
                      value={option.label}
                      onChange={(event) =>
                        updateProductOption(index, 'label', event.target.value)
                      }
                      placeholder="Color"
                      className={inputClass}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-danger-600 hover:text-danger-700"
                    onClick={() => removeProductOption(index)}
                    aria-label="Remove option"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {optionConfig.options.length ? (
                optionConfig.options.map((option) => (
                  <span
                    key={option.code}
                    className="rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-ink-600"
                  >
                    {option.label}{' '}
                    <code className="font-mono text-ink-400">
                      {option.code}
                    </code>
                  </span>
                ))
              ) : (
                <span className="text-sm text-ink-400">
                  This product has no variant options.
                </span>
              )}
              <small className="w-full text-xs text-ink-400">
                This configuration is fixed after product creation.
              </small>
            </div>
          )}
        </section>
        <section className="rounded-xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink-900">SKU</h2>
              <p className="mt-1 text-xs text-ink-400">
                SKU codes are generated by the system. Each SKU has its own
                options and price.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={!categoryId}
              onClick={addVariantRow}
            >
              <Plus /> Add SKU
            </Button>
          </div>
          <div className="mt-4 flex flex-col gap-3">
            {variants.map((variant, index) =>
              variant.deleted ? null : (
                <div
                  className="rounded-lg border border-line p-4"
                  key={variant.id ?? `new-${index}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-sm font-semibold text-ink-900">
                      {variant.id
                        ? product?.variants.find((v) => v.id === variant.id)
                            ?.sku
                        : `New SKU ${index + 1}`}
                    </strong>
                    <span className="flex items-center gap-3">
                      {variant.id ? (
                        <Link
                          to={`/admin/inventory?productId=${id}&skuId=${variant.id}`}
                          className="text-xs font-medium text-primary-600 hover:underline"
                        >
                          Manage stock
                        </Link>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="text-danger-600 hover:text-danger-700"
                        title="Delete SKU"
                        onClick={() => {
                          updateVariant(index, { deleted: true });
                        }}
                      >
                        <Trash2 className="size-3.5" />
                        <span>Delete SKU</span>
                      </Button>
                    </span>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(130px,1fr))] sm:items-end">
                    {optionConfig.options.map((option) => (
                      <label className={labelClass} key={option.code}>
                        {option.label}
                        <input
                          value={variant.options[option.code] ?? ''}
                          readOnly={Boolean(variant.id)}
                          onChange={(e) =>
                            updateVariant(index, {
                              options: {
                                ...variant.options,
                                [option.code]: e.target.value,
                              },
                            })
                          }
                          placeholder={option.label}
                          className={inputClass}
                        />
                      </label>
                    ))}
                    {variant.id ? (
                      <small className="text-xs text-ink-400 sm:col-span-full">
                        SKU options cannot be changed after creation. Delete and
                        recreate the SKU if they are incorrect.
                      </small>
                    ) : null}
                    <label className={labelClass}>
                      Price (VND)
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={variant.priceVnd}
                        onChange={(e) =>
                          updateVariant(index, { priceVnd: e.target.value })
                        }
                        className={inputClass}
                      />
                    </label>
                    {!variant.id ? (
                      <label className={labelClass}>
                        Initial stock
                        <input
                          type="number"
                          min="0"
                          max="2147483647"
                          step="1"
                          value={variant.onHand}
                          onChange={(e) =>
                            updateVariant(index, { onHand: e.target.value })
                          }
                          className={inputClass}
                        />
                      </label>
                    ) : null}
                  </div>
                </div>
              ),
            )}
          </div>
          {!variants.some((v) => !v.deleted) ||
          (!isNew && product?.variants.length === 0) ? (
            <>
              <p className="mt-3 text-sm text-ink-400">
                {product?.variants.length === 0 &&
                variants.some((v) => !v.deleted)
                  ? 'Set product stock to zero before adding the first SKU.'
                  : 'No SKUs yet. The product can still be purchased using its own price and stock.'}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(130px,1fr))] sm:items-end">
                {!variants.some((v) => !v.deleted) ? (
                  <label className={labelClass}>
                    Selling price (VND)
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={directPrice}
                      onChange={(e) => {
                        setDirectPrice(e.target.value);
                        setDirty(true);
                      }}
                      className={inputClass}
                    />
                  </label>
                ) : null}
                {!isNew ? (
                  <label className={labelClass}>
                    Product stock
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={directStock}
                      onChange={(e) => {
                        setDirectStock(e.target.value);
                        setDirty(true);
                      }}
                      className={inputClass}
                    />
                  </label>
                ) : (
                  <label className={labelClass}>
                    Initial stock
                    <input
                      type="number"
                      min="0"
                      max="2147483647"
                      step="1"
                      value={directStock}
                      onChange={(e) => {
                        setDirectStock(e.target.value);
                        setDirty(true);
                      }}
                      className={inputClass}
                    />
                  </label>
                )}
              </div>
            </>
          ) : null}
        </section>
        <section className="rounded-xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink-900">
                Product images and videos
              </h2>
              <p className="mt-1 text-xs text-ink-400">
                Select multiple files. JPEG/PNG/WebP images may be up to 5 MiB;
                MP4/WebM/MOV videos may be up to 50 MB each. A primary image is
                required.
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className={labelClass}>
              Choose images or videos
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.mov"
                onChange={(event) => {
                  setSelectedFiles(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = '';
                  setAssetError('');
                }}
                className="text-sm text-ink-600 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-primary-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-primary-700 hover:file:bg-primary-100"
              />
            </label>
            <Button
              type="button"
              variant="secondary"
              disabled={!selectedFiles.length || uploading}
              onClick={() => void uploadSelectedImages()}
            >
              {uploading ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Plus />
              )}{' '}
              {uploading
                ? 'Uploading…'
                : `Upload ${selectedFiles.length || ''} files`}
            </Button>
          </div>
          {selectedFiles.length ? (
            <small className="mt-2 block text-xs text-ink-400">
              {selectedFiles
                .map(
                  (file) =>
                    `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`,
                )
                .join(' · ')}
            </small>
          ) : null}
          {assetError ? (
            <small className="mt-2 block text-xs text-danger-600">
              {assetError}
            </small>
          ) : null}
          <div className="mt-3 flex flex-col gap-3">
            {images.map((image, index) =>
              image.deleted ? null : (
                <div
                  className="flex flex-col gap-3 rounded-lg border border-line p-3 sm:grid sm:grid-cols-[70px_minmax(0,1fr)_32px] sm:items-center"
                  key={image.id ?? `asset-${index}`}
                >
                  <div className="grid size-[70px] place-items-center overflow-hidden rounded-md bg-surface-2">
                    {image.url ? (
                      image.contentType.startsWith('video/') ? (
                        <video
                          src={image.url}
                          controls
                          preload="metadata"
                          className="size-full object-contain"
                        />
                      ) : (
                        <img
                          src={image.url}
                          alt=""
                          className="size-full object-cover"
                        />
                      )
                    ) : (
                      <span className="px-1 text-center text-xs text-ink-400">
                        Processing media
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <label className={labelClass}>
                      Media type
                      <input
                        readOnly
                        value={
                          image.contentType.startsWith('video/')
                            ? 'Video'
                            : 'Image'
                        }
                        className={inputClass}
                      />
                    </label>
                    <label className={labelClass}>
                      Sort order
                      <input
                        type="number"
                        min="0"
                        value={image.sortOrder}
                        onChange={(e) => {
                          setImages((current) =>
                            current.map((v, i) =>
                              i === index
                                ? { ...v, sortOrder: e.target.value }
                                : v,
                            ),
                          );
                          setDirty(true);
                        }}
                        className={inputClass}
                      />
                    </label>
                    {image.contentType.startsWith('image/') ? (
                      <label className="flex items-center gap-2 pb-2.5 text-xs font-medium text-ink-600">
                        <input
                          type="radio"
                          name="primaryImage"
                          checked={image.isPrimary}
                          onChange={() => {
                            setImages((current) =>
                              current.map((v, i) => ({
                                ...v,
                                isPrimary: i === index,
                              })),
                            );
                            setDirty(true);
                          }}
                          className="size-4 accent-primary-600"
                        />{' '}
                        Primary image
                      </label>
                    ) : (
                      <small className="pb-2.5 text-xs text-ink-400">
                        Video
                      </small>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-danger-600 hover:text-danger-700"
                    onClick={() => {
                      setImages((current) =>
                        current.map((v, i) =>
                          i === index
                            ? { ...v, deleted: true, isPrimary: false }
                            : v,
                        ),
                      );
                      if (image.isPrimary) {
                        const remaining = images.findIndex(
                          (v, i) =>
                            i !== index &&
                            !v.deleted &&
                            v.contentType.startsWith('image/'),
                        );
                        if (remaining >= 0)
                          setImages((current) =>
                            current.map((v, i) =>
                              i === remaining ? { ...v, isPrimary: true } : v,
                            ),
                          );
                      }
                      setDirty(true);
                    }}
                    aria-label="Remove media"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ),
            )}
          </div>
        </section>
        <div className="sticky bottom-4 mt-2 flex justify-end gap-3 rounded-xl border border-line bg-white/95 p-3 backdrop-blur">
          <Button variant="secondary" asChild>
            <Link to="/admin/products">Cancel</Link>
          </Button>
          <Button type="submit" disabled={save.isPending}>
            <Save />
            {save.isPending
              ? 'Saving…'
              : isNew
                ? 'Create product'
                : 'Save changes'}
          </Button>
        </div>
      </form>
    </section>
  );
}
