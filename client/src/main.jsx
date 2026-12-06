import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { RouterProvider } from 'react-router-dom';
import router from './route/index.jsx';
import { Provider } from 'react-redux';
import { store } from './store/store.js';
import { ThemeProvider } from '@/components/adminDashboard/theme-provider';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { LanguageProvider } from './context/LanguageContext.jsx';

// Measure reserved scrollbar gutter when no modal overlay is active to prevent horizontal shift on modal open
const MODAL_OVERLAY_SELECTOR =
    "[data-slot='dialog-overlay'], [data-slot='alert-dialog-overlay'], [data-slot='sheet-overlay'], [data-slot='drawer-overlay'], [data-modal='true']";
const syncScrollbarWidth = () => {
    if (document.querySelector(MODAL_OVERLAY_SELECTOR)) return;
    const width = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    document.documentElement.style.setProperty('--scrollbar-width', `${width}px`);
};
requestAnimationFrame(syncScrollbarWidth);
window.addEventListener('load', syncScrollbarWidth);
window.addEventListener('resize', syncScrollbarWidth);

createRoot(document.getElementById('root')).render(
    // <StrictMode>
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}>
        <Provider store={store}>
            <LanguageProvider>
                <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
                    <RouterProvider router={router} />
                </ThemeProvider>
            </LanguageProvider>
        </Provider>
    </GoogleOAuthProvider>
    // </StrictMode>,
);
