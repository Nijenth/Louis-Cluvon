// ============================================================
// FILE: frontend/src/App.tsx
//
// PURPOSE:
// Decide which page React displays based on the browser URL.
// ============================================================

// SECTION 1: React Router.
import { Routes, Route } from "react-router";

// SECTION 2: Our application pages.
import HomePage from "./pages/HomePage";
import CollectionPage from "./pages/CollectionPage";

// SECTION 3: Global application styles.
import "./App.css";

// Import the individual product details page.
import ProductDetailPage from "./pages/ProductDetailPage";

// SECTION: SHOPPING BAG PAGE
// Displays the customer's PostgreSQL-backed cart.
import ShoppingBagPage from "./pages/ShoppingBagPage";

import { CartProvider } from "./cart/CartProvider";

import SiteHeader from "./components/SiteHeader";
import { useLocation } from "react-router";

// SECTION 4: Route configuration.
function App() {
  const { pathname } = useLocation();

  return (
    <CartProvider>
      {/* Preserve the homepage's existing navigation design. */}
      {pathname !== "/" && <SiteHeader />}

      <Routes>
        <Route path="/" element={<HomePage />} />

        <Route
          path="/collections"
          element={<CollectionPage />}
        />

        <Route
          path="/products/:slug"
          element={<ProductDetailPage />}
        />

        <Route
          path="/bag"
          element={<ShoppingBagPage />}
        />
      </Routes>
    </CartProvider>
  );
}

export default App;