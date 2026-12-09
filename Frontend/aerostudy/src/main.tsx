import React from 'react';
import ReactDOM from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './styles/base.css';
import './styles/aero.css';
import App from './App';

// The app routes on the URL hash; the server answers every path with this page, so drop stray paths/queries like /xyz or /?tab=bogus.
if (window.location.pathname !== '/' || window.location.search) {
  window.history.replaceState(null, '', `/${window.location.hash}`);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
