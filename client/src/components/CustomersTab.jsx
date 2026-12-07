import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';
import {
    Calendar,
    Users,
    UserPlus,
    Repeat,
    ShoppingBag,
    FilterX,
    RefreshCw,
    Trophy,
    TrendingUp,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Line } from 'react-chartjs-2';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DateInput } from '@/components/ui/date-input';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { useLanguage } from '@/context/LanguageContext';

const buildRangeFilters = (range) => {
    const today = new Date();
    let startDate = '';
    let endDate = '';

    switch (range) {
        case '7days':
            startDate = format(subDays(today, 7), 'yyyy-MM-dd');
            endDate = format(today, 'yyyy-MM-dd');
            break;
        case '30days':
            startDate = format(subDays(today, 30), 'yyyy-MM-dd');
            endDate = format(today, 'yyyy-MM-dd');
            break;
        case 'thismonth':
            startDate = format(startOfMonth(today), 'yyyy-MM-dd');
            endDate = format(endOfMonth(today), 'yyyy-MM-dd');
            break;
        case 'all':
        default:
            startDate = '';
            endDate = '';
            break;
    }

    return {
        startDate: startDate ? `${startDate}T00:00:00` : '',
        endDate: endDate ? `${endDate}T23:59:59` : '',
    };
};

