import React, { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';
import { vi, enUS } from 'date-fns/locale';
import {
    Search,
    FileSpreadsheet,
    FileText,
    FilterX,
    Receipt,
    Wallet,
    TrendingUp,
    TrendingDown,
    BarChart3,
    LineChart as LineChartIcon,
    PieChart as PieChartIcon,
    Calendar,
    X,
    ShoppingBag,
} from 'lucide-react';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { toast } from 'react-hot-toast';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { fetchAllOrders } from '../store/orderSlice';
import { Bar, Line, Pie } from 'react-chartjs-2';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    LineElement,
    PointElement,
    ArcElement,
    Title,
    Tooltip,
    Legend,
    Filler,
} from 'chart.js';

import Loading from '../components/Loading';
import { Input } from '@/components/ui/input';
import { DateInput } from '@/components/ui/date-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { useLanguage } from '@/context/LanguageContext';

ChartJS.register(
    CategoryScale,
    LinearScale,
    BarElement,
    LineElement,
    PointElement,
    ArcElement,
    Title,
    Tooltip,
    Legend,
    Filler
);

const toAsciiVi = (str = '') =>
    String(str)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D');

const isPaidValidOrder = (order) =>
    (Boolean(order?.isPaid) ||
        ['Đã thanh toán', 'paid', 'PAID'].includes(order?.payment_status)) &&
    order?.status !== 'cancelled' &&
    order?.payment_status !== 'Đã hủy';

const formatCompactVnd = (value, millionSuffix = 'tr') => {
    const num = Number(value) || 0;
    if (num >= 1_000_000) {
        const tr = num / 1_000_000;
        return `${Number.isInteger(tr) ? tr : tr.toFixed(1)}${millionSuffix}`;
    }
    if (num >= 1_000) {
        return `${Math.round(num / 1_000)}k`;
    }
    return `${num}`;
};

