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

// SECTION 4: Route configuration.
function App() {
  return (
    <Routes>

      {/* Homepage: http://localhost:5173/ */}
      <Route
        path="/"
        element={<HomePage />}
      />

      {/* Catalog: http://localhost:5173/collections */}
      <Route
        path="/collections"
        element={<CollectionPage />}
      />

      <Route
        path="/products/:slug"
        element={<ProductDetailPage />}
      />

    </Routes>
  );
}

export default App;