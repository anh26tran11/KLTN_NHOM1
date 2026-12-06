import React from 'react';
import { Languages } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function LanguageToggle({ compact = false, className = '' }) {
    const { language, toggleLanguage, t } = useLanguage();

    return (
        <button
            type="button"
            onClick={toggleLanguage}
            data-testid="language-toggle"
            aria-label={t('header.switchLangAria')}
            title={t('header.switchLangAria')}
            className={`inline-flex items-center justify-center gap-1 rounded-full border border-border/80 bg-card/85 hover:bg-muted/80 text-foreground transition-colors cursor-pointer shrink-0 select-none whitespace-nowrap ${
                compact ? 'h-8 w-[70px] px-1.5 text-[11px]' : 'h-9 w-[80px] px-2 text-xs'
            } font-bold ${className}`}
        >
            <Languages className={compact ? 'w-3.5 h-3.5 shrink-0 text-primary' : 'w-4 h-4 shrink-0 text-primary'} />
            <span className="flex items-center gap-0.5 tracking-wide whitespace-nowrap">
                <span className={language === 'vi' ? 'text-primary' : 'text-muted-foreground/75'}>
                    VI
                </span>
                <span className="text-muted-foreground/50">/</span>
                <span className={language === 'en' ? 'text-primary' : 'text-muted-foreground/75'}>
                    EN
                </span>
            </span>
        </button>
    );
}