const OrdersTab = () => {
    const { t, language, localize } = useLanguage();
    const dateLocale = language === 'en' ? enUS : vi;
    const millionSuffix = t('adminReports.compactMillion');

    const statusOptions = [
        { value: 'ALL', label: t('adminReports.statusAll') },
        { value: 'Đã thanh toán', label: t('adminReports.statusPaid') },
        { value: 'Chờ thanh toán', label: t('adminReports.statusAwaitingPayment') },
        { value: 'Đang chờ thanh toán', label: t('adminReports.statusPendingPayment') },
        { value: 'Đã hủy', label: t('adminReports.statusCancelled') },
    ];

    const periodPresets = [
        { key: 'today', label: t('adminReports.periodToday') },
        { key: '7days', label: t('adminReports.period7Days') },
        { key: '30days', label: t('adminReports.period30Days') },
        { key: 'thismonth', label: t('adminReports.periodThisMonth') },
        { key: 'all', label: t('adminReports.periodAll') },
        { key: 'custom', label: t('adminReports.periodCustom') },
    ];

    const formatPaymentStatus = React.useCallback(
        (raw) => {
            if (!raw) return t('adminReports.statusUnknown');
            switch (raw) {
                case 'Đã thanh toán':
                case 'paid':
                case 'PAID':
                    return t('adminReports.statusPaid');
                case 'Chờ thanh toán':
                    return t('adminReports.statusAwaitingPayment');
                case 'Đang chờ thanh toán':
                case 'pending':
                    return t('adminReports.statusPendingPayment');
                case 'Đã hủy':
                case 'cancelled':
                    return t('adminReports.statusCancelled');
                default:
                    return raw;
            }
        },
        [t]
    );

    const dishBarChartOptions = React.useMemo(
        () => ({
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: 'rgba(24, 24, 27, 0.94)',
                    titleColor: '#fafafa',
                    bodyColor: '#e4e4e7',
                    borderColor: 'rgba(174, 77, 31, 0.35)',
                    borderWidth: 1,
                    padding: 10,
                    callbacks: {
                        label: (ctx) =>
                            t('adminReports.tooltipRevenue', {
                                value: DisplayPriceInVND(ctx.parsed.y),
                            }),
                    },
                },
            },
            scales: {
                x: {
                    ticks: {
                        color: '#a8a29e',
                        font: { size: 10 },
                        maxRotation: 0,
                        minRotation: 0,
                        autoSkip: false,
                        callback: function (value) {
                            const label = String(
                                this.getLabelForValue(value) || ''
                            );
                            return label.length > 12
                                ? `${label.slice(0, 11)}…`
                                : label;
                        },
                    },
                    grid: { display: false },
                },
                y: {
                    beginAtZero: true,
                    ticks: {
                        color: '#a8a29e',
                        font: { size: 10 },
                        callback: (v) => formatCompactVnd(v, millionSuffix),
                    },
                    grid: {
                        color: 'rgba(168, 162, 158, 0.12)',
                    },
                },
            },
        }),
        [t, millionSuffix]
    );

    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { allOrders: orders = [], loading } = useSelector(
        (state) => state.orders
    );
    const user = useSelector((state) => state.user);
    const canAccessReports = user?.role === 'MANAGER';
    const [dateRange, setDateRange] = useState('30days');
    const [chartType, setChartType] = useState('bar');

    const [filters, setFilters] = useState(() => {
        const today = new Date();
        return {
            search: '',
            status: '',
            startDate: `${format(subDays(today, 30), 'yyyy-MM-dd')}T00:00:00`,
            endDate: `${format(today, 'yyyy-MM-dd')}T23:59:59`,
        };
    });
    const [dateError, setDateError] = useState('');

    useEffect(() => {
        const loadOrders = async () => {
            const accessToken = localStorage.getItem('accesstoken');
            if (!accessToken || !canAccessReports) {
                navigate('/dashboard/profile');
                return;
            }

            try {
                await dispatch(fetchAllOrders(filters)).unwrap();
            } catch (error) {
                if (error?.response?.status !== 401) {
                    toast.error(error || t('adminReports.errLoadOrders'));
                }
            }
        };

        loadOrders();
    }, [dispatch, canAccessReports, navigate, filters, t]);

    useEffect(() => {
        let startDate = '';
        let endDate = '';
        const today = new Date();

        switch (dateRange) {
            case 'today':
                startDate = format(today, 'yyyy-MM-dd');
                endDate = format(today, 'yyyy-MM-dd');
                break;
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
                startDate = '';
                endDate = '';
                break;
            case 'custom':
                return;
            default:
                startDate = '';
                endDate = '';
        }

        setDateError('');
        setFilters((prev) => ({
            ...prev,
            startDate: startDate ? `${startDate}T00:00:00` : '',
            endDate: endDate ? `${endDate}T23:59:59` : '',
        }));
    }, [dateRange]);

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

    const filteredOrders = React.useMemo(() => {
        let result = [...orders];

        if (filters.search.trim()) {
            const searchLower = filters.search.trim().toLowerCase();
            result = result.filter((order) => {
                const searchFields = [
                    order.orderId,
                    order.paymentId,
                    order.userId?.name,
                    order.userId?.email,
                    order.userId?.mobile,
                    order.payment_status,
                    formatPaymentStatus(order.payment_status),
                    order.product_details?.name,
                    localize(order.product_details, 'name'),
                ].filter(Boolean);

                return searchFields.some((field) =>
                    String(field).toLowerCase().includes(searchLower)
                );
            });
        }

        if (filters.status) {
            result = result.filter(
                (order) => order.payment_status === filters.status
            );
        }

        if (filters.startDate) {
            const start = new Date(filters.startDate);
            result = result.filter(
                (order) => new Date(order.createdAt) >= start
            );
        }

        if (filters.endDate) {
            const end = new Date(filters.endDate);
            end.setHours(23, 59, 59, 999);
            result = result.filter((order) => new Date(order.createdAt) <= end);
        }

        return result;
    }, [orders, filters, formatPaymentStatus, localize]);

    const { totalRevenue, orderCount, totalItemsSold } = React.useMemo(() => {
        const uniqueOrderKeys = new Set();
        let revenue = 0;
        let itemsSold = 0;

        filteredOrders.forEach((order) => {
            const logicalKey = String(
                order.paymentId || order.orderId || order._id
            );
            uniqueOrderKeys.add(logicalKey);
            if (isPaidValidOrder(order)) {
                revenue += Number(order.totalAmt) || 0;
                itemsSold += Number(order.quantity) || 1;
            }
        });

        return {
            totalRevenue: revenue,
            orderCount: uniqueOrderKeys.size,
            totalItemsSold: itemsSold,
        };
    }, [filteredOrders]);

    const hasActiveFilters = Boolean(
        filters.search.trim() || filters.status || dateRange !== '30days'
    );

    const resetFilters = () => {
        const today = new Date();
        setFilters({
            search: '',
            status: '',
            startDate: `${format(subDays(today, 30), 'yyyy-MM-dd')}T00:00:00`,
            endDate: `${format(today, 'yyyy-MM-dd')}T23:59:59`,
        });
        setDateRange('30days');
        setDateError('');
    };

    const exportToExcel = () => {
        if (filteredOrders.length === 0) {
            toast.error(t('adminReports.errNoExcelOrders'));
            return;
        }
        const data = filteredOrders.map((order, idx) => ({
            [t('adminReports.excelColNo')]: idx + 1,
            [t('adminReports.excelColOrderId')]: order.orderId,
            [t('adminReports.excelColCreatedAt')]: format(
                new Date(order.createdAt),
                'dd/MM/yyyy HH:mm',
                { locale: dateLocale }
            ),
            [t('adminReports.excelColCustomer')]:
                order.userId?.name || t('adminReports.dineInGuest'),
            [t('adminReports.excelColDish')]:
                localize(order.product_details, 'name') ||
                order.product_details?.name ||
                '',
            [t('adminReports.excelColQty')]: order.quantity || 1,
            [t('adminReports.excelColTotal')]: order.totalAmt || 0,
            [t('adminReports.excelColStatus')]: formatPaymentStatus(
                order.payment_status
            ),
        }));

        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(
            wb,
            ws,
            t('adminReports.excelSheetOrders')
        );
        XLSX.writeFile(
            wb,
            `${t('adminReports.excelFilePrefix')}-${new Date().toISOString().split('T')[0]}.xlsx`
        );
        toast.success(t('adminReports.toastExcelSuccess'));
    };

    const exportToPdf = () => {
        if (filteredOrders.length === 0) {
            toast.error(t('adminReports.errNoPdfOrders'));
            return;
        }
        try {
            const doc = new jsPDF();

            doc.setFontSize(18);
            doc.setTextColor(30, 41, 59);
            doc.text('RESTOHUB RESTAURANT', 14, 20);

            doc.setFontSize(13);
            doc.setTextColor(234, 88, 12);
            doc.text(toAsciiVi(t('adminReports.pdfTitle')), 14, 28);

            doc.setFontSize(9);
            doc.setTextColor(100, 116, 139);
            doc.text(
                toAsciiVi(
                    t('adminReports.pdfExportedAt', {
                        date: format(new Date(), 'dd/MM/yyyy HH:mm'),
                    })
                ),
                14,
                34
            );

            doc.setFontSize(10);
            doc.setTextColor(30, 41, 59);
            doc.text(
                toAsciiVi(
                    t('adminReports.pdfSummaryLine', {
                        revenue: toAsciiVi(DisplayPriceInVND(totalRevenue)),
                        orders: orderCount,
                        items: totalItemsSold,
                    })
                ),
                14,
                42
            );

            const rows = filteredOrders.map((order, idx) => [
                idx + 1,
                toAsciiVi(order.orderId || 'N/A'),
                order.createdAt
                    ? format(new Date(order.createdAt), 'dd/MM/yyyy HH:mm')
                    : '-',
                toAsciiVi(order.userId?.name || t('adminReports.dineInGuest')),
                toAsciiVi(
                    localize(order.product_details, 'name') ||
                        order.product_details?.name ||
                        'N/A'
                ),
                order.quantity || 1,
                toAsciiVi(DisplayPriceInVND(order.totalAmt || 0)),
                toAsciiVi(formatPaymentStatus(order.payment_status)),
            ]);

            autoTable(doc, {
                startY: 48,
                head: [
                    [
                        t('adminReports.pdfColNo'),
                        t('adminReports.pdfColOrderId'),
                        t('adminReports.pdfColTime'),
                        t('adminReports.pdfColCustomer'),
                        t('adminReports.pdfColDish'),
                        t('adminReports.pdfColQty'),
                        t('adminReports.pdfColAmount'),
                        t('adminReports.pdfColStatus'),
                    ],
                ],
                body: rows,
                styles: { fontSize: 8, cellPadding: 2.2 },
                headStyles: {
                    fillColor: [234, 88, 12],
                    textColor: [255, 255, 255],
                    fontStyle: 'bold',
                },
                alternateRowStyles: { fillColor: [248, 250, 252] },
            });

            doc.save(
                `${t('adminReports.pdfFilePrefix')}-${new Date().toISOString().split('T')[0]}.pdf`
            );
            toast.success(t('adminReports.toastPdfSuccess'));
        } catch (error) {
            console.error('Error generating PDF:', error);
            toast.error(t('adminReports.errExportPdf'));
        }
    };

    const chartData = React.useMemo(() => {
        const chronological = [...filteredOrders].sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
        );

        const ordersByDate = chronological.reduce((acc, order) => {
            const date = format(new Date(order.createdAt), 'dd/MM');
            if (!acc[date]) {
                acc[date] = { date, total: 0, count: 0, orderIds: new Set() };
            }
            const logicalKey = String(
                order.paymentId || order.orderId || order._id
            );
            if (!acc[date].orderIds.has(logicalKey)) {
                acc[date].orderIds.add(logicalKey);
                acc[date].count += 1;
            }
            if (isPaidValidOrder(order)) {
                acc[date].total += Number(order.totalAmt) || 0;
            }
            return acc;
        }, {});

        const statusCounts = filteredOrders.reduce((acc, order) => {
            const status = formatPaymentStatus(order.payment_status);
            acc[status] = (acc[status] || 0) + 1;
            return acc;
        }, {});

        const productSales = filteredOrders.reduce((acc, order) => {
            if (!isPaidValidOrder(order)) return acc;
            const productName =
                localize(order.product_details, 'name') ||
                order.product_details?.name ||
                t('adminReports.unknownDish');
            if (!acc[productName]) {
                acc[productName] = { name: productName, total: 0, count: 0 };
            }
            acc[productName].total += Number(order.totalAmt) || 0;
            acc[productName].count += Number(order.quantity) || 0;
            return acc;
        }, {});

        const sortedProducts = Object.values(productSales).sort(
            (a, b) => b.total - a.total
        );
        const topProducts = sortedProducts.slice(0, 5);
        const lowProducts = [...sortedProducts]
            .sort((a, b) => a.total - b.total)
            .slice(0, 5);

        return {
            salesData: {
                labels: Object.values(ordersByDate).map((item) => item.date),
                datasets: [
                    {
                        label: t('adminReports.datasetRevenueVnd'),
                        data: Object.values(ordersByDate).map(
                            (item) => item.total
                        ),
                        borderColor: '#ae4d1f',
                        backgroundColor: 'rgba(174, 77, 31, 0.85)',
                        borderRadius: 6,
                        tension: 0.35,
                        fill: true,
                        yAxisID: 'y',
                    },
                    {
                        label: t('adminReports.datasetOrderCount'),
                        data: Object.values(ordersByDate).map(
                            (item) => item.count
                        ),
                        borderColor: '#10b981',
                        backgroundColor: 'rgba(16, 185, 129, 0.75)',
                        borderRadius: 6,
                        tension: 0.35,
                        yAxisID: 'y1',
                    },
                ],
            },
            statusData: {
                labels: Object.keys(statusCounts),
                datasets: [
                    {
                        data: Object.values(statusCounts),
                        backgroundColor: [
                            'rgba(16, 185, 129, 0.8)',
                            'rgba(174, 77, 31, 0.85)',
                            'rgba(190, 18, 60, 0.8)',
                            'rgba(56, 189, 248, 0.8)',
                            'rgba(167, 139, 250, 0.8)',
                        ],
                        borderColor: [
                            '#10b981',
                            '#ae4d1f',
                            '#be123c',
                            '#38bdf8',
                            '#a78bfa',
                        ],
                        borderWidth: 1.5,
                    },
                ],
            },
            productsData: {
                labels: topProducts.map((item) => item.name),
                datasets: [
                    {
                        label: t('adminReports.datasetRevenue'),
                        data: topProducts.map((item) => item.total),
                        backgroundColor: 'rgba(174, 77, 31, 0.85)',
                        borderColor: '#ae4d1f',
                        borderWidth: 1,
                        borderRadius: 6,
                    },
                ],
            },
            lowProductsData: {
                labels: lowProducts.map((item) => item.name),
                datasets: [
                    {
                        label: t('adminReports.datasetRevenue'),
                        data: lowProducts.map((item) => item.total),
                        backgroundColor: 'rgba(190, 18, 60, 0.85)',
                        borderColor: '#be123c',
                        borderWidth: 1,
                        borderRadius: 6,
                    },
                ],
            },
            topProductsList: topProducts,
            lowProductsList: lowProducts,
        };
    }, [filteredOrders, formatPaymentStatus, localize, t]);

    const mainChartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
            mode: 'index',
            intersect: false,
        },
        plugins: {
            legend: {
                position: 'top',
                labels: {
                    color: '#a8a29e',
                    usePointStyle: true,
                    boxWidth: 8,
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
                    label: function (context) {
                        const label = context.dataset.label || '';
                        if (context.parsed.y === null) return label;
                        return context.dataset.yAxisID === 'y1'
                            ? t('adminReports.tooltipOrdersUnit', {
                                  label,
                                  count: context.parsed.y,
                              })
                            : `${label}: ${DisplayPriceInVND(context.parsed.y)}`;
                    },
                },
            },
        },
        scales: {
            x: {
                ticks: { color: '#a8a29e', font: { size: 11 } },
                grid: { color: 'rgba(168, 162, 158, 0.12)' },
            },
            y: {
                type: 'linear',
                display: true,
                position: 'left',
                beginAtZero: true,
                ticks: {
                    color: '#c25927',
                    font: { size: 11 },
                    callback: (v) => formatCompactVnd(v, millionSuffix),
                },
                grid: { color: 'rgba(168, 162, 158, 0.12)' },
            },
            y1: {
                type: 'linear',
                display: true,
                position: 'right',
                beginAtZero: true,
                grid: { drawOnChartArea: false },
                ticks: {
                    color: '#10b981',
                    precision: 0,
                    stepSize: 1,
                    font: { size: 11 },
                },
            },
        },
    };

    const renderChart = () => {
        if (chartType === 'bar') {
            return <Bar data={chartData.salesData} options={mainChartOptions} />;
        }
        if (chartType === 'line') {
            const lineData = {
                ...chartData.salesData,
                datasets: chartData.salesData.datasets.map((ds, idx) => ({
                    ...ds,
                    backgroundColor:
                        idx === 0
                            ? 'rgba(174, 77, 31, 0.2)'
                            : 'rgba(16, 185, 129, 0.2)',
                })),
            };
            return <Line data={lineData} options={mainChartOptions} />;
        }
        return (
            <div className="max-w-sm mx-auto h-full flex items-center justify-center">
                <Pie
                    data={chartData.statusData}
                    options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                position: 'bottom',
                                labels: {
                                    color: '#a8a29e',
                                    usePointStyle: true,
                                    padding: 16,
                                    font: { size: 12, weight: '600' },
                                },
                            },
                            tooltip: {
                                backgroundColor: 'rgba(24, 24, 27, 0.94)',
                                callbacks: {
                                    label: function (context) {
                                        const label = context.label || '';
                                        const value = context.raw || 0;
                                        const total =
                                            context.dataset.data.reduce(
                                                (a, b) => a + b,
                                                0
                                            ) || 1;
                                        const pct = Math.round(
                                            (value / total) * 100
                                        );
                                        return t('adminReports.tooltipPieItem', {
                                            label,
                                            value,
                                            pct,
                                        });
                                    },
                                },
                            },
                        },
                    }}
                />
            </div>
        );
    };

    return (
        <div className="space-y-3.5 sm:space-y-4 min-w-0">
            {/* Unified Filter & Export Toolbar */}
            <div className="rounded-2xl sm:rounded-xl border border-border/80 bg-card p-3 sm:p-4 space-y-2.5 sm:space-y-3 shadow-xs">
                {/* Mobile-first compact Date Range + Export Actions + Quick Presets Strip */}
                <div className="sm:hidden space-y-2.5">
                    <div className="space-y-1">
                        <div className="grid grid-cols-2 gap-2">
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
                        </div>
                        {dateError && (
                            <p className="text-[11px] text-rose-500 font-medium">
                                {dateError}
                            </p>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                        <Button
                            type="button"
                            onClick={exportToExcel}
                            className="h-10 rounded-xl text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shadow-none cursor-pointer w-full justify-center"
                        >
                            <FileSpreadsheet className="w-4 h-4 shrink-0" />
                            <span>{t('adminReports.exportExcel')}</span>
                        </Button>
                        <Button
                            type="button"
                            onClick={exportToPdf}
                            className="h-10 rounded-xl text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer w-full justify-center"
                        >
                            <FileText className="w-4 h-4 shrink-0" />
                            <span>{t('adminReports.exportPdf')}</span>
                        </Button>
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pt-0.5">
                        {periodPresets.map((preset) => {
                            const active = dateRange === preset.key;
                            return (
                                <button
                                    key={preset.key}
                                    type="button"
                                    onClick={() => setDateRange(preset.key)}
                                    className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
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

                {/* Desktop Row 1: Quick Period Pills + Export Actions */}
                <div className="hidden sm:flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-muted-foreground mr-1 inline-flex items-center gap-1.5 shrink-0">
                            <Calendar className="w-3.5 h-3.5" />{' '}
                            {t('adminReports.reportPeriodLabel')}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {periodPresets.map((preset) => {
                                const active = dateRange === preset.key;
                                return (
                                    <button
                                        key={preset.key}
                                        type="button"
                                        onClick={() => setDateRange(preset.key)}
                                        className={`h-9 px-3.5 rounded-xl text-sm font-semibold transition-all cursor-pointer whitespace-nowrap text-center ${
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

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                            type="button"
                            onClick={exportToExcel}
                            className="h-9 px-3.5 rounded-xl text-sm font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shadow-none cursor-pointer justify-center"
                        >
                            <FileSpreadsheet className="w-4 h-4" />
                            <span>{t('adminReports.exportExcel')}</span>
                        </Button>
                        <Button
                            type="button"
                            onClick={exportToPdf}
                            className="h-9 px-3.5 rounded-xl text-sm font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer justify-center"
                        >
                            <FileText className="w-4 h-4" />
                            <span>{t('adminReports.exportPdf')}</span>
                        </Button>
                    </div>
                </div>

                {/* Desktop Custom Date Picker Row (only when custom selected) */}
                {dateRange === 'custom' && (
                    <div className="hidden sm:grid pt-2.5 border-t border-border/60 grid-cols-2 gap-3">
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

                {/* Row 2: Search + Status Filter + Fixed Reset */}
                <div className="pt-2.5 border-t border-border/60 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                        <Input
                            type="text"
                            placeholder={t(
                                'adminReports.ordersSearchPlaceholder'
                            )}
                            className="w-full pl-9 sm:pl-10 pr-8 h-9 sm:h-10 text-xs sm:text-sm rounded-xl bg-background"
                            value={filters.search}
                            onChange={(e) =>
                                setFilters((prev) => ({
                                    ...prev,
                                    search: e.target.value,
                                }))
                            }
                        />
                        {filters.search && (
                            <button
                                type="button"
                                onClick={() =>
                                    setFilters((prev) => ({
                                        ...prev,
                                        search: '',
                                    }))
                                }
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-2 sm:contents">
                        <Select
                            value={filters.status || 'ALL'}
                            onValueChange={(val) =>
                                setFilters((prev) => ({
                                    ...prev,
                                    status: val === 'ALL' ? '' : val,
                                }))
                            }
                        >
                            <SelectTrigger className="flex-1 min-w-0 sm:flex-none sm:w-56 h-9 sm:h-10 rounded-xl bg-background text-xs sm:text-sm shrink-0">
                                <SelectValue
                                    placeholder={t(
                                        'adminReports.paymentStatusPlaceholder'
                                    )}
                                />
                            </SelectTrigger>
                            <SelectContent>
                                {statusOptions.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <Button
                            type="button"
                            variant="outline"
                            disabled={!hasActiveFilters}
                            onClick={resetFilters}
                            className="h-9 sm:h-10 px-3 sm:px-3.5 has-[>svg]:px-2.5 sm:has-[>svg]:px-3 text-xs sm:text-sm font-medium rounded-xl cursor-pointer shrink-0"
                        >
                            <FilterX className="w-4 h-4" />
                            <span>{t('adminReports.reset')}</span>
                        </Button>
                    </div>
                </div>
            </div>

            {/* 4 Modern KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            {t('adminReports.kpiTotalRevenue')}
                        </p>
                        <p
                            className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold tabular-nums text-primary truncate"
                            title={DisplayPriceInVND(totalRevenue)}
                        >
                            {DisplayPriceInVND(totalRevenue)}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            {t('adminReports.kpiTotalRevenueSub')}
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-primary/15 text-primary items-center justify-center shrink-0">
                        <Wallet className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            {t('adminReports.kpiTotalOrders')}
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold tabular-nums text-foreground truncate">
                            {t('adminReports.kpiTotalOrdersVal', {
                                count: orderCount,
                            })}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            {t('adminReports.kpiTotalOrdersSub')}
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-primary/15 text-primary items-center justify-center shrink-0">
                        <Receipt className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            {t('adminReports.kpiAvgOrderValue')}
                        </p>
                        <p
                            className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400 truncate"
                            title={
                                orderCount > 0
                                    ? DisplayPriceInVND(
                                          totalRevenue / orderCount
                                      )
                                    : '0 ₫'
                            }
                        >
                            {orderCount > 0
                                ? DisplayPriceInVND(totalRevenue / orderCount)
                                : '0 ₫'}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            {t('adminReports.kpiAvgOrderValueSub')}
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-500 items-center justify-center shrink-0">
                        <TrendingUp className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            {t('adminReports.kpiItemsSold')}
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold tabular-nums text-sky-600 dark:text-sky-400 truncate">
                            {t('adminReports.kpiItemsSoldVal', {
                                count: totalItemsSold,
                            })}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            {t('adminReports.kpiItemsSoldSub', {
                                shown: filteredOrders.length,
                                total: orders.length,
                            })}
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-sky-500/15 text-sky-500 items-center justify-center shrink-0">
                        <ShoppingBag className="w-5 h-5" />
                    </div>
                </div>
            </div>

            {/* Main Revenue & Order Volume Chart */}
            <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-xl border border-border/80 bg-card text-foreground shadow-xs space-y-3 sm:space-y-4 min-w-0">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                        <h2 className="text-[15px] sm:text-lg font-bold text-foreground leading-snug">
                            {t('adminReports.ordersChartTitle')}
                        </h2>
                        <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5">
                            {t('adminReports.ordersChartSub')}
                        </p>
                    </div>

                    <div className="flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70 w-full lg:w-auto shrink-0">
                        {[
                            {
                                key: 'bar',
                                label: t('adminReports.chartBar'),
                                icon: BarChart3,
                            },
                            {
                                key: 'line',
                                label: t('adminReports.chartLine'),
                                icon: LineChartIcon,
                            },
                            {
                                key: 'pie',
                                label: t('adminReports.chartPie'),
                                icon: PieChartIcon,
                            },
                        ].map((item) => {
                            const Icon = item.icon;
                            const active = chartType === item.key;
                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => setChartType(item.key)}
                                    className={`flex-1 lg:flex-initial h-8 px-1.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                                        active
                                            ? 'bg-primary text-primary-foreground shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    <Icon className="w-3.5 h-3.5 shrink-0" />
                                    <span>{item.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="h-56 sm:h-80">
                    {loading ? (
                        <div className="flex items-center justify-center h-full">
                            <Loading />
                        </div>
                    ) : filteredOrders.length > 0 ? (
                        renderChart()
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full px-4 text-center text-muted-foreground border border-dashed border-border/70 rounded-xl bg-muted/10">
                            <BarChart3 className="w-10 h-10 mb-2 opacity-40" />
                            <p className="text-sm font-semibold text-foreground">
                                {t('adminReports.ordersEmptyTitle')}
                            </p>
                            <p className="text-xs mt-0.5">
                                {t('adminReports.ordersEmptySub')}
                            </p>
                        </div>
                    )}
                </div>
            </Card>

            {/* Top Selling & Low Selling Dishes (PB18) */}
            {chartData.topProductsList.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
                    <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-xl border border-border/80 bg-card text-foreground shadow-xs space-y-3 min-w-0">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 sm:gap-2">
                            <div className="flex items-center gap-2">
                                <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
                                <h2 className="text-[15px] sm:text-base font-bold text-foreground">
                                    {t('adminReports.topDishesTitle')}
                                </h2>
                            </div>
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold border border-amber-500/25 shrink-0">
                                {t('adminReports.topDishesBadge')}
                            </span>
                        </div>

                        <div className="h-44 sm:h-52">
                            <Bar
                                data={chartData.productsData}
                                options={dishBarChartOptions}
                            />
                        </div>

                        <div className="overflow-x-auto text-xs border-0 sm:border sm:border-border/60 sm:rounded-xl">
                            <table className="w-full text-left">
                                <thead className="border-b border-border/70 sm:border-b-0 sm:bg-muted/40 text-muted-foreground uppercase text-[10px] sm:text-[11px]">
                                    <tr>
                                        <th className="py-2 pr-2 sm:px-3 font-semibold">
                                            {t('adminReports.colDish')}
                                        </th>
                                        <th className="py-2 px-2 sm:px-3 text-center font-semibold whitespace-nowrap">
                                            {t('adminReports.colQtySold')}
                                        </th>
                                        <th className="py-2 pl-2 sm:px-3 text-right font-semibold whitespace-nowrap">
                                            {t('adminReports.colRevenue')}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/50">
                                    {chartData.topProductsList.map((p, idx) => (
                                        <tr
                                            key={idx}
                                            className="hover:bg-muted/20"
                                        >
                                            <td className="py-2.5 pr-2 sm:py-2 sm:px-3 font-semibold text-foreground leading-snug">
                                                <span className="line-clamp-2">
                                                    {idx + 1}. {p.name}
                                                </span>
                                            </td>
                                            <td className="py-2.5 px-2 sm:py-2 sm:px-3 text-center text-primary font-bold tabular-nums whitespace-nowrap">
                                                {p.count}
                                            </td>
                                            <td className="py-2.5 pl-2 sm:py-2 sm:px-3 text-right font-bold text-foreground tabular-nums whitespace-nowrap">
                                                {DisplayPriceInVND(p.total)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>

                    <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-xl border border-rose-500/30 bg-card text-foreground shadow-xs space-y-3 min-w-0">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 sm:gap-2">
                            <div className="flex items-center gap-2">
                                <TrendingDown className="w-4 h-4 sm:w-5 sm:h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                                <h2 className="text-[15px] sm:text-base font-bold text-foreground">
                                    {t('adminReports.lowDishesTitle')}
                                </h2>
                            </div>
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 font-semibold border border-rose-500/25 shrink-0">
                                {t('adminReports.lowDishesBadge')}
                            </span>
                        </div>

                        <div className="h-44 sm:h-52">
                            <Bar
                                data={chartData.lowProductsData}
                                options={dishBarChartOptions}
                            />
                        </div>

                        <div className="overflow-x-auto text-xs border-0 sm:border sm:border-border/60 sm:rounded-xl">
                            <table className="w-full text-left">
                                <thead className="border-b border-border/70 sm:border-b-0 sm:bg-muted/40 text-muted-foreground uppercase text-[10px] sm:text-[11px]">
                                    <tr>
                                        <th className="py-2 pr-2 sm:px-3 font-semibold">
                                            {t('adminReports.colDish')}
                                        </th>
                                        <th className="py-2 px-2 sm:px-3 text-center font-semibold whitespace-nowrap">
                                            {t('adminReports.colQtySold')}
                                        </th>
                                        <th className="py-2 pl-2 sm:px-3 text-right font-semibold whitespace-nowrap">
                                            {t('adminReports.colRevenue')}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/50">
                                    {chartData.lowProductsList.map((p, idx) => (
                                        <tr
                                            key={idx}
                                            className="hover:bg-muted/20"
                                        >
                                            <td className="py-2.5 pr-2 sm:py-2 sm:px-3 font-semibold text-foreground leading-snug">
                                                <span className="line-clamp-2">
                                                    {idx + 1}. {p.name}
                                                </span>
                                            </td>
                                            <td className="py-2.5 px-2 sm:py-2 sm:px-3 text-center text-rose-600 dark:text-rose-400 font-bold tabular-nums whitespace-nowrap">
                                                {p.count}
                                            </td>
                                            <td className="py-2.5 pl-2 sm:py-2 sm:px-3 text-right font-bold text-foreground tabular-nums whitespace-nowrap">
                                                {DisplayPriceInVND(p.total)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </div>
            )}
        </div>
    );
};

export default OrdersTab;
