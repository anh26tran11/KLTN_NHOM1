import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
    DEFAULT_LANGUAGE,
    STORAGE_KEY,
    SUPPORTED_LANGUAGES,
    translations,
} from '../i18n/translations';

const LanguageContext = createContext(null);

function getByPath(obj, path) {
    if (!obj || typeof path !== 'string') return undefined;
    return path.split('.').reduce((acc, part) => {
        if (acc && typeof acc === 'object' && Object.prototype.hasOwnProperty.call(acc, part)) {
            return acc[part];
        }
        return undefined;
    }, obj);
}

function interpolate(template, params) {
    if (typeof template !== 'string' || !params) return template;
    return template.replace(/\{(\w+)\}/g, (_, key) =>
        params[key] !== undefined && params[key] !== null ? String(params[key]) : `{${key}}`
    );
}

function readInitialLanguage() {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored && SUPPORTED_LANGUAGES.includes(stored)) {
            return stored;
        }
    } catch {
        // Ignore storage errors in restricted environments
    }
    return DEFAULT_LANGUAGE;
}

export function LanguageProvider({ children }) {
    const [language, setLanguageState] = useState(readInitialLanguage);

    useEffect(() => {
        document.documentElement.lang = language;
        try {
            localStorage.setItem(STORAGE_KEY, language);
        } catch {
            // Ignore storage errors
        }
    }, [language]);

    const setLanguage = useCallback((next) => {
        if (SUPPORTED_LANGUAGES.includes(next)) {
            setLanguageState(next);
        }
    }, []);

    const toggleLanguage = useCallback(() => {
        setLanguageState((prev) => (prev === 'vi' ? 'en' : 'vi'));
    }, []);

    const t = useCallback(
        (key, params) => {
            const current = getByPath(translations[language], key);
            if (current !== undefined) {
                return typeof current === 'string' ? interpolate(current, params) : current;
            }
            const fallback = getByPath(translations[DEFAULT_LANGUAGE], key);
            if (fallback !== undefined) {
                return typeof fallback === 'string' ? interpolate(fallback, params) : fallback;
            }
            return key;
        },
        [language]
    );

    const localize = useCallback(
        (doc, field) => {
            if (!doc || typeof doc !== 'object') return '';
            if (language === 'en') {
                const enVal = doc?.i18n?.en?.[field];
                if (typeof enVal === 'string' && enVal.trim().length > 0) {
                    return enVal.trim();
                }
            }
            const baseVal = doc?.[field];
            return typeof baseVal === 'string' ? baseVal : '';
        },
        [language]
    );

    const value = useMemo(
        () => ({
            language,
            setLanguage,
            toggleLanguage,
            t,
            localize,
        }),
        [language, setLanguage, toggleLanguage, t, localize]
    );

    return (
        <LanguageContext.Provider value={value}>
            {children}
        </LanguageContext.Provider>
    );
}

export function useLanguage() {
    const ctx = useContext(LanguageContext);
    if (!ctx) {
        return {
            language: DEFAULT_LANGUAGE,
            setLanguage: () => {},
            toggleLanguage: () => {},
            t: (key, params) => {
                const val = getByPath(translations[DEFAULT_LANGUAGE], key);
                if (val === undefined) return key;
                return typeof val === 'string' ? interpolate(val, params) : val;
            },
            localize: (doc, field) => (doc && typeof doc[field] === 'string' ? doc[field] : ''),
        };
    }
    return ctx;
}
