import React from 'react';
import ReactDOM from 'react-dom/client';
import { onlineManager } from '@tanstack/react-query';
import App from './App.tsx';
import './index.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Root element not found');

// An offline PWA launch misses the initial offline event. Make the first
// online event a transition so failed startup queries can recover.
onlineManager.setOnline(navigator.onLine);

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
