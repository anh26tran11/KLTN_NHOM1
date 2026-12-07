import * as React from 'react';
import { Calendar } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';

const formatIsoToDisplay = (iso) => {
    if (!iso || typeof iso !== 'string') return '';
    const datePart = iso.split('T')[0];
    const parts = datePart.split('-');
    if (parts.length !== 3) return datePart;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

// Masks iOS Safari's oversized native <input type="date"> layout box while keeping the native picker.
function DateInput({
    value = '',
    onChange,
    placeholder,
    min,
    max,
    name,
    id,
    disabled = false,
    required = false,
    error = false,
    className,
    'aria-label': ariaLabel,
}) {
    const { language } = useLanguage();
    const resolvedPlaceholder =
        placeholder || (language === 'en' ? 'Select date' : 'Chọn ngày');
    const normalizedValue = value ? String(value).split('T')[0] : '';
    const displayText = formatIsoToDisplay(normalizedValue);

    const handleClick = (e) => {
        if (disabled) return;
        if (typeof e.currentTarget.showPicker === 'function') {
            try {
                e.currentTarget.showPicker();
            } catch {
                // Ignore browsers that disallow showPicker() on non-gesture or already-open pickers
            }
        }
    };

    return (
        <div
            className={cn(
                'relative flex items-center h-10 w-full min-w-0 max-w-full rounded-xl border bg-background px-2.5 sm:px-3 text-xs sm:text-sm overflow-hidden transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/30',
                error ? 'border-destructive' : 'border-border/80',
                disabled && 'opacity-50 pointer-events-none',
                className
            )}
        >
            <span
                className={cn(
                    'flex-1 min-w-0 truncate tabular-nums',
                    displayText
                        ? 'text-foreground font-medium'
                        : 'text-muted-foreground font-normal'
                )}
            >
                {displayText || resolvedPlaceholder}
            </span>
            <Calendar
                aria-hidden="true"
                className="w-4 h-4 text-muted-foreground shrink-0 ml-1.5 pointer-events-none"
            />
            <input
                id={id}
                name={name}
                type="date"
                value={normalizedValue}
                onChange={onChange}
                onClick={handleClick}
                min={min || undefined}
                max={max || undefined}
                disabled={disabled}
                required={required}
                aria-label={ariaLabel || resolvedPlaceholder}
                className="absolute inset-0 w-full h-full min-w-0 max-w-full opacity-0 cursor-pointer appearance-none text-[16px]"
            />
        </div>
    );
}

export { DateInput };
