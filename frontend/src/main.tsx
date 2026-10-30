import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
// React Router manages browser navigation.
import { BrowserRouter } from "react-router";

// SECTION: Start our React application.
// BrowserRouter makes routing available to every child component.

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);
