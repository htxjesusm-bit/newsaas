import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { PageBoundary } from './components/ui/ErrorBoundary';
import { applyBrand } from './config/brand';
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
installSmartCaseOnBlur();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PageBoundary><App /></PageBoundary>
  </StrictMode>,
);
