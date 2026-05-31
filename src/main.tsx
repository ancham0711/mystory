// Make window.fetch writable to bypass the "Cannot set property fetch of #<Window> which has only a getter" exception
try {
  let originalFetch = window.fetch;
  const descriptor = {
    get() {
      return originalFetch;
    },
    set(val: any) {
      originalFetch = val;
    },
    configurable: true,
    enumerable: true
  };
  Object.defineProperty(window, 'fetch', descriptor);
  if (typeof Window !== 'undefined' && Window.prototype) {
    Object.defineProperty(Window.prototype, 'fetch', descriptor);
  }
} catch (e) {
  console.warn("Failed to path global fetch descriptor in application entry point:", e);
}

import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
