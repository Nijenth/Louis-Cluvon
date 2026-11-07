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

// SECTION: CUSTOMER LOGIN PAGE
import LoginPage from "./pages/LoginPage";

// SECTION: CUSTOMER REGISTER PAGE
import RegisterPage from "./pages/RegisterPage";

// SECTION: SHARED CUSTOMER AUTHENTICATION
import { AuthProvider } from "./auth/AuthProvider";

// SECTION: CUSTOMER ACCOUNT PAGE
import AccountPage from "./pages/AccountPage";

// SECTION: CUSTOMER ADDRESS BOOK
import AddressBookPage from "./pages/AddressBookPage";
import CheckoutPage from "./pages/CheckoutPage";
import OrdersPage from "./pages/OrdersPage";
import OrderDetailPage from "./pages/OrderDetailPage";

// SECTION 4: Route configuration.
function App() {
  const { pathname } = useLocation();

  return (
    <AuthProvider>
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

          {/* SECTION: CUSTOMER LOGIN ROUTE */}
          <Route path="/login" element={<LoginPage />} />

          {/* SECTION: CUSTOMER REGISTER ROUTE */}
          <Route path="/register" element={<RegisterPage />} />

          {/* SECTION: CUSTOMER ACCOUNT ROUTE */}
          <Route path="/account" element={<AccountPage />} />

          {/* SECTION: CUSTOMER SAVED ADDRESSES */}
          <Route
            path="/account/addresses"
            element={<AddressBookPage />}
          />

          {/* SECTION: CHECKOUT AND ORDERS */}
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/account/orders" element={<OrdersPage />} />
          <Route
            path="/account/orders/:orderNumber"
            element={<OrderDetailPage />}
          />

        </Routes>
      </CartProvider>
    </AuthProvider>
  );
}

export default App;