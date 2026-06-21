import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

function App() {
  return (
    <main className="shell">
      <section className="card">
        <p className="eyebrow">Phase 1</p>
        <h1>AI Media Processing Service</h1>
        <p>Foundation scaffold is ready. Product screens will be implemented in the service phase.</p>
      </section>
    </main>
  );
}

const root = document.getElementById('root');

if (!root) {
  throw new Error('Root element not found');
}

createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
