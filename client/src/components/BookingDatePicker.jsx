import React, { useState, useMemo, useEffect } from 'react';
import {
    format,
    startOfMonth,
    endOfMonth,
    startOfWeek,
    endOfWeek,
    eachDayOfInterval,
    addMonths,
    subMonths,
    isSameMonth,
    addDays,
} from 'date-fns';
import { vi, enUS } from 'date-fns/locale';
import { useLanguage } from '../context/LanguageContext';
import {
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
} from 'lucide-react';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

const FALLBACK_WEEKDAYS_VI = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const parseLocalDateStr = (dateStr) => {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
};

const formatDisplayDate = (dateStr, language) => {
    const dt = parseLocalDateStr(dateStr);
    if (!dt) return '';
    const isEn = language === 'en';
    const raw = format(dt, isEn ? 'EEEE, MMM dd, yyyy' : 'EEEE, dd/MM/yyyy', {
        locale: isEn ? enUS : vi,
    });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
};

const BookingDatePicker = ({
    id,
    value,
    onChange,
    minDateStr,
    maxDateStr,
    disabled = false,
    className = '',
}) => {
    const { t, language } = useLanguage();
    const [open, setOpen] = useState(false);

    const weekdays = useMemo(() => {
        const list = t('bookingExt.weekdays');
        return Array.isArray(list) ? list : FALLBACK_WEEKDAYS_VI;
    }, [t]);

    const todayObj = useMemo(
        () => parseLocalDateStr(minDateStr) || new Date(),
        [minDateStr]
    );
    const selectedObj = useMemo(() => parseLocalDateStr(value), [value]);

    const [viewMonth, setViewMonth] = useState(
        () => startOfMonth(selectedObj || todayObj)
    );

    useEffect(() => {
        if (selectedObj) {
            setViewMonth(startOfMonth(selectedObj));
        }
    }, [selectedObj]);

    const calendarDays = useMemo(() => {
        const monthStart = startOfMonth(viewMonth);
        const monthEnd = endOfMonth(viewMonth);
        const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
        const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
        return eachDayOfInterval({ start: gridStart, end: gridEnd });
    }, [viewMonth]);

    const minMonthStart = useMemo(
        () => startOfMonth(todayObj),
        [todayObj]
    );
    const maxMonthStart = useMemo(() => {
        const maxObj = parseLocalDateStr(maxDateStr);
        return maxObj ? startOfMonth(maxObj) : null;
    }, [maxDateStr]);

    const canPrevMonth = viewMonth > minMonthStart;
    const canNextMonth = !maxMonthStart || viewMonth < maxMonthStart;

    const tomorrowStr = useMemo(
        () => format(addDays(todayObj, 1), 'yyyy-MM-dd'),
        [todayObj]
    );

    const weekendStr = useMemo(() => {
        const dayOfWeek = todayObj.getDay(); // 0 = Sun, 6 = Sat
        if (dayOfWeek === 6) return format(todayObj, 'yyyy-MM-dd');
        if (dayOfWeek === 0) return format(todayObj, 'yyyy-MM-dd');
        const daysUntilSat = 6 - dayOfWeek;
        return format(addDays(todayObj, daysUntilSat), 'yyyy-MM-dd');
    }, [todayObj]);

    const handleSelectDate = (dateStr) => {
        if (minDateStr && dateStr < minDateStr) return;
        if (maxDateStr && dateStr > maxDateStr) return;
        onChange(dateStr);
        setOpen(false);
    };

    const relativeBadge = useMemo(() => {
        if (!value) return null;
        if (value === minDateStr) return t('booking.today');
        if (value === tomorrowStr) return t('booking.tomorrow');
        return null;
    }, [value, minDateStr, tomorrowStr, t]);

    const monthLabel = useMemo(() => {
        const isEn = language === 'en';
        const raw = format(viewMonth, isEn ? 'MMMM yyyy' : 'MMMM, yyyy', {
            locale: isEn ? enUS : vi,
        });
        return raw.charAt(0).toUpperCase() + raw.slice(1);
    }, [viewMonth, language]);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    id={id}
                    type="button"
                    disabled={disabled}
                    aria-expanded={open}
                    className={cn(
                        'h-11 w-full rounded-xl border border-input bg-background/50 dark:bg-input/30 px-3 sm:px-3.5 text-left text-xs sm:text-sm shadow-xs transition-all outline-none flex items-center justify-between gap-2 cursor-pointer',
                        'hover:border-orange-500/60 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
                        'disabled:opacity-50 disabled:pointer-events-none',
                        open && 'border-orange-500 ring-2 ring-orange-500/20',
                        className
                    )}
                >
                    <span className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                        <CalendarDays className="w-4 h-4 text-orange-500 shrink-0" />
                        {value ? (
                            <span className="font-semibold text-foreground truncate">
                                {formatDisplayDate(value, language)}
                            </span>
                        ) : (
                            <span className="text-muted-foreground font-normal truncate">
                                {t('bookingExt.datePlaceholder')}
                            </span>
                        )}
                    </span>

                    <span className="flex items-center gap-1.5 shrink-0">
                        {relativeBadge && (
                            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-600 dark:text-orange-400 text-[11px] font-bold">
                                {relativeBadge}
                            </span>
                        )}
                        <ChevronDown
                            className={cn(
                                'w-4 h-4 text-muted-foreground transition-transform duration-200',
                                open && 'rotate-180 text-orange-500'
                            )}
                        />
                    </span>
                </button>
            </PopoverTrigger>

            <PopoverContent
                align="start"
                sideOffset={6}
                className="w-[304px] sm:w-[320px] p-3.5 rounded-2xl border border-border/80 bg-popover shadow-xl"
            >
                {/* Header chuyển tháng */}
                <div className="flex items-center justify-between mb-3">
                    <button
                        type="button"
                        disabled={!canPrevMonth}
                        onClick={() => setViewMonth((m) => subMonths(m, 1))}
                        aria-label={t('bookingExt.prevMonthAria')}
                        className="w-8 h-8 rounded-lg border border-border/70 bg-background/60 hover:bg-muted flex items-center justify-center text-foreground disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>

                    <span className="text-sm font-bold text-foreground">
                        {monthLabel}
                    </span>

                    <button
                        type="button"
                        disabled={!canNextMonth}
                        onClick={() => setViewMonth((m) => addMonths(m, 1))}
                        aria-label={t('bookingExt.nextMonthAria')}
                        className="w-8 h-8 rounded-lg border border-border/70 bg-background/60 hover:bg-muted flex items-center justify-center text-foreground disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
                    >
                        <ChevronRight className="w-4 h-4" />
                    </button>
                </div>

                {/* Tiêu đề thứ trong tuần */}
                <div className="grid grid-cols-7 gap-1 mb-1.5">
                    {weekdays.map((wd, idx) => (
                        <div
                            key={wd}
                            className={cn(
                                'h-7 flex items-center justify-center text-[11px] font-bold select-none',
                                idx >= 5
                                    ? 'text-orange-600 dark:text-orange-400'
                                    : 'text-muted-foreground'
                            )}
                        >
                            {wd}
                        </div>
                    ))}
                </div>

                {/* Lưới ngày */}
                <div className="grid grid-cols-7 gap-1">
                    {calendarDays.map((day) => {
                        const dateStr = format(day, 'yyyy-MM-dd');
                        const inCurrentMonth = isSameMonth(day, viewMonth);
                        const isSelected = value === dateStr;
                        const isToday = dateStr === minDateStr;
                        const isDisabled =
                            Boolean(minDateStr && dateStr < minDateStr) ||
                            Boolean(maxDateStr && dateStr > maxDateStr);

                        return (
                            <button
                                key={dateStr}
                                type="button"
                                disabled={isDisabled}
                                onClick={() => handleSelectDate(dateStr)}
                                className={cn(
                                    'h-9 w-full rounded-lg text-xs font-semibold flex items-center justify-center transition-all relative select-none',
                                    isDisabled
                                        ? 'text-muted-foreground/30 cursor-not-allowed line-through'
                                        : isSelected
                                        ? 'bg-gradient-to-r from-orange-600 to-amber-600 text-white font-bold shadow-sm cursor-pointer'
                                        : isToday
                                        ? 'border border-orange-500/60 bg-orange-500/10 text-orange-600 dark:text-orange-400 font-bold hover:bg-orange-500/20 cursor-pointer'
                                        : inCurrentMonth
                                        ? 'text-foreground hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer'
                                        : 'text-muted-foreground/45 hover:bg-muted/60 cursor-pointer'
                                )}
                            >
                                {format(day, 'd')}
                            </button>
                        );
                    })}
                </div>

                {/* Phím tắt chọn nhanh trong lịch */}
                <div className="mt-3 pt-2.5 border-t border-border/60 flex items-center justify-between gap-1.5">
                    {[
                        { key: 'today', label: t('booking.today'), dateStr: minDateStr },
                        { key: 'tomorrow', label: t('booking.tomorrow'), dateStr: tomorrowStr },
                        { key: 'weekend', label: t('bookingExt.weekend'), dateStr: weekendStr },
                    ].map((quick) => {
                        const active = value === quick.dateStr;
                        return (
                            <button
                                key={quick.key}
                                type="button"
                                onClick={() => handleSelectDate(quick.dateStr)}
                                className={cn(
                                    'flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer text-center',
                                    active
                                        ? 'border-orange-500 bg-orange-500/15 text-orange-600 dark:text-orange-400'
                                        : 'border-border/70 bg-background/60 text-muted-foreground hover:text-foreground hover:border-orange-500/40'
                                )}
                            >
                                {quick.label}
                            </button>
                        );
                    })}
                </div>
            </PopoverContent>
        </Popover>
    );
};

export default BookingDatePicker;
