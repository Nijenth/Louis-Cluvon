// ============================================================
// FILE: frontend/src/pages/CollectionPage.tsx
//
// PURPOSE:
// The catalogue, with department tabs and search. Filters live
// in the URL (?department=MEN&search=suit), so links from the
// homepage open the right view and Back works as expected.
// ============================================================

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router";

import ProductGrid from "../components/ProductGrid";
import type { CatalogResponse, Product } from "../types/product";
import "./CollectionPage.css";
import { usePageTitle } from "../utils/usePageTitle";

const DEPARTMENTS = [
  { value: "", label: "All" },
  { value: "WOMEN", label: "Women" },
  { value: "MEN", label: "Men" },
  { value: "LEATHER_GOODS", label: "Leather Goods" },
] as const;

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; products: Product[] };

export default function CollectionPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const searchInput = useRef<HTMLInputElement>(null);

  const requested = searchParams.get("department") ?? "";
  const department = DEPARTMENTS.some((d) => d.value === requested) ? requested : "";
  const search = (searchParams.get("search") ?? "").slice(0, 80);
  const heading = DEPARTMENTS.find((d) => d.value === department && d.value)?.label ?? "Our Collection";
  usePageTitle(heading === "Our Collection" ? "Collection" : `${heading} Collection`);

  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [draft, setDraft] = useState(search);
  const [attempt, setAttempt] = useState(0);

  // The search icon on the homepage lands here with focus in the box.
  const focusSearch =
    typeof location.state === "object" &&
    location.state !== null &&
    "focusSearch" in location.state &&
    location.state.focusSearch === true;
  useEffect(() => {
    if (focusSearch) {
      searchInput.current?.focus();
    }
  }, [focusSearch]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ limit: "24" });
    if (department) query.set("department", department);
    if (search) query.set("search", search);

    void (async () => {
      setState({ status: "loading" });
      try {
        const response = await fetch(`/api/products?${query}`, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`API returned HTTP ${response.status}`);
        }
        const result = (await response.json()) as CatalogResponse;
        if (!Array.isArray(result.data)) {
          throw new Error("Invalid product data received");
        }
        setState({ status: "ready", products: result.data });
      } catch {
        if (!controller.signal.aborted) {
          setState({ status: "error" });
        }
      }
    })();

    return () => controller.abort();
  }, [department, search, attempt]);

  function updateFilters(next: { department?: string; search?: string }) {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    setSearchParams(params);
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilters({ search: draft.trim() });
  }

  function clearSearch() {
    setDraft("");
    updateFilters({ search: "" });
  }

  return (
    <main className="lc-collection">
      <header className="lc-collection__header">
        <p className="lc-collection__eyebrow">Louis Cluvon</p>
        <h1>{heading}</h1>
      </header>

      <div className="lc-collection__controls">
        <nav aria-label="Departments">
          <ul className="lc-collection__tabs">
            {DEPARTMENTS.map((d) => (
              <li key={d.label}>
                <Link
                  to={d.value ? `/collections?department=${d.value}` : "/collections"}
                  aria-current={d.value === department ? "page" : undefined}
                >
                  {d.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <form className="lc-collection__search" role="search" onSubmit={handleSearch}>
          <label htmlFor="lc-collection-search">Search the collection</label>
          <input
            id="lc-collection-search"
            ref={searchInput}
            type="search"
            placeholder="Search"
            maxLength={80}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit">Search</button>
        </form>
      </div>

      {search && (
        <p className="lc-collection__summary" role="status">
          Results for “{search}”{" "}
          <button type="button" onClick={clearSearch}>
            Clear search
          </button>
        </p>
      )}

      {state.status === "loading" && <p role="status">Loading products...</p>}

      {state.status === "error" && (
        <div role="alert" className="lc-collection__message">
          <p>We couldn't load the collection.</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {state.status === "ready" &&
        (state.products.length === 0 ? (
          <div className="lc-collection__message">
            <p>No pieces match{search ? ` “${search}”` : " this selection"}.</p>
            <Link to="/collections">View the whole collection</Link>
          </div>
        ) : (
          <ProductGrid products={state.products} />
        ))}
    </main>
  );
}
