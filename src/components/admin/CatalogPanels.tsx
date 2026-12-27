import { ArrowDown, ArrowUp, Check, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  deleteCategory,
  deleteProduct,
  reorderCategories,
  saveCategory,
  saveProduct,
  type CategoryDraft,
  type EditorPhoto,
  type ProductDraft,
} from "@/lib/admin";
import {
  canDeleteCategory,
  formatNaira,
  PHOTO_MAX_COUNT,
  photoProblem,
  slugify,
} from "@/lib/catalog";
import type {
  Category,
  CategoryField,
  CategoryFieldType,
  Product,
  ProductStatus,
} from "@/lib/store";

const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

export function useRefreshCatalog() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-catalog"] }),
      queryClient.invalidateQueries({ queryKey: ["catalog"] }),
    ]);
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function DashboardPanel({
  categories,
  products,
  onManage,
}: {
  categories: Category[];
  products: Product[];
  onManage: () => void;
}) {
  const count = (status: ProductStatus) =>
    products.filter((product) => product.status === status).length;
  const recent = products.slice(0, 5);
  return (
    <>
      <div className="stat-grid">
        <div className="stat-card">
          <span>Categories</span>
          <strong>{categories.length}</strong>
        </div>
        <div className="stat-card">
          <span>Available products</span>
          <strong>{count("available")}</strong>
        </div>
        <div className="stat-card">
          <span>Sold products</span>
          <strong>{count("sold")}</strong>
        </div>
        <div className="stat-card">
          <span>Hidden products</span>
          <strong>{count("hidden")}</strong>
        </div>
      </div>
      <section className="admin-panel">
        <div className="panel-heading">
          <div>
            <h2>Recent products</h2>
            <p className="panel-subtitle">A quick view of your latest additions.</p>
          </div>
          <button className="button-outline" type="button" onClick={onManage}>
            Manage products
          </button>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Price</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((product) => (
                <tr key={product.id}>
                  <td>
                    <strong>{product.name}</strong>
                  </td>
                  <td>
                    {categories.find((category) => category.id === product.categoryId)?.name ?? "—"}
                  </td>
                  <td>{formatNaira(product.price)}</td>
                  <td>
                    <span className={`status-pill status-${product.status}`}>{product.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function CategoriesPanel({
  categories,
  products,
}: {
  categories: Category[];
  products: Product[];
}) {
  const refresh = useRefreshCatalog();
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      await refresh();
    } catch (error) {
      toast.error(message(error));
    } finally {
      setBusy(false);
    }
  };
  if (editing !== null)
    return (
      <CategoryEditor
        category={editing === "new" ? undefined : editing}
        nextSortOrder={categories.length}
        onDone={() => setEditing(null)}
      />
    );

  const move = (index: number, direction: -1 | 1) => {
    const ids = categories.map((category) => category.id);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(index + direction, 0, moved);
    void run(() => reorderCategories(ids));
  };

  return (
    <section className="admin-panel">
      <div className="panel-heading">
        <div>
          <h2>Store categories</h2>
          <p className="panel-subtitle">
            Hide a collection from the storefront, or add category-specific product details.
          </p>
        </div>
        <button className="button-primary" type="button" onClick={() => setEditing("new")}>
          <Plus size={15} /> Add category
        </button>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Category</th>
              <th>Product count</th>
              <th>Visibility</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((category, index) => {
              const count = products.filter((product) => product.categoryId === category.id).length;
              const deletable = canDeleteCategory(category.id, products);
              return (
                <tr key={category.id}>
                  <td>
                    <div className="category-admin-cell">
                      {category.image ? (
                        <img src={category.image} alt="" />
                      ) : (
                        <span className="category-admin-placeholder" aria-hidden="true" />
                      )}
                      <div>
                        <strong>{category.name}</strong>
                        <small>/{category.slug}</small>
                      </div>
                    </div>
                  </td>
                  <td>{count}</td>
                  <td>
                    <span className={`visibility-pill ${category.hidden ? "is-hidden" : ""}`}>
                      {category.hidden ? "Hidden" : "Visible"}
                    </span>
                  </td>
                  <td>
                    <div className="admin-actions">
                      <button
                        className="icon-action"
                        type="button"
                        aria-label={`Edit ${category.name}`}
                        onClick={() => setEditing(category)}
                      >
                        <Pencil size={13} /> Edit
                      </button>
                      <button
                        className="icon-action"
                        type="button"
                        aria-label={`Move ${category.name} up`}
                        disabled={busy || index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        className="icon-action"
                        type="button"
                        aria-label={`Move ${category.name} down`}
                        disabled={busy || index === categories.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        className="icon-action"
                        type="button"
                        aria-label={`Delete ${category.name}`}
                        disabled={busy || !deletable}
                        title={
                          deletable
                            ? "Delete category"
                            : "Delete blocked while products use this category"
                        }
                        onClick={() => {
                          if (deletable && window.confirm(`Delete ${category.name}?`))
                            void run(() => deleteCategory(category));
                        }}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="admin-footnote">
        Categories with products cannot be deleted. Edit a category to hide or show it.
      </p>
    </section>
  );
}

function CategoryEditor({
  category,
  nextSortOrder,
  onDone,
}: {
  category: Category | undefined;
  nextSortOrder: number;
  onDone: () => void;
}) {
  const refresh = useRefreshCatalog();
  const [draft, setDraft] = useState<CategoryDraft>(() => ({
    id: category?.id ?? "",
    name: category?.name ?? "",
    description: category?.description ?? "",
    hidden: category?.hidden ?? false,
    fields: category?.fields ?? [],
    imagePath: category?.imagePath ?? null,
    newImage: null,
  }));
  const [preview, setPreview] = useState(category?.image ?? "");
  const [validationError, setValidationError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const updateField = (id: string, patch: Partial<CategoryField>) =>
    setDraft((current) => ({
      ...current,
      fields: current.fields.map((field) => (field.id === id ? { ...field, ...patch } : field)),
    }));
  const addField = () =>
    setDraft((current) => ({
      ...current,
      fields: [
        ...current.fields,
        { id: `field-${Date.now()}`, label: "", type: "text", required: false, options: [] },
      ],
    }));
  const pickImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = photoProblem(file);
    if (problem) {
      setValidationError(problem);
      return;
    }
    setValidationError("");
    setDraft((current) => ({ ...current, newImage: file }));
    setPreview(URL.createObjectURL(file));
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draft.fields.map((field) => field.label.trim()).filter(Boolean);
    if (new Set(trimmed.map((label) => label.toLowerCase())).size !== trimmed.length) {
      setValidationError("Custom detail names must be unique within a category.");
      return;
    }
    if (
      draft.fields.some(
        (field) => field.label.trim() && field.type === "choice" && field.options.length === 0,
      )
    ) {
      setValidationError("Add at least one choice option or change this field to text or number.");
      return;
    }
    setValidationError("");
    setBusy(true);
    try {
      await saveCategory(
        { ...draft, fields: draft.fields.filter((field) => field.label.trim()) },
        category,
        nextSortOrder,
      );
      await refresh();
      onDone();
    } catch (error) {
      setValidationError(message(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="admin-panel editor-panel" onSubmit={submit}>
      <div className="panel-heading">
        <div>
          <h2>{category ? "Edit category" : "Add a category"}</h2>
          <p className="panel-subtitle">
            Set up the details shown when someone browses this collection.
          </p>
        </div>
        <button
          type="button"
          className="icon-action"
          aria-label="Close category editor"
          onClick={onDone}
        >
          <X size={15} />
        </button>
      </div>
      <div className="form-grid">
        <label className="form-field">
          <span>Category name</span>
          <input
            required
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            placeholder="e.g. Accessories"
          />
        </label>
        <div className="form-field">
          <span>Collection photo</span>
          {preview && (
            <span className="image-preview">
              <img src={preview} alt="" />
            </span>
          )}
          <input
            className="file-input"
            type="file"
            accept={PHOTO_ACCEPT}
            aria-label="Collection photo"
            onChange={pickImage}
          />
          {preview && (
            <button
              type="button"
              className="icon-action"
              style={{ width: "fit-content" }}
              onClick={() => {
                setDraft({ ...draft, imagePath: null, newImage: null });
                setPreview("");
              }}
            >
              <Trash2 size={13} /> Remove photo
            </button>
          )}
          <small className="form-hint">JPEG, PNG or WebP, up to 5 MB.</small>
        </div>
        <label className="form-field full">
          <span>Description</span>
          <textarea
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            placeholder="A short introduction to this collection"
          />
        </label>
        <label className="choice-inline form-check">
          <input
            type="checkbox"
            checked={draft.hidden}
            onChange={(event) => setDraft({ ...draft, hidden: event.target.checked })}
          />{" "}
          Hide this category from public pages
        </label>
      </div>
      <div className="field-builder-heading">
        <div>
          <h3>Custom product details</h3>
          <p className="panel-subtitle">These fields appear on product forms in this category.</p>
        </div>
        <button className="button-outline" type="button" onClick={addField}>
          <Plus size={14} /> Add field
        </button>
      </div>
      {draft.fields.length === 0 ? (
        <p className="admin-empty compact-empty">No custom details yet.</p>
      ) : (
        <div className="field-builder">
          {draft.fields.map((field) => (
            <div className="field-builder-row" key={field.id}>
              <input
                aria-label="Field name"
                value={field.label}
                onChange={(event) => updateField(field.id, { label: event.target.value })}
                placeholder="Field name"
              />
              <Select
                value={field.type}
                onValueChange={(value) =>
                  updateField(field.id, { type: value as CategoryFieldType })
                }
              >
                <SelectTrigger aria-label="Field type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="text">Text</SelectItem>
                  <SelectItem value="number">Number</SelectItem>
                  <SelectItem value="choice">Choice list</SelectItem>
                </SelectContent>
              </Select>
              {field.type === "choice" ? (
                <input
                  className="field-options"
                  aria-label="Choice options"
                  value={field.options.join(", ")}
                  onChange={(event) =>
                    updateField(field.id, {
                      options: event.target.value
                        .split(",")
                        .map((value) => value.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Options, separated by commas"
                />
              ) : (
                <span className="field-options form-hint">
                  {field.type === "number" ? "Numbers only" : "Free text"}
                </span>
              )}
              <label className="choice-inline">
                <input
                  type="checkbox"
                  checked={field.required}
                  onChange={(event) => updateField(field.id, { required: event.target.checked })}
                />{" "}
                Required
              </label>
              <button
                type="button"
                className="icon-action"
                aria-label={`Remove ${field.label || "custom field"}`}
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    fields: current.fields.filter((item) => item.id !== field.id),
                  }))
                }
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
      {validationError && (
        <p className="inline-alert" role="alert">
          {validationError}
        </p>
      )}
      <div className="form-actions">
        <button className="button-primary" type="submit" disabled={busy}>
          <Check size={15} /> {busy ? "Saving…" : "Save category"}
        </button>
        <button className="button-quiet" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function ProductsPanel({
  categories,
  products,
}: {
  categories: Category[];
  products: Product[];
}) {
  const refresh = useRefreshCatalog();
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  if (editing !== null)
    return (
      <ProductEditor
        key={editing === "new" ? "new" : editing.id}
        product={editing === "new" ? undefined : editing}
        categories={categories}
        onDone={() => setEditing(null)}
      />
    );

  const remove = async (product: Product) => {
    if (!window.confirm(`Delete ${product.name}?`)) return;
    setBusy(true);
    try {
      await deleteProduct(product);
      await refresh();
    } catch (error) {
      toast.error(message(error));
    } finally {
      setBusy(false);
    }
  };
  const visible = products.filter((product) => {
    const matchesText = `${product.name} ${product.description}`
      .toLowerCase()
      .includes(query.trim().toLowerCase());
    return (
      matchesText &&
      (categoryFilter === "all" || product.categoryId === categoryFilter) &&
      (statusFilter === "all" || product.status === statusFilter)
    );
  });
  return (
    <section className="admin-panel">
      <div className="panel-heading">
        <div>
          <h2>Products</h2>
          <p className="panel-subtitle">
            Add new finds, update availability or adjust product details.
          </p>
        </div>
        <button className="button-primary" type="button" onClick={() => setEditing("new")}>
          <Plus size={15} /> Add product
        </button>
      </div>
      <div className="admin-search-row">
        <label className="search-box admin-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search products"
            placeholder="Search products"
          />
        </label>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger aria-label="Filter by category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="available">Available</SelectItem>
            <SelectItem value="sold">Sold</SelectItem>
            <SelectItem value="hidden">Hidden</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th>Price</th>
              <th>Photos</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((product) => (
              <tr key={product.id}>
                <td>
                  <div className="mobile-product-row">
                    {product.mainImage ? (
                      <img src={product.mainImage} alt="" />
                    ) : (
                      <span className="product-image-placeholder" aria-hidden="true" />
                    )}
                    <strong>{product.name}</strong>
                  </div>
                </td>
                <td>
                  {categories.find((category) => category.id === product.categoryId)?.name ?? "—"}
                </td>
                <td>{formatNaira(product.price)}</td>
                <td>{product.photos.length}</td>
                <td>
                  <span className={`status-pill status-${product.status}`}>{product.status}</span>
                </td>
                <td>
                  <div className="admin-actions">
                    <button
                      type="button"
                      className="icon-action"
                      aria-label={`Edit ${product.name}`}
                      onClick={() => setEditing(product)}
                    >
                      <Pencil size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      className="icon-action"
                      aria-label={`Delete ${product.name}`}
                      disabled={busy}
                      onClick={() => void remove(product)}
                    >
                      <Trash2 size={13} /> Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="admin-empty">
                  No products match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ProductEditor({
  product,
  categories,
  onDone,
}: {
  product: Product | undefined;
  categories: Category[];
  onDone: () => void;
}) {
  const refresh = useRefreshCatalog();
  const [sessionProductId] = useState(
    () =>
      product?.id ??
      `${slugify(product?.name ?? "product") || "product"}-${crypto.randomUUID().slice(0, 8)}`,
  );
  const [persisted, setPersisted] = useState(Boolean(product));
  const [draft, setDraft] = useState<ProductDraft>(() => ({
    categoryId: product?.categoryId ?? categories[0]?.id ?? "",
    name: product?.name ?? "",
    description: product?.description ?? "",
    price: product?.price ?? null,
    status: product?.status ?? "available",
    details: product?.details ?? {},
    featured: product?.featured ?? false,
  }));
  const [photos, setPhotos] = useState<EditorPhoto[]>(() =>
    (product?.photos ?? []).map((photo) => ({
      key: photo.id,
      saved: photo,
      file: null,
      preview: photo.url,
    })),
  );
  const [mainKey, setMainKey] = useState(
    () => product?.photos.find((photo) => photo.isMain)?.id ?? product?.photos[0]?.id ?? "",
  );
  const [priceMode, setPriceMode] = useState<"fixed" | "contact">(
    product ? (product.price === null ? "contact" : "fixed") : "contact",
  );
  const [validationError, setValidationError] = useState("");
  const [busy, setBusy] = useState(false);
  const currentCategory = categories.find((category) => category.id === draft.categoryId);
  const updateDetail = (label: string, value: string) =>
    setDraft((current) => ({ ...current, details: { ...current.details, [label]: value } }));

  const addPhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const problems = files.flatMap((file) => photoProblem(file) ?? []);
    const accepted = files
      .filter((file) => !photoProblem(file))
      .slice(0, Math.max(0, PHOTO_MAX_COUNT - photos.length));
    if (accepted.length < files.length - problems.length)
      problems.push(`A product can have up to ${PHOTO_MAX_COUNT} photos.`);
    setValidationError(problems.join(" "));
    const added = accepted.map((file) => ({
      key: crypto.randomUUID(),
      saved: null,
      file,
      preview: URL.createObjectURL(file),
    }));
    setPhotos((current) => [...current, ...added]);
    if (!mainKey && added[0]) setMainKey(added[0].key);
  };
  const removePhoto = (key: string) => {
    const next = photos.filter((photo) => photo.key !== key);
    setPhotos(next);
    if (mainKey === key) setMainKey(next[0]?.key ?? "");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const missingField = currentCategory?.fields.find(
      (field) => field.required && !draft.details[field.label]?.trim(),
    );
    if (missingField)
      return setValidationError(
        `${missingField.label} is required for ${currentCategory?.name ?? "this category"}.`,
      );
    if (!draft.categoryId)
      return setValidationError("Choose a category before saving this product.");
    if (photos.length === 0)
      return setValidationError("Add at least one photo so customers can view this product.");
    if (priceMode === "fixed" && !(draft.price && draft.price > 0))
      return setValidationError("Enter a price above zero, or choose “Contact for price”.");
    setValidationError("");
    setBusy(true);
    try {
      await saveProduct(
        { ...draft, price: priceMode === "contact" ? null : draft.price },
        photos,
        mainKey,
        product,
        {
          productId: sessionProductId,
          isPersisted: persisted,
          onProductPersisted: () => setPersisted(true),
          onPhotoSaved: (key, saved) => {
            setPhotos((current) =>
              current.map((item) => (item.key === key ? { ...item, saved, file: null } : item)),
            );
          },
        },
      );
      await refresh();
      onDone();
    } catch (error) {
      setValidationError(message(error));
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  const updateCategory = (categoryId: string) => {
    const nextCategory = categories.find((category) => category.id === categoryId);
    setDraft((current) => ({
      ...current,
      categoryId,
      details: Object.fromEntries(
        (nextCategory?.fields ?? []).map((field) => [
          field.label,
          current.details[field.label] ?? "",
        ]),
      ),
    }));
  };

  return (
    <form className="admin-panel editor-panel" onSubmit={submit}>
      <div className="panel-heading">
        <div>
          <h2>{product ? "Edit product" : "Add a product"}</h2>
          <p className="panel-subtitle">Set the product details customers will see.</p>
        </div>
        <button
          type="button"
          className="icon-action"
          aria-label="Close product editor"
          onClick={onDone}
        >
          <X size={15} />
        </button>
      </div>
      <div className="form-grid">
        <label className="form-field">
          <span>Product name</span>
          <input
            required
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            placeholder="e.g. Weekend market tote"
          />
        </label>
        <div className="form-field">
          <span>Category</span>
          <Select value={draft.categoryId} onValueChange={updateCategory}>
            <SelectTrigger aria-label="Product category">
              <SelectValue placeholder="Choose a category" />
            </SelectTrigger>
            <SelectContent>
              {categories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label className="form-field full">
          <span>Description</span>
          <textarea
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            placeholder="Describe this find"
          />
        </label>
        <div className="form-field">
          <span>Price</span>
          <div className="segmented">
            <button
              type="button"
              className={`segment ${priceMode === "fixed" ? "active" : ""}`}
              onClick={() => setPriceMode("fixed")}
            >
              Set a price
            </button>
            <button
              type="button"
              className={`segment ${priceMode === "contact" ? "active" : ""}`}
              onClick={() => setPriceMode("contact")}
            >
              Contact for price
            </button>
          </div>
          {priceMode === "fixed" && (
            <input
              aria-label="Price in naira"
              type="number"
              min="1"
              required
              value={draft.price ?? ""}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  price: event.target.value === "" ? null : Number(event.target.value),
                })
              }
              placeholder="Price in naira"
            />
          )}
        </div>
        <div className="form-field">
          <span>Availability</span>
          <Select
            value={draft.status}
            onValueChange={(value) => setDraft({ ...draft, status: value as ProductStatus })}
          >
            <SelectTrigger aria-label="Product availability">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="available">Available</SelectItem>
              <SelectItem value="sold">Sold</SelectItem>
              <SelectItem value="hidden">Hidden</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {currentCategory?.fields.map((field) => (
          <div className="form-field" key={field.id}>
            <span className="field-label-row">
              <span>
                {field.label}
                {field.required ? " *" : <span className="field-optional-tag"> (Optional)</span>}
              </span>
              {!field.required && field.type === "choice" && draft.details[field.label] && (
                <button
                  type="button"
                  className="clear-filters-link"
                  onClick={() => updateDetail(field.label, "")}
                >
                  Clear
                </button>
              )}
            </span>
            {field.type === "choice" && field.options.length ? (
              <Select
                value={draft.details[field.label] ?? ""}
                onValueChange={(value) => updateDetail(field.label, value)}
              >
                <SelectTrigger aria-label={field.label}>
                  <SelectValue
                    placeholder={
                      field.required
                        ? `Choose ${field.label.toLowerCase()}`
                        : `Choose ${field.label.toLowerCase()} (optional)`
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {field.options.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <input
                aria-label={field.label}
                required={field.required}
                placeholder={field.required ? undefined : "Optional"}
                type={field.type === "number" ? "number" : "text"}
                value={draft.details[field.label] ?? ""}
                onChange={(event) => updateDetail(field.label, event.target.value)}
              />
            )}
          </div>
        ))}
        <div className="form-field full">
          <span>
            Photos ({photos.length} of {PHOTO_MAX_COUNT})
          </span>
          {photos.length > 0 && (
            <div className="photo-editor">
              {photos.map((photo, index) => (
                <div
                  key={photo.key}
                  className={`photo-editor-item ${mainKey === photo.key ? "is-main" : ""}`}
                >
                  <span className="photo-editor-thumb">
                    {photo.preview ? <img src={photo.preview} alt={`Photo ${index + 1}`} /> : null}
                  </span>
                  <label>
                    <input
                      type="radio"
                      name="mainImage"
                      checked={mainKey === photo.key}
                      onChange={() => setMainKey(photo.key)}
                    />{" "}
                    Main photo
                  </label>
                  <button
                    type="button"
                    className="icon-action"
                    aria-label={`Remove photo ${index + 1}`}
                    onClick={() => removePhoto(photo.key)}
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
              ))}
            </div>
          )}
          <input
            className="file-input"
            type="file"
            multiple
            accept={PHOTO_ACCEPT}
            aria-label="Add photos"
            disabled={photos.length >= PHOTO_MAX_COUNT}
            onChange={addPhotos}
          />
          <small className="form-hint">
            Add two or more photos from different angles (front, back, side, close-up). JPEG, PNG or
            WebP, up to 5 MB each. The main photo is shown on product cards.
          </small>
        </div>
        <label className="choice-inline form-check">
          <input
            type="checkbox"
            checked={draft.featured}
            onChange={(event) => setDraft({ ...draft, featured: event.target.checked })}
          />{" "}
          Feature this product on the homepage
        </label>
      </div>
      {validationError && (
        <p className="inline-alert" role="alert">
          {validationError}
        </p>
      )}
      <div className="form-actions">
        <button className="button-primary" type="submit" disabled={busy}>
          <Check size={15} /> {busy ? "Saving…" : "Save product"}
        </button>
        <button className="button-quiet" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
