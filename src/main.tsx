import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Prevent third-party browser extensions (e.g., MetaMask inpage.js) from
// triggering unhandled rejection noise inside the app window.
function isBrowserExtensionError(filename?: string, stack?: string, message?: string): boolean {
  const combined = `${filename ?? ''} ${stack ?? ''} ${message ?? ''}`;
  return (
    combined.includes('chrome-extension://') ||
    combined.includes('moz-extension://') ||
    combined.includes('Failed to connect to MetaMask')
  );
}

window.addEventListener(
  'unhandledrejection',
  (event) => {
    const reason = event.reason as { stack?: string; message?: string } | string | undefined;
    const stack = typeof reason === 'object' && reason ? reason.stack : undefined;
    const message =
      typeof reason === 'string'
        ? reason
        : typeof reason === 'object' && reason
          ? reason.message
          : undefined;
    if (isBrowserExtensionError(undefined, stack, message)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true
);

window.addEventListener(
  'error',
  (event) => {
    const stack = event.error instanceof Error ? event.error.stack : undefined;
    if (isBrowserExtensionError(event.filename, stack, event.message)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true
);

createRoot(document.getElementById('root')!).render(<App />);
