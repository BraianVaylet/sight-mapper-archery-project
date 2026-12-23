import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppRoot, createApp } from './app/app.js';
import { PwaUpdate } from './app/pwa-update.js';
import { I18nProvider } from './app/i18n.js';
import { browserChannel, browserStore } from './app/offline/browser.js';
import { applyTheme, usePreferences } from './app/preferences.js';
import './styles.css';

applyTheme(usePreferences.getState().theme);

const container = document.getElementById('root');
if (container === null) throw new Error('index.html has no #root');

const app = createApp({
  origin: import.meta.env.VITE_API_URL ?? '',
  store: browserStore(),
  channel: browserChannel(),
  // A clean start: whatever this tab still holds belongs to someone who is no longer signed in.
  onOwnerChangedElsewhere: () => window.location.reload(),
});
// The last moment a phone promises to run code before it may close the app.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void app.offline.flush();
});

createRoot(container).render(
  <StrictMode>
    <AppRoot app={app} />
    <I18nProvider>
      <PwaUpdate />
    </I18nProvider>
  </StrictMode>,
);
