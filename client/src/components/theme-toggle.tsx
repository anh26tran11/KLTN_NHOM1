'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useLanguage } from '../context/LanguageContext';

export function ThemeToggle() {
    const { t } = useLanguage();
    const { resolvedTheme, setTheme } = useTheme();
    const isDark = resolvedTheme === 'dark';

    return (
        <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            title={isDark ? t('storefrontExt.switchLightTheme') : t('storefrontExt.switchDarkTheme')}
            aria-label={isDark ? t('storefrontExt.switchLightTheme') : t('storefrontExt.switchDarkTheme')}
            className="h-9 w-9 rounded-full border border-border/70 bg-card/80 hover:bg-muted text-foreground flex items-center justify-center transition-colors cursor-pointer shadow-2xs"
        >
            {isDark ? (
                <Sun className="h-4 w-4 text-amber-400" />
            ) : (
                <Moon className="h-4 w-4 text-foreground/80" />
            )}
        </button>
    );
}
