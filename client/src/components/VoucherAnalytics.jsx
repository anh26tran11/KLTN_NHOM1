import React, { useState, useEffect, useCallback } from 'react';
import {
    TicketPercent,
    CheckCircle2,
    TrendingUp,
    Wallet,
    Award,
    CalendarRange,
    RefreshCw,
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { Card } from './ui/card';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from './ui/select';
import { useLanguage } from '@/context/LanguageContext';

const VoucherAnalytics = () => {
    const { t, language, localize } = useLanguage();
    const dateLocale = language === 'en' ? 'en-US' : 'vi-VN';
    const [loading, setLoading] = useState(true);
    const [overview, setOverview] = useState(null);
    const [topVouchers, setTopVouchers] = useState([]);
    const [usageTrend, setUsageTrend] = useState([]);
    const [selectedPeriod, setSelectedPeriod] = useState('7d');

    const fetchAnalytics = useCallback(async () => {
        try {
            setLoading(true);

            const [overviewRes, topRes, trendRes] = await Promise.all([
                Axios({ ...SummaryApi.voucher_analytics_overview }),
                Axios({
                    ...SummaryApi.voucher_analytics_top,
                    params: { limit: 5 },
                }),
                Axios({
                    ...SummaryApi.voucher_analytics_trend,
                    params: { period: selectedPeriod },
                }),
            ]);

            if (overviewRes.data.success) {
                setOverview(overviewRes.data.data);
            }
            if (topRes.data.success) {
                setTopVouchers(topRes.data.data.vouchers || []);
            }
            if (trendRes.data.success) {
                setUsageTrend(trendRes.data.data.trend || []);
            }
        } catch (error) {
            console.error('Error fetching voucher analytics:', error);
        } finally {
            setLoading(false);
        }
    }, [selectedPeriod]);

    useEffect(() => {
        fetchAnalytics();
    }, [fetchAnalytics]);

    if (loading) {
        return (
            <div className="p-12 bg-card rounded-xl border border-border/80 flex flex-col items-center justify-center text-muted-foreground">
                <RefreshCw className="w-6 h-6 animate-spin text-primary mb-2.5" />
                <span className="text-sm">
                    {t('adminVoucher.analytics.loading')}
                </span>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Overview KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-lg bg-primary/10 text-primary shrink-0">
                        <TicketPercent className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-xl font-bold text-foreground leading-tight">
                            {overview?.totalVouchers || 0}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('adminVoucher.analytics.totalVouchers')}
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400 leading-tight">
                            {overview?.activeVouchers || 0}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('adminVoucher.analytics.activeVouchers')}
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
                        <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-xl font-bold text-sky-600 dark:text-sky-400 leading-tight">
                            {overview?.totalUsage || 0}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('adminVoucher.analytics.totalUsage')}
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                        <Wallet className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl font-bold text-amber-600 dark:text-amber-400 leading-tight break-words">
                            {DisplayPriceInVND(overview?.totalSavings || 0)}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('adminVoucher.analytics.totalSavings')}
                        </div>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Top 5 Popular Vouchers */}
                <Card className="lg:col-span-5 p-5 sm:p-6 rounded-xl border border-border/80 shadow-xs space-y-4">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Award className="w-4 h-4 text-primary shrink-0" />
                            <h3 className="font-bold text-sm sm:text-base text-foreground">
                                {t('adminVoucher.analytics.top5Title')}
                            </h3>
                        </div>
                        {overview?.avgDiscountPerOrder > 0 && (
                            <span className="text-[11px] text-muted-foreground">
                                {t('adminVoucher.analytics.avgPerOrder')}{' '}
                                <strong className="text-foreground">
                                    {DisplayPriceInVND(
                                        overview.avgDiscountPerOrder
                                    )}
                                </strong>
                            </span>
                        )}
                    </div>

                    {topVouchers.length === 0 ? (
                        <div className="py-10 text-center space-y-2">
                            <div className="w-10 h-10 rounded-xl bg-muted mx-auto flex items-center justify-center text-muted-foreground">
                                <Award className="w-5 h-5" />
                            </div>
                            <p className="text-sm font-medium text-foreground">
                                {t('adminVoucher.analytics.emptyTopTitle')}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {t('adminVoucher.analytics.emptyTopDesc')}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            {topVouchers.map((voucher, index) => (
                                <div
                                    key={voucher.code || index}
                                    className="flex items-center justify-between gap-3 p-3.5 bg-muted/30 border border-border/70 rounded-xl hover:bg-muted/50 transition-colors"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="flex items-center justify-center w-7 h-7 bg-primary/15 text-primary rounded-lg font-bold text-xs shrink-0">
                                            #{index + 1}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-mono font-bold text-xs sm:text-sm text-foreground truncate">
                                                {voucher.code}
                                            </p>
                                            <p className="text-xs text-muted-foreground truncate">
                                                {localize(voucher, 'name') ||
                                                    t(
                                                        'adminVoucher.analytics.defaultPromoName'
                                                    )}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <p className="font-bold text-xs sm:text-sm text-primary">
                                            {t(
                                                'adminVoucher.analytics.usesCount',
                                                { count: voucher.usageCount }
                                            )}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            {t(
                                                'adminVoucher.analytics.discountPrefix'
                                            )}{' '}
                                            {DisplayPriceInVND(
                                                voucher.totalSavings || 0
                                            )}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>

                {/* Usage Trend */}
                <Card className="lg:col-span-7 p-4 sm:p-6 rounded-xl border border-border/80 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <CalendarRange className="w-4 h-4 text-primary shrink-0" />
                            <h3 className="font-bold text-sm sm:text-base text-foreground">
                                {t('adminVoucher.analytics.trendTitle')}
                            </h3>
                        </div>

                        <div className="w-full sm:w-40">
                            <Select
                                value={selectedPeriod}
                                onValueChange={setSelectedPeriod}
                            >
                                <SelectTrigger className="w-full data-[size=default]:h-9 rounded-xl bg-background text-xs sm:text-sm">
                                    <SelectValue
                                        placeholder={t(
                                            'adminVoucher.analytics.periodPlaceholder'
                                        )}
                                    />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="7d">
                                        {t('adminVoucher.analytics.period7d')}
                                    </SelectItem>
                                    <SelectItem value="30d">
                                        {t('adminVoucher.analytics.period30d')}
                                    </SelectItem>
                                    <SelectItem value="90d">
                                        {t('adminVoucher.analytics.period90d')}
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    {usageTrend.length === 0 ? (
                        <div className="py-10 text-center space-y-2">
                            <div className="w-10 h-10 rounded-xl bg-muted mx-auto flex items-center justify-center text-muted-foreground">
                                <CalendarRange className="w-5 h-5" />
                            </div>
                            <p className="text-sm font-medium text-foreground">
                                {t('adminVoucher.analytics.emptyTrendTitle')}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {t('adminVoucher.analytics.emptyTrendDesc')}
                            </p>
                        </div>
                    ) : (
                        <div className="rounded-xl border border-border/70 overflow-hidden">
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs sm:text-sm">
                                    <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[10px] sm:text-[11px] font-bold">
                                        <tr>
                                            <th className="text-left py-2.5 sm:py-3 px-2 sm:px-4">
                                                {t(
                                                    'adminVoucher.analytics.colDate'
                                                )}
                                            </th>
                                            <th className="text-right py-2.5 sm:py-3 px-2 sm:px-4">
                                                {t(
                                                    'adminVoucher.analytics.colUsage'
                                                )}
                                            </th>
                                            <th className="text-right py-2.5 sm:py-3 px-2 sm:px-4">
                                                {t(
                                                    'adminVoucher.analytics.colTotalDiscount'
                                                )}
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/60">
                                        {usageTrend.map((item) => (
                                            <tr
                                                key={item.date}
                                                className="hover:bg-muted/30 transition-colors"
                                            >
                                                <td className="py-2.5 px-2 sm:px-4 font-medium text-foreground whitespace-nowrap">
                                                    {new Date(
                                                        item.date
                                                    ).toLocaleDateString(
                                                        dateLocale
                                                    )}
                                                </td>
                                                <td className="text-right py-2.5 px-2 sm:px-4 font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                                                    {t(
                                                        'adminVoucher.analytics.usesCount',
                                                        {
                                                            count: item.usageCount,
                                                        }
                                                    )}
                                                </td>
                                                <td className="text-right py-2.5 px-2 sm:px-4 font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                                    {DisplayPriceInVND(
                                                        item.totalSavings || 0
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </Card>
            </div>
        </div>
    );
};

export default VoucherAnalytics;
