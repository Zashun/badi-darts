import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

// Allow free screen rotation on tablets/phones where browsers honor JS orientation unlock
try {
  screen.orientation?.unlock?.();
} catch {
  // Ignore unsupported orientation API errors
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
