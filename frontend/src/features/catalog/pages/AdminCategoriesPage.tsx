import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  Check,
  ChevronRight,
  Folder,
  FolderOpen,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Tag,
} from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  categoryErrorMessage,
  createAdminCategory,
  getAdminCategories,
  type Category,
  type CategoryInput,
  updateAdminCategory,
} from '../services/admin-categories-api.js';
import { Button } from '@/components/ui/button';

type CategoryForm = {
  name: string;
  slug: string;
  parentId: string;
};

const blankForm: CategoryForm = {
  name: '',
  slug: '',
  parentId: '',
};

function toSlug(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (letter) => (letter === 'Đ' ? 'D' : 'd'))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 150)
    .replace(/-+$/g, '');
}

function flatten(
  items: Category[],
  parentId: string | null = null,
  depth = 0,
): Array<{ category: Category; depth: number }> {
  return items
    .filter((item) => item.parentId === parentId)
    .flatMap((category) => [
      { category, depth },
      ...flatten(items, category.id, depth + 1),
    ]);
}

function CategoryTree({
  items,
  selectedId,
  expanded,
  onSelect,
  onToggle,
}: {
  items: Category[];
  selectedId: string | null;
  expanded: Set<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
}) {
  const renderBranch = (parentId: string | null, depth: number): ReactNode =>
    items
      .filter((item) => item.parentId === parentId)
      .map((item) => {
        const children = items.some((child) => child.parentId === item.id);
        const isOpen = expanded.has(item.id);
        return (
          <li key={item.id}>
            <div
              className="flex w-full items-center gap-1 rounded-md py-1.5 pr-2 text-sm transition-colors"
              style={{ paddingLeft: 16 + depth * 18 }}
            >
              {children ? (
                <button
                  className="flex size-6 shrink-0 items-center justify-center text-ink-400 transition-colors hover:text-ink-700"
                  type="button"
                  aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${item.name}`}
                  aria-expanded={isOpen}
                  onClick={() => onToggle(item.id)}
                >
                  <ChevronRight
                    className={`size-4 transition-transform ${isOpen ? 'rotate-90' : ''}`}
                  />
                </button>
              ) : (
                <span className="size-6 shrink-0" />
              )}
              <button
                className={`flex flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
                  selectedId === item.id
                    ? 'bg-primary-50 font-semibold text-primary-700'
                    : 'text-ink-600 hover:bg-surface-2'
                }`}
                type="button"
                onClick={() => onSelect(item.id)}
              >
                {children && isOpen ? (
                  <FolderOpen className="size-4 shrink-0 text-ink-400" />
                ) : (
                  <Folder className="size-4 shrink-0 text-ink-400" />
                )}
                <span>{item.name}</span>
              </button>
            </div>
            {children && isOpen ? (
              <ul className="flex flex-col">
                {renderBranch(item.id, depth + 1)}
              </ul>
            ) : null}
          </li>
        );
      });
  return <ul className="mt-3 flex flex-col">{renderBranch(null, 0)}</ul>;
}

export function AdminCategoriesPage() {
  const queryClient = useQueryClient();
  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: getAdminCategories,
    retry: false,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [submitError, setSubmitError] = useState('');
  const [notice, setNotice] = useState('');
  const categories = useMemo(
    () => categoriesQuery.data ?? [],
    [categoriesQuery.data],
  );
  const selected = categories.find((item) => item.id === selectedId) ?? null;
  const form = useForm<CategoryForm>({
    defaultValues: blankForm,
    mode: 'onBlur',
  });
  const parentId = useWatch({ control: form.control, name: 'parentId' });
  const slugValue = useWatch({ control: form.control, name: 'slug' });
  const dirty = form.formState.isDirty;

  const visibleCategories = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('vi');
    const matches = categories.filter(
      (item) =>
        !query ||
        `${item.name} ${item.slug}`.toLocaleLowerCase('vi').includes(query),
    );
    const visible = new Set(matches.map((item) => item.id));
    const byId = new Map(categories.map((item) => [item.id, item]));
    for (const item of matches) {
      let cursor = item.parentId ? byId.get(item.parentId) : undefined;
      while (cursor) {
        visible.add(cursor.id);
        cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
      }
    }
    return categories.filter((item) => visible.has(item.id));
  }, [categories, search]);

  const expanded = useMemo(() => {
    const ids = new Set<string>();
    for (const item of visibleCategories) {
      if (
        visibleCategories.some((row) => row.parentId === item.id) &&
        !collapsedIds.has(item.id)
      )
        ids.add(item.id);
      if (search && item.parentId) ids.add(item.parentId);
    }
    return ids;
  }, [visibleCategories, search, collapsedIds]);

  const parentOptions = useMemo(() => {
    const children = new Map<string | null, Category[]>();
    for (const category of categories) {
      const group = children.get(category.parentId) ?? [];
      group.push(category);
      children.set(category.parentId, group);
    }
    const descendants = new Set<string>();
    const addChildren = (id: string) => {
      for (const child of children.get(id) ?? []) {
        if (descendants.has(child.id)) continue;
        descendants.add(child.id);
        addChildren(child.id);
      }
    };
    if (selectedId) addChildren(selectedId);
    return flatten(categories)
      .filter(
        ({ category }) =>
          category.id !== selectedId && !descendants.has(category.id),
      )
      .map(({ category, depth }) => ({ ...category, depth }));
  }, [categories, selectedId]);

  const mutation = useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: CategoryInput }) =>
      id ? updateAdminCategory(id, input) : createAdminCategory(input),
    onSuccess: async (saved, variables) => {
      await queryClient.invalidateQueries({
        queryKey: ['admin', 'categories'],
      });
      setSubmitError('');
      if (variables.id === null) {
        setSelectedId(null);
        setCreating(false);
        setSlugEdited(false);
        setNotice('Category created. The form has been cleared.');
        form.reset(blankForm);
        return;
      }

      setSelectedId(saved.id);
      setCreating(false);
      setSlugEdited(true);
      setNotice('Category saved.');
      form.reset({
        name: saved.name,
        slug: saved.slug,
        parentId: saved.parentId ?? '',
      });
    },
    onError: (error) => {
      setSubmitError(categoryErrorMessage(error));
      setNotice('');
    },
  });

  function changeSelection(nextId: string | null, nextCreating: boolean) {
    if (dirty && !window.confirm('You have unsaved changes. Discard them?'))
      return;
    setNotice('');
    setSubmitError('');
    setSlugEdited(false);
    setSelectedId(nextId);
    setCreating(nextCreating);
    const next = nextId ? categories.find((item) => item.id === nextId) : null;
    form.reset(
      next
        ? {
            name: next.name,
            slug: next.slug,
            parentId: next.parentId ?? '',
          }
        : blankForm,
    );
  }

  function handleNameChange(value: string) {
    form.setValue('name', value, { shouldDirty: true, shouldValidate: true });
    if (creating && !slugEdited)
      form.setValue('slug', toSlug(value), {
        shouldDirty: true,
        shouldValidate: true,
      });
  }

  function submit(values: CategoryForm) {
    setSubmitError('');
    setNotice('');
    const input: CategoryInput = {
      name: values.name,
      slug: values.slug || undefined,
      parentId: values.parentId || null,
    };
    mutation.mutate({ id: creating ? null : selectedId, input });
  }

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
            Categories
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            Organize the category tree; SKU options are configured per product.
          </p>
        </div>
        <Button type="button" onClick={() => changeSelection(null, true)}>
          <Plus /> Add category
        </Button>
      </header>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(320px,2fr)_minmax(320px,3fr)]">
        <section
          className="rounded-xl border border-line bg-surface p-4"
          aria-label="Category tree"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-ink-900">
              Category tree
            </h2>
            <Button
              variant="ghost"
              size="icon-sm"
              type="button"
              aria-label="Reload categories"
              onClick={() => void categoriesQuery.refetch()}
            >
              <RefreshCw className="size-4" />
            </Button>
          </div>
          <label className="relative mt-3 block">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search categories..."
              className="h-10 w-full rounded-md border border-line-strong bg-white px-3 pl-9 text-sm text-ink-800 outline-none transition-colors placeholder:text-ink-300 focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400"
            />
          </label>
          {categoriesQuery.isPending ? (
            <div className="flex items-center gap-2 py-6 text-sm text-ink-400">
              <LoaderCircle className="size-4 animate-spin" /> Loading
              categories...
            </div>
          ) : categoriesQuery.isError ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <p className="flex items-center gap-2 text-sm text-danger-700">
                <AlertCircle className="size-4 shrink-0" />
                {categoryErrorMessage(categoriesQuery.error)}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void categoriesQuery.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : visibleCategories.length === 0 ? (
            <div className="flex items-center gap-2 py-6 text-sm text-ink-400">
              <Tag className="size-4 shrink-0" />
              <span>
                {categories.length
                  ? 'No matching categories.'
                  : 'No categories yet. Create the first category.'}
              </span>
            </div>
          ) : (
            <CategoryTree
              items={visibleCategories}
              selectedId={selectedId}
              expanded={expanded}
              onSelect={(id) => changeSelection(id, false)}
              onToggle={(id) => {
                setCollapsedIds((current) => {
                  const next = new Set(current);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                });
              }}
            />
          )}
          <div className="mt-3 border-t border-line px-1 pt-3 text-xs text-ink-400">
            {visibleCategories.length} categories shown · {categories.length}{' '}
            total
          </div>
        </section>

        <section
          className="rounded-xl border border-line bg-surface p-5"
          aria-label="Category details"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-ink-900">
              {creating
                ? 'Create category'
                : (selected?.name ?? 'Select a category')}
            </h2>
          </div>

          {!creating && !selected ? (
            <div className="py-10 text-center">
              {notice ? (
                <div
                  className="mx-auto mb-4 flex w-fit items-center gap-2 rounded-md border border-success-200 bg-success-100/60 px-3.5 py-2.5 text-sm text-success-700"
                  role="status"
                >
                  <Check className="size-4 shrink-0" />
                  {notice}
                </div>
              ) : null}
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-surface-2 text-ink-400">
                <FolderOpen className="size-6" />
              </span>
              <h3 className="mt-3 text-sm font-semibold text-ink-900">
                No category selected
              </h3>
              <p className="mt-1 text-sm text-ink-400">
                Select a category in the tree to view and edit it, or create a
                new one.
              </p>
            </div>
          ) : (
            <form
              className="mt-4 grid gap-4"
              onSubmit={form.handleSubmit(submit)}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-700">
                  <span>
                    Category name <i className="text-danger-600">*</i>
                  </span>
                  <input
                    autoComplete="off"
                    placeholder="For example: Phones"
                    className="h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-ink-800 outline-none transition-colors placeholder:text-ink-300 focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400"
                    {...form.register('name', {
                      required: 'Enter a category name.',
                      maxLength: {
                        value: 100,
                        message: 'Name must not exceed 100 characters.',
                      },
                      onChange: (event) => handleNameChange(event.target.value),
                    })}
                  />
                  {form.formState.errors.name ? (
                    <small className="text-xs text-danger-600">
                      {form.formState.errors.name.message}
                    </small>
                  ) : null}
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-700">
                  <span>
                    Slug <i className="text-danger-600">*</i>
                  </span>
                  <input
                    autoComplete="off"
                    placeholder="dien-thoai"
                    className="h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-ink-800 outline-none transition-colors placeholder:text-ink-300 focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400"
                    {...form.register('slug', {
                      required: 'Enter a slug.',
                      maxLength: {
                        value: 150,
                        message: 'Slug must not exceed 150 characters.',
                      },
                      pattern: {
                        value: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
                        message:
                          'Use lowercase unaccented letters, numbers, and hyphens only.',
                      },
                      onChange: () => setSlugEdited(true),
                    })}
                  />
                  {form.formState.errors.slug ? (
                    <small className="text-xs text-danger-600">
                      {form.formState.errors.slug.message}
                    </small>
                  ) : (
                    <small className="text-xs text-ink-300">
                      Path: /categories/{slugValue || 'category-slug'}
                    </small>
                  )}
                </label>
              </div>

              <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-700">
                <span>Parent category</span>
                <select
                  value={parentId}
                  onChange={(event) =>
                    form.setValue('parentId', event.target.value, {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                  className="h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-ink-800 outline-none transition-colors focus-visible:border-primary-200 focus-visible:ring-3 focus-visible:ring-primary-100 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-400"
                >
                  <option value="">Root category</option>
                  {parentOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {'— '.repeat(option.depth)}
                      {option.name}
                    </option>
                  ))}
                </select>
                <small className="text-xs text-ink-400">
                  Child categories do not automatically inherit configuration
                  from their parent.
                </small>
              </label>

              {submitError ? (
                <div
                  className="flex items-center gap-2 rounded-md border border-danger-200 bg-danger-100/60 px-3.5 py-2.5 text-sm text-danger-700"
                  role="alert"
                >
                  <AlertCircle className="size-4 shrink-0" />
                  {submitError}
                </div>
              ) : null}
              {notice ? (
                <div
                  className="flex items-center gap-2 rounded-md border border-success-200 bg-success-100/60 px-3.5 py-2.5 text-sm text-success-700"
                  role="status"
                >
                  <Check className="size-4 shrink-0" />
                  {notice}
                </div>
              ) : null}
              {mutation.isPending ? (
                <div className="flex items-center gap-2 text-sm text-ink-400">
                  <LoaderCircle className="size-4 animate-spin" />
                  Saving category…
                </div>
              ) : null}
              <div className="flex justify-end gap-3 border-t border-line pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => changeSelection(selectedId, false)}
                  disabled={mutation.isPending}
                >
                  Discard changes
                </Button>
                <Button type="submit" disabled={mutation.isPending || !dirty}>
                  {mutation.isPending ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Check />
                  )}
                  {creating ? 'Create category' : 'Save changes'}
                </Button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
