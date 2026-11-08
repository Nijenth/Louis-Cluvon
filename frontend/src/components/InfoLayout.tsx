// ============================================================
// FILE: frontend/src/components/InfoLayout.tsx
// PURPOSE: Shared layout for the text pages (Contact, FAQs,
// Privacy and so on), so they look like one family.
// ============================================================

import type { ReactNode } from "react";

import { usePageTitle } from "../utils/usePageTitle";

import "./InfoLayout.css";

type InfoLayoutProps = {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  children?: ReactNode;
};

export default function InfoLayout({ eyebrow, title, intro, children }: InfoLayoutProps) {
  usePageTitle(title);

  return (
    <main className="lc-info">
      <header className="lc-info__header">
        {eyebrow && <p className="lc-info__eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {intro && <div className="lc-info__intro">{intro}</div>}
      </header>
      {children && <div className="lc-info__body">{children}</div>}
    </main>
  );
}
