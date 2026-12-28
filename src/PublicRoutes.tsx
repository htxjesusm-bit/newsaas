import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { FeaturesPage, SolutionsPage, FaqPage, ContactPage } from '@/features/site/Pages';
import { LegalPage } from '@/features/site/Legal';
import { DataDeletionPage } from '@/features/site/DataDeletion';
import { GuidePage } from '@/features/guides/GuidePage';
import { GUIDES } from '@/features/guides/content';
import { Pricing } from '@/features/billing/Pricing';
import { Landing } from '@/features/landing/Landing';

/** The pages anyone can read, at the addresses listed in src/config/pages.ts. `children` are the routes only the running app has. */
export function PublicRoutes({ children }: { children?: ReactNode }) {
  return (
    <Routes>
      <Route path="home" element={<Landing />} />
      <Route path="features" element={<FeaturesPage />} />
      <Route path="solutions" element={<SolutionsPage />} />
      <Route path="faq" element={<FaqPage />} />
      <Route path="contact" element={<ContactPage />} />
      <Route path="pricing" element={<Pricing />} />
      {GUIDES.map((g) => <Route key={g.path} path={g.path.slice(1)} element={<GuidePage guide={g} />} />)}
      <Route path="acceptable-use" element={<LegalPage kind="acceptable-use" />} />
      <Route path="terms" element={<LegalPage kind="terms" />} />
      <Route path="privacy" element={<LegalPage kind="privacy" />} />
      <Route path="refund-policy" element={<LegalPage kind="refund" />} />
      <Route path="cookie-policy" element={<LegalPage kind="cookies" />} />
      <Route path="data-deletion" element={<DataDeletionPage />} />
      {children ?? <Route path="/" element={<Landing />} />}
    </Routes>
  );
}
