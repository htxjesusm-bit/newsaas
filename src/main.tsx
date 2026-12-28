import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { PageBoundary } from './components/ui/ErrorBoundary';
import { applyBrand } from './config/brand';
import { showTabIcon } from './config/tabIcon';
import { installSmartCaseOnBlur } from './core/text/blur';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/dashboard.css';
import './styles/projects.css';
import './styles/mapping.css';
import './styles/fiber.css';
import './styles/ops.css';
import './styles/resources.css';
import './styles/research.css';
import './styles/billing.css';
import './styles/site.css';

applyBrand();
if (!import.meta.env.VITE_BRAND_LOGO_URL) showTabIcon();
installSmartCaseOnBlur();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PageBoundary><App /></PageBoundary>
  </StrictMode>,
);