const CustomersTab = () => {
    const { t } = useLanguage();
    const periodPresets = [
        { key: '7days', label: t('adminReports.period7Days') },
        { key: '30days', label: t('adminReports.period30Days') },
        { key: 'thismonth', label: t('adminReports.periodThisMonth') },
        { key: 'all', label: t('adminReports.periodAllTime') },
        { key: 'custom', label: t('adminReports.periodCustom') },
    ];
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [customerData, setCustomerData] = useState(null);
    const [dateRange, setDateRange] = useState('30days');
    const [filters, setFilters] = useState(() => buildRangeFilters('30days'));
    const [dateError, setDateError] = useState('');

    useEffect(() => {
        if (dateRange === 'custom') return;
        const nextFilters = buildRangeFilters(dateRange);
        setDateError('');
        setFilters((prev) =>
            prev.startDate === nextFilters.startDate &&
            prev.endDate === nextFilters.endDate
                ? prev
                : nextFilters
        );
    }, [dateRange]);

    const loadCustomerAnalytics = useCallback(async () => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken) {
            navigate('/login');
            return;
        }

        try {
            setLoading(true);
            const params = new URLSearchParams();
            if (filters.startDate) params.append('startDate', filters.startDate);
            if (filters.endDate) params.append('endDate', filters.endDate);

            const queryStr = params.toString();
            const response = await Axios({
                ...SummaryApi.customer_analytics,
                url: queryStr
                    ? `${SummaryApi.customer_analytics.url}?${queryStr}`
                    : SummaryApi.customer_analytics.url,
            });

            if (response.data.success) {
                setCustomerData(response.data.data);
            }
        } catch (error) {
            toast.error(
                error?.response?.data?.message ||
                    t('adminReports.errLoadCustomers')
            );
        } finally {
            setLoading(false);
        }
    }, [filters, navigate, t]);

    useEffect(() => {
        loadCustomerAnalytics();
    }, [loadCustomerAnalytics]);

    const handleCustomDateChange = (field, rawDate) => {
        const formatted =
            field === 'startDate'
                ? rawDate
                    ? `${rawDate}T00:00:00`
                    : ''
                : rawDate
                  ? `${rawDate}T23:59:59`
                  : '';

        const next = { ...filters, [field]: formatted };
        if (next.startDate && next.endDate) {
            if (new Date(next.startDate) > new Date(next.endDate)) {
                setDateError(t('adminReports.dateRangeError'));
                return;
            }
        }
        setDateError('');
        if (dateRange !== 'custom') {
            setDateRange('custom');
        }
        setFilters(next);
    };

    const resetFilters = () => {
        setDateRange('30days');
        setFilters(buildRangeFilters('30days'));
        setDateError('');
    };

    const customerGrowthChartData =
        customerData?.customerGrowth?.length > 0
            ? {
                  labels: customerData.customerGrowth.map((item) => {
                      const [year, month] = String(item.month).split('-');
                      return month && year
                          ? t('adminReports.monthPrefix', { month, year })
                          : item.month;
                  }),
                  datasets: [
                      {
                          label: t('adminReports.datasetNewCustomers'),
                          data: customerData.customerGrowth.map(
                              (item) => item.count
                          ),
                          borderColor: '#ae4d1f',
                          backgroundColor: 'rgba(174, 77, 31, 0.2)',
                          pointBackgroundColor: '#ae4d1f',
                          pointRadius: 4,
                          fill: true,
                          tension: 0.35,
                      },
                  ],
              }
            : null;

    const chartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                labels: {
                    color: '#a8a29e',
                    usePointStyle: true,
                    font: { size: 12, weight: '600' },
                },
            },
            tooltip: {
                backgroundColor: 'rgba(24, 24, 27, 0.94)',
                titleColor: '#fafafa',
                bodyColor: '#e4e4e7',
                borderColor: 'rgba(174, 77, 31, 0.35)',
                borderWidth: 1,
                padding: 10,
                callbacks: {
                    label: (ctx) =>
                        t('adminReports.tooltipNewCustomers', {
                            count: ctx.parsed.y,
                        }),
                },
            },
        },
        scales: {
            x: {
                ticks: { color: '#a8a29e', font: { size: 11 } },
                grid: { color: 'rgba(168, 162, 158, 0.12)' },
            },
            y: {
                beginAtZero: true,
                ticks: {
                    color: '#a8a29e',
                    precision: 0,
                    stepSize: 1,
                    font: { size: 11 },
                },
                grid: { color: 'rgba(168, 162, 158, 0.12)' },
            },
        },
    };

    const getRankBadgeClass = (idx) => {
        if (idx === 0)
            return 'bg-amber-500/20 text-amber-700 dark:text-amber-400 border-amber-500/40';
        if (idx === 1)
            return 'bg-slate-400/20 text-slate-600 dark:text-slate-300 border-slate-400/40';
        if (idx === 2)
            return 'bg-orange-700/20 text-orange-700 dark:text-orange-400 border-orange-600/40';
        return 'bg-muted text-muted-foreground border-border';
    };

    const periodLabel =
        periodPresets.find((p) => p.key === dateRange)?.label ||
        t('adminReports.periodInRange');

    return (
        <div className="space-y-3.5 sm:space-y-4 min-w-0">
            {/* Compact One-Line Period Filter Toolbar */}
            <div className="rounded-2xl sm:rounded-xl border border-border/80 bg-card p-3 sm:p-4 space-y-2.5 sm:space-y-3 shadow-xs">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-1.5">
                        <span className="text-xs font-semibold text-muted-foreground sm:mr-1 inline-flex items-center gap-1.5 shrink-0">
                            <Calendar className="w-3.5 h-3.5" />{' '}
                            {t('adminReports.analysisPeriodLabel')}
                        </span>
                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto">
                            {periodPresets.map((preset) => {
                                const active = dateRange === preset.key;
                                return (
                                    <button
                                        key={preset.key}
                                        type="button"
                                        onClick={() => setDateRange(preset.key)}
                                        className={`h-9 px-2.5 sm:px-3.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap text-center ${
                                            preset.key === 'custom'
                                                ? 'col-span-2 sm:col-span-1'
                                                : ''
                                        } ${
                                            active
                                                ? 'bg-primary text-primary-foreground shadow-xs'
                                                : 'bg-background hover:bg-muted/70 text-muted-foreground hover:text-foreground border border-border/70'
                                        }`}
                                    >
                                        {preset.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2.5 sm:gap-2 w-full sm:w-auto shrink-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={loadCustomerAnalytics}
                            disabled={loading}
                            className="h-9 px-3.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer w-full sm:w-auto justify-center"
                        >
                            <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                    loading ? 'animate-spin text-primary' : ''
                                }`}
                            />
                            <span>{t('adminReports.refresh')}</span>
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={dateRange === '30days'}
                            onClick={resetFilters}
                            className="h-9 px-3.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer w-full sm:w-auto justify-center"
                        >
                            <FilterX className="w-3.5 h-3.5" />
                            <span>{t('adminReports.reset')}</span>
                        </Button>
                    </div>
                </div>

                {dateRange === 'custom' && (
                    <div className="pt-2.5 border-t border-border/60 grid grid-cols-2 gap-2 sm:gap-3">
                        <div className="space-y-1 min-w-0">
                            <label className="text-xs font-semibold text-muted-foreground">
                                {t('adminReports.fromDate')}
                            </label>
                            <DateInput
                                placeholder={t('adminReports.fromDate')}
                                aria-label={t('adminReports.fromDate')}
                                error={Boolean(dateError)}
                                value={filters.startDate?.split('T')[0] || ''}
                                onChange={(e) =>
                                    handleCustomDateChange(
                                        'startDate',
                                        e.target.value
                                    )
                                }
                                max={filters.endDate?.split('T')[0] || ''}
                            />
                        </div>
                        <div className="space-y-1 min-w-0">
                            <label className="text-xs font-semibold text-muted-foreground">
                                {t('adminReports.toDate')}
                            </label>
                            <DateInput
                                placeholder={t('adminReports.toDate')}
                                aria-label={t('adminReports.toDate')}
                                error={Boolean(dateError)}
                                value={filters.endDate?.split('T')[0] || ''}
                                onChange={(e) =>
                                    handleCustomDateChange(
                                        'endDate',
                                        e.target.value
                                    )
                                }
                                min={filters.startDate?.split('T')[0] || ''}
                            />
                            {dateError && (
                                <p className="text-xs text-rose-500 font-medium">
                                    {dateError}
                                </p>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* 4 Modern KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            {t('adminReports.kpiTotalCustomers')}
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold sm:font-bold tabular-nums text-foreground truncate">
                            {customerData?.summary?.totalCustomers ?? 0}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            {t('adminReports.kpiActiveOrderingSub', {
                                count:
                                    customerData?.summary
                                        ?.activeOrderingCustomers ?? 0,
                            })}
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-primary/15 text-primary items-center justify-center shrink-0">
                        <Users className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            {t('adminReports.kpiNewCustomers')}
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold sm:font-bold tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
                            {customerData?.summary?.newCustomers ?? 0}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            {t('adminReports.kpiPeriodSub', {
                                period: periodLabel,
                            })}
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-500 items-center justify-center shrink-0">
                        <UserPlus className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            {t('adminReports.kpiReturningCustomers')}
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold sm:font-bold tabular-nums text-sky-600 dark:text-sky-400 truncate">
                            {customerData?.summary?.returningCustomers ?? 0}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            {t('adminReports.kpiReturningSub')}
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-sky-500/15 text-sky-500 items-center justify-center shrink-0">
                        <Repeat className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            {t('adminReports.kpiAvgOrdersPerCustomer')}
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold sm:font-bold tabular-nums text-primary truncate">
                            {customerData?.summary?.avgOrdersPerCustomer ?? 0}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            {t('adminReports.kpiAvgOrdersSub')}
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-primary/15 text-primary items-center justify-center shrink-0">
                        <ShoppingBag className="w-5 h-5" />
                    </div>
                </div>
            </div>

            {loading ? (
                <Card className="py-14 px-4 text-center text-muted-foreground rounded-xl bg-card border-border/80">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2.5" />
                    <p className="text-sm font-medium">
                        {t('adminReports.loadingCustomers')}
                    </p>
                </Card>
            ) : !customerData ? (
                <Card className="py-14 px-4 text-center text-muted-foreground border-dashed rounded-xl bg-card/50">
                    <p className="text-sm font-semibold">
                        {t('adminReports.errCustomersData')}
                    </p>
                </Card>
            ) : (
                <>
                    {/* Top Customers Ranking Cards */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
                        {/* Top by Orders */}
                        <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-xl border border-border/80 bg-card text-foreground shadow-xs space-y-3 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
                                    <div className="min-w-0">
                                        <h2 className="text-[15px] sm:text-base font-bold text-foreground">
                                            {t('adminReports.topByOrdersTitle')}
                                        </h2>
                                        <p className="text-[11px] sm:text-xs text-muted-foreground">
                                            {t('adminReports.topByOrdersSub')}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {customerData.topByOrders?.length > 0 ? (
                                <div className="overflow-x-auto border-0 sm:border sm:border-border/60 sm:rounded-xl">
                                    <table className="w-full text-xs sm:text-sm">
                                        <thead className="border-b border-border/70 sm:border-b-0 sm:bg-muted/40 text-muted-foreground text-[10px] sm:text-xs uppercase">
                                            <tr>
                                                <th className="text-left py-2 pr-2 sm:py-2.5 sm:px-3 w-10 sm:w-14">
                                                    {t('adminReports.colRank')}
                                                </th>
                                                <th className="text-left py-2 px-1.5 sm:py-2.5 sm:px-3">
                                                    {t(
                                                        'adminReports.colCustomer'
                                                    )}
                                                </th>
                                                <th className="text-right py-2 pl-2 sm:py-2.5 sm:px-3 whitespace-nowrap">
                                                    {t('adminReports.colOrders')}
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/50">
                                            {customerData.topByOrders.map(
                                                (customer, index) => (
                                                    <tr
                                                        key={customer.userId}
                                                        className="hover:bg-muted/20 transition-colors"
                                                    >
                                                        <td className="py-2.5 pr-2 sm:px-3">
                                                            <span
                                                                className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-extrabold border ${getRankBadgeClass(
                                                                    index
                                                                )}`}
                                                            >
                                                                #{index + 1}
                                                            </span>
                                                        </td>
                                                        <td className="py-2.5 px-1.5 sm:px-3 min-w-0">
                                                            <p className="font-semibold text-foreground truncate max-w-[140px] sm:max-w-[200px]">
                                                                {customer.name}
                                                            </p>
                                                            <p className="text-[11px] sm:text-xs text-muted-foreground truncate max-w-[140px] sm:max-w-[200px]">
                                                                {customer.email}
                                                            </p>
                                                        </td>
                                                        <td className="text-right py-2.5 pl-2 sm:px-3 font-extrabold text-primary tabular-nums whitespace-nowrap">
                                                            {t(
                                                                'adminReports.ordersCountUnit',
                                                                {
                                                                    count: customer.orderCount,
                                                                }
                                                            )}
                                                        </td>
                                                    </tr>
                                                )
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <div className="py-9 px-4 text-center border border-dashed border-border/70 rounded-xl bg-muted/10 text-muted-foreground">
                                    <ShoppingBag className="w-8 h-8 mx-auto mb-2 opacity-40" />
                                    <p className="text-xs sm:text-sm font-semibold text-foreground">
                                        {t(
                                            'adminReports.emptyMemberOrdersTitle'
                                        )}
                                    </p>
                                    <p className="text-xs mt-0.5">
                                        {t('adminReports.emptyAllTimeHint')}
                                    </p>
                                </div>
                            )}
                        </Card>

                        {/* Top by Revenue */}
                        <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-xl border border-border/80 bg-card text-foreground shadow-xs space-y-3 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-500 shrink-0" />
                                    <div className="min-w-0">
                                        <h2 className="text-[15px] sm:text-base font-bold text-foreground">
                                            {t(
                                                'adminReports.topByRevenueTitle'
                                            )}
                                        </h2>
                                        <p className="text-[11px] sm:text-xs text-muted-foreground">
                                            {t('adminReports.topByRevenueSub')}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {customerData.topByRevenue?.length > 0 ? (
                                <div className="overflow-x-auto border-0 sm:border sm:border-border/60 sm:rounded-xl">
                                    <table className="w-full text-xs sm:text-sm">
                                        <thead className="border-b border-border/70 sm:border-b-0 sm:bg-muted/40 text-muted-foreground text-[10px] sm:text-xs uppercase">
                                            <tr>
                                                <th className="text-left py-2 pr-2 sm:py-2.5 sm:px-3 w-10 sm:w-14">
                                                    {t('adminReports.colRank')}
                                                </th>
                                                <th className="text-left py-2 px-1.5 sm:py-2.5 sm:px-3">
                                                    {t(
                                                        'adminReports.colCustomer'
                                                    )}
                                                </th>
                                                <th className="text-right py-2 pl-2 sm:py-2.5 sm:px-3 whitespace-nowrap">
                                                    {t(
                                                        'adminReports.colTotalSpent'
                                                    )}
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/50">
                                            {customerData.topByRevenue.map(
                                                (customer, index) => (
                                                    <tr
                                                        key={customer.userId}
                                                        className="hover:bg-muted/20 transition-colors"
                                                    >
                                                        <td className="py-2.5 pr-2 sm:px-3">
                                                            <span
                                                                className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-extrabold border ${getRankBadgeClass(
                                                                    index
                                                                )}`}
                                                            >
                                                                #{index + 1}
                                                            </span>
                                                        </td>
                                                        <td className="py-2.5 px-1.5 sm:px-3 min-w-0">
                                                            <p className="font-semibold text-foreground truncate max-w-[130px] sm:max-w-[200px]">
                                                                {customer.name}
                                                            </p>
                                                            <p className="text-[11px] sm:text-xs text-muted-foreground truncate max-w-[130px] sm:max-w-[200px]">
                                                                {customer.email}
                                                            </p>
                                                        </td>
                                                        <td className="text-right py-2.5 pl-2 sm:px-3 font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                                                            {DisplayPriceInVND(
                                                                customer.totalRevenue
                                                            )}
                                                        </td>
                                                    </tr>
                                                )
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <div className="py-9 px-4 text-center border border-dashed border-border/70 rounded-xl bg-muted/10 text-muted-foreground">
                                    <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                                    <p className="text-xs sm:text-sm font-semibold text-foreground">
                                        {t(
                                            'adminReports.emptyMemberRevenueTitle'
                                        )}
                                    </p>
                                    <p className="text-xs mt-0.5">
                                        {t('adminReports.emptyAllTimeHint')}
                                    </p>
                                </div>
                            )}
                        </Card>
                    </div>

                    {/* Customer Growth Chart */}
                    <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-xl border border-border/80 bg-card text-foreground shadow-xs space-y-3 min-w-0">
                        <div className="flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
                            <div className="min-w-0">
                                <h2 className="text-[15px] sm:text-base font-bold text-foreground">
                                    {t('adminReports.customerGrowthTitle')}
                                </h2>
                                <p className="text-[11px] sm:text-xs text-muted-foreground">
                                    {t('adminReports.customerGrowthSub')}
                                </p>
                            </div>
                        </div>

                        <div className="h-56 sm:h-64">
                            {customerGrowthChartData ? (
                                <Line
                                    data={customerGrowthChartData}
                                    options={chartOptions}
                                />
                            ) : (
                                <div className="flex items-center justify-center h-full text-sm text-muted-foreground border border-dashed border-border/70 rounded-xl">
                                    {t('adminReports.emptyGrowthData')}
                                </div>
                            )}
                        </div>
                    </Card>
                </>
            )}
        </div>
    );
};

export default CustomersTab;
