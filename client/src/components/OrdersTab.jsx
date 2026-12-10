import React, { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';
import { vi, enUS } from 'date-fns/locale';
import {
    FileSpreadsheet,
    FileText,
    Receipt,
    Wallet,
    TrendingUp,
    TrendingDown,
    BarChart3,
    LineChart as LineChartIcon,
    PieChart as PieChartIcon,
    Calendar,
    ShoppingBag,
    ArrowUpDown,
    ArrowUp,
    ArrowDown,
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
import { DateInput } from '@/components/ui/date-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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

const compareDishes = (a, b, key, direction) => {
    const primaryDiff = direction === 'asc' ? a[key] - b[key] : b[key] - a[key];
    if (primaryDiff !== 0) return primaryDiff;
    const secondaryKey = key === 'total' ? 'count' : 'total';
    return direction === 'asc'
        ? a[secondaryKey] - b[secondaryKey]
        : b[secondaryKey] - a[secondaryKey];
};

const getOrderRevenue = (order) =>
    Math.max(0, Number(order?.totalAmt) || 0) +
    Math.max(0, Number(order?.depositAmount) || 0);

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

    const buildDishBarChartOptions = React.useCallback(
        (metric) => ({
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
                            metric === 'count'
                                ? t('adminReports.tooltipQtySold', {
                                      count: ctx.parsed.y,
                                  })
                                : t('adminReports.tooltipRevenue', {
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
                    ticks:
                        metric === 'count'
                            ? {
                                  color: '#a8a29e',
                                  font: { size: 10 },
                                  precision: 0,
                              }
                            : {
                                  color: '#a8a29e',
                                  font: { size: 10 },
                                  callback: (v) =>
                                      formatCompactVnd(v, millionSuffix),
                              },
                    grid: {
                        color: 'rgba(168, 162, 158, 0.12)',
                    },
                },
            },
        }),
        [t, millionSuffix]
    );

    const revenueDishBarChartOptions = React.useMemo(
        () => buildDishBarChartOptions('total'),
        [buildDishBarChartOptions]
    );
    const qtyDishBarChartOptions = React.useMemo(
        () => buildDishBarChartOptions('count'),
        [buildDishBarChartOptions]
    );

    const dispatch = useDispatch();
    const navigate = useNavigate();
    const {
        allOrders: orders = [],
        depositSummary = null,
        loading,
    } = useSelector((state) => state.orders);
    const user = useSelector((state) => state.user);
    const canAccessReports = user?.role === 'MANAGER';
    const [dateRange, setDateRange] = useState('30days');
    const [chartType, setChartType] = useState('bar');
    const [topSort, setTopSort] = useState({ key: 'total', direction: 'desc' });
    const [lowSort, setLowSort] = useState({ key: 'total', direction: 'asc' });

    const handleTopSort = (key) => {
        setTopSort((prev) =>
            prev.key === key
                ? { key, direction: prev.direction === 'desc' ? 'asc' : 'desc' }
                : { key, direction: 'desc' }
        );
    };

    const handleLowSort = (key) => {
        setLowSort((prev) =>
            prev.key === key
                ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
                : { key, direction: 'asc' }
        );
    };

    const renderSortIcon = (sortState, key) => {
        if (sortState.key !== key) {
            return <ArrowUpDown className="w-3 h-3 opacity-50 shrink-0" />;
        }
        return sortState.direction === 'asc' ? (
            <ArrowUp className="w-3 h-3 shrink-0" />
        ) : (
            <ArrowDown className="w-3 h-3 shrink-0" />
        );
    };

    const [filters, setFilters] = useState(() => {
        const today = new Date();
        return {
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
    }, [orders, filters]);

    const {
        totalRevenue,
        orderRevenue,
        totalDepositRevenue,
        unappliedDepositRevenue,
        orderCount,
        totalItemsSold,
    } = React.useMemo(() => {
        const uniqueOrderKeys = new Set();
        let paidOrderRev = 0;
        let appliedDeposit = 0;
        let itemsSold = 0;

        filteredOrders.forEach((order) => {
            const logicalKey = String(
                order.paymentId || order.orderId || order._id
            );
            uniqueOrderKeys.add(logicalKey);
            if (isPaidValidOrder(order)) {
                paidOrderRev += getOrderRevenue(order);
                appliedDeposit += Math.max(0, Number(order.depositAmount) || 0);
                itemsSold += Number(order.quantity) || 1;
            }
        });

        const unappliedDeposit = Math.max(
            0,
            Number(depositSummary?.unappliedDepositTotal) || 0
        );

        return {
            totalRevenue: paidOrderRev + unappliedDeposit,
            orderRevenue: paidOrderRev,
            totalDepositRevenue: appliedDeposit + unappliedDeposit,
            unappliedDepositRevenue: unappliedDeposit,
            orderCount: uniqueOrderKeys.size,
            totalItemsSold: itemsSold,
        };
    }, [filteredOrders, depositSummary]);

    const exportToExcel = () => {
        if (filteredOrders.length === 0 && unappliedDepositRevenue <= 0) {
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
            [t('adminReports.excelColDeposit')]:
                Math.max(0, Number(order.depositAmount) || 0),
            [t('adminReports.excelColTotal')]: getOrderRevenue(order),
            [t('adminReports.excelColStatus')]: formatPaymentStatus(
                order.payment_status
            ),
        }));

        if (unappliedDepositRevenue > 0) {
            data.push({
                [t('adminReports.excelColNo')]: data.length + 1,
                [t('adminReports.excelColOrderId')]: 'DEPOSIT',
                [t('adminReports.excelColCreatedAt')]: '-',
                [t('adminReports.excelColCustomer')]: '-',
                [t('adminReports.excelColDish')]: t(
                    'adminReports.excelUnappliedDepositRow'
                ),
                [t('adminReports.excelColQty')]:
                    depositSummary?.unappliedDepositCount || 1,
                [t('adminReports.excelColDeposit')]: unappliedDepositRevenue,
                [t('adminReports.excelColTotal')]: unappliedDepositRevenue,
                [t('adminReports.excelColStatus')]: t('adminReports.statusPaid'),
            });
        }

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
        if (filteredOrders.length === 0 && unappliedDepositRevenue <= 0) {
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
            const depositNote =
                totalDepositRevenue > 0
                    ? t('adminReports.pdfDepositSummaryNote', {
                          deposit: toAsciiVi(
                              DisplayPriceInVND(totalDepositRevenue)
                          ),
                      })
                    : '';
            doc.text(
                toAsciiVi(
                    `${t('adminReports.pdfSummaryLine', {
                        revenue: toAsciiVi(DisplayPriceInVND(totalRevenue)),
                        orders: orderCount,
                        items: totalItemsSold,
                    })}${depositNote}`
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
                toAsciiVi(
                    DisplayPriceInVND(
                        Math.max(0, Number(order.depositAmount) || 0)
                    )
                ),
                toAsciiVi(DisplayPriceInVND(getOrderRevenue(order))),
                toAsciiVi(formatPaymentStatus(order.payment_status)),
            ]);

            if (unappliedDepositRevenue > 0) {
                rows.push([
                    rows.length + 1,
                    'DEPOSIT',
                    '-',
                    '-',
                    toAsciiVi(t('adminReports.excelUnappliedDepositRow')),
                    depositSummary?.unappliedDepositCount || 1,
                    toAsciiVi(DisplayPriceInVND(unappliedDepositRevenue)),
                    toAsciiVi(DisplayPriceInVND(unappliedDepositRevenue)),
                    toAsciiVi(t('adminReports.statusPaid')),
                ]);
            }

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
                        t('adminReports.pdfColDeposit'),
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
            const created = new Date(order.createdAt);
            const sortKey = format(created, 'yyyy-MM-dd');
            const label = format(created, 'dd/MM');
            if (!acc[sortKey]) {
                acc[sortKey] = {
                    sortKey,
                    date: label,
                    total: 0,
                    count: 0,
                    orderIds: new Set(),
                };
            }
            const logicalKey = String(
                order.paymentId || order.orderId || order._id
            );
            if (!acc[sortKey].orderIds.has(logicalKey)) {
                acc[sortKey].orderIds.add(logicalKey);
                acc[sortKey].count += 1;
            }
            if (isPaidValidOrder(order)) {
                acc[sortKey].total += getOrderRevenue(order);
            }
            return acc;
        }, {});

        // Merge unapplied retained booking deposits by date so chart matches totalRevenue
        (depositSummary?.unappliedByDate || []).forEach((dep) => {
            const sortKey = String(dep.date || '');
            const amt = Math.max(0, Number(dep.amount) || 0);
            if (!sortKey || amt <= 0) return;
            const parts = sortKey.split('-');
            const label =
                parts.length === 3 ? `${parts[2]}/${parts[1]}` : sortKey;
            if (!ordersByDate[sortKey]) {
                ordersByDate[sortKey] = {
                    sortKey,
                    date: label,
                    total: 0,
                    count: 0,
                    orderIds: new Set(),
                };
            }
            ordersByDate[sortKey].total += amt;
        });

        const sortedDaily = Object.values(ordersByDate).sort((a, b) =>
            a.sortKey.localeCompare(b.sortKey)
        );

        const statusCounts = filteredOrders.reduce((acc, order) => {
            const status = formatPaymentStatus(order.payment_status);
            acc[status] = (acc[status] || 0) + 1;
            return acc;
        }, {});
        if (unappliedDepositRevenue > 0 && filteredOrders.length === 0) {
            const paidLabel = t('adminReports.statusPaid');
            statusCounts[paidLabel] =
                (statusCounts[paidLabel] || 0) +
                (depositSummary?.unappliedDepositCount || 1);
        }

        const productSales = filteredOrders.reduce((acc, order) => {
            if (!isPaidValidOrder(order)) return acc;
            const productName =
                localize(order.product_details, 'name') ||
                order.product_details?.name ||
                t('adminReports.unknownDish');
            if (!acc[productName]) {
                acc[productName] = { name: productName, total: 0, count: 0 };
            }
            acc[productName].total += getOrderRevenue(order);
            acc[productName].count += Number(order.quantity) || 0;
            return acc;
        }, {});

        const allProducts = Object.values(productSales);
        const topProducts = [...allProducts]
            .sort((a, b) => compareDishes(a, b, topSort.key, 'desc'))
            .slice(0, 5)
            .sort((a, b) =>
                compareDishes(a, b, topSort.key, topSort.direction)
            );
        const lowProducts = [...allProducts]
            .sort((a, b) => compareDishes(a, b, lowSort.key, 'asc'))
            .slice(0, 5)
            .sort((a, b) =>
                compareDishes(a, b, lowSort.key, lowSort.direction)
            );

        return {
            salesData: {
                labels: sortedDaily.map((item) => item.date),
                datasets: [
                    {
                        label: t('adminReports.datasetRevenueVnd'),
                        data: sortedDaily.map((item) => item.total),
                        borderColor: '#ae4d1f',
                        backgroundColor: 'rgba(174, 77, 31, 0.85)',
                        borderRadius: 6,
                        tension: 0.35,
                        fill: true,
                        yAxisID: 'y',
                    },
                    {
                        label: t('adminReports.datasetOrderCount'),
                        data: sortedDaily.map((item) => item.count),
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
                        label:
                            topSort.key === 'count'
                                ? t('adminReports.colQtySold')
                                : t('adminReports.datasetRevenue'),
                        data: topProducts.map((item) => item[topSort.key]),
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
                        label:
                            lowSort.key === 'count'
                                ? t('adminReports.colQtySold')
                                : t('adminReports.datasetRevenue'),
                        data: lowProducts.map((item) => item[lowSort.key]),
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
    }, [
        filteredOrders,
        depositSummary,
        unappliedDepositRevenue,
        formatPaymentStatus,
        localize,
        t,
        topSort,
        lowSort,
    ]);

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
            {/* Compact One-Line Period Filter & Export Toolbar */}
            <div className="rounded-2xl sm:rounded-xl border border-border/80 bg-card p-3 sm:p-4 space-y-2.5 sm:space-y-3 shadow-xs">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-1.5">
                        <span className="text-xs font-semibold text-muted-foreground sm:mr-1 inline-flex items-center gap-1.5 shrink-0">
                            <Calendar className="w-3.5 h-3.5" />{' '}
                            {t('adminReports.reportPeriodLabel')}
                        </span>
                        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto">
                            {periodPresets.map((preset) => {
                                const active = dateRange === preset.key;
                                return (
                                    <button
                                        key={preset.key}
                                        type="button"
                                        onClick={() => setDateRange(preset.key)}
                                        className={`h-9 px-2 sm:px-3.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap text-center ${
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
                            onClick={exportToExcel}
                            className="h-9 px-3.5 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shadow-none cursor-pointer w-full sm:w-auto justify-center"
                        >
                            <FileSpreadsheet className="w-4 h-4 shrink-0" />
                            <span>{t('adminReports.exportExcel')}</span>
                        </Button>
                        <Button
                            type="button"
                            onClick={exportToPdf}
                            className="h-9 px-3.5 rounded-xl text-xs sm:text-sm font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer w-full sm:w-auto justify-center"
                        >
                            <FileText className="w-4 h-4 shrink-0" />
                            <span>{t('adminReports.exportPdf')}</span>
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
                            {t('adminReports.kpiTotalRevenue')}
                        </p>
                        <p
                            className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold tabular-nums text-primary truncate"
                            title={DisplayPriceInVND(totalRevenue)}
                        >
                            {DisplayPriceInVND(totalRevenue)}
                        </p>
                        <p
                            className="text-[11px] text-muted-foreground truncate"
                            title={
                                totalDepositRevenue > 0
                                    ? t('adminReports.kpiTotalRevenueDepositSub', {
                                          deposit: DisplayPriceInVND(
                                              totalDepositRevenue
                                          ),
                                      })
                                    : t('adminReports.kpiTotalRevenueSub')
                            }
                        >
                            {totalDepositRevenue > 0
                                ? t('adminReports.kpiTotalRevenueDepositSub', {
                                      deposit: DisplayPriceInVND(
                                          totalDepositRevenue
                                      ),
                                  })
                                : t('adminReports.kpiTotalRevenueSub')}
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
                                          orderRevenue / orderCount
                                      )
                                    : '0 ₫'
                            }
                        >
                            {orderCount > 0
                                ? DisplayPriceInVND(orderRevenue / orderCount)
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
                    ) : filteredOrders.length > 0 ||
                      unappliedDepositRevenue > 0 ? (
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
                                options={
                                    topSort.key === 'count'
                                        ? qtyDishBarChartOptions
                                        : revenueDishBarChartOptions
                                }
                            />
                        </div>

                        <div className="overflow-x-auto text-xs border-0 sm:border sm:border-border/60 sm:rounded-xl">
                            <table className="w-full text-left">
                                <thead className="border-b border-border/70 sm:border-b-0 sm:bg-muted/40 text-muted-foreground uppercase text-[10px] sm:text-[11px]">
                                    <tr>
                                        <th className="py-2 pr-2 sm:px-3 font-semibold">
                                            {t('adminReports.colDish')}
                                        </th>
                                        <th
                                            aria-sort={
                                                topSort.key === 'count'
                                                    ? topSort.direction === 'asc'
                                                        ? 'ascending'
                                                        : 'descending'
                                                    : 'none'
                                            }
                                            className="py-2 px-2 sm:px-3 text-center font-semibold whitespace-nowrap"
                                        >
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleTopSort('count')
                                                }
                                                className={`inline-flex items-center justify-center gap-1 uppercase transition-colors cursor-pointer select-none hover:text-foreground ${
                                                    topSort.key === 'count'
                                                        ? 'text-primary'
                                                        : ''
                                                }`}
                                            >
                                                <span>
                                                    {t('adminReports.colQtySold')}
                                                </span>
                                                {renderSortIcon(topSort, 'count')}
                                            </button>
                                        </th>
                                        <th
                                            aria-sort={
                                                topSort.key === 'total'
                                                    ? topSort.direction === 'asc'
                                                        ? 'ascending'
                                                        : 'descending'
                                                    : 'none'
                                            }
                                            className="py-2 pl-2 sm:px-3 text-right font-semibold whitespace-nowrap"
                                        >
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleTopSort('total')
                                                }
                                                className={`inline-flex items-center justify-end gap-1 ml-auto uppercase transition-colors cursor-pointer select-none hover:text-foreground ${
                                                    topSort.key === 'total'
                                                        ? 'text-primary'
                                                        : ''
                                                }`}
                                            >
                                                <span>
                                                    {t('adminReports.colRevenue')}
                                                </span>
                                                {renderSortIcon(topSort, 'total')}
                                            </button>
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
                                options={
                                    lowSort.key === 'count'
                                        ? qtyDishBarChartOptions
                                        : revenueDishBarChartOptions
                                }
                            />
                        </div>

                        <div className="overflow-x-auto text-xs border-0 sm:border sm:border-border/60 sm:rounded-xl">
                            <table className="w-full text-left">
                                <thead className="border-b border-border/70 sm:border-b-0 sm:bg-muted/40 text-muted-foreground uppercase text-[10px] sm:text-[11px]">
                                    <tr>
                                        <th className="py-2 pr-2 sm:px-3 font-semibold">
                                            {t('adminReports.colDish')}
                                        </th>
                                        <th
                                            aria-sort={
                                                lowSort.key === 'count'
                                                    ? lowSort.direction === 'asc'
                                                        ? 'ascending'
                                                        : 'descending'
                                                    : 'none'
                                            }
                                            className="py-2 px-2 sm:px-3 text-center font-semibold whitespace-nowrap"
                                        >
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleLowSort('count')
                                                }
                                                className={`inline-flex items-center justify-center gap-1 uppercase transition-colors cursor-pointer select-none hover:text-foreground ${
                                                    lowSort.key === 'count'
                                                        ? 'text-rose-600 dark:text-rose-400'
                                                        : ''
                                                }`}
                                            >
                                                <span>
                                                    {t('adminReports.colQtySold')}
                                                </span>
                                                {renderSortIcon(lowSort, 'count')}
                                            </button>
                                        </th>
                                        <th
                                            aria-sort={
                                                lowSort.key === 'total'
                                                    ? lowSort.direction === 'asc'
                                                        ? 'ascending'
                                                        : 'descending'
                                                    : 'none'
                                            }
                                            className="py-2 pl-2 sm:px-3 text-right font-semibold whitespace-nowrap"
                                        >
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleLowSort('total')
                                                }
                                                className={`inline-flex items-center justify-end gap-1 ml-auto uppercase transition-colors cursor-pointer select-none hover:text-foreground ${
                                                    lowSort.key === 'total'
                                                        ? 'text-rose-600 dark:text-rose-400'
                                                        : ''
                                                }`}
                                            >
                                                <span>
                                                    {t('adminReports.colRevenue')}
                                                </span>
                                                {renderSortIcon(lowSort, 'total')}
                                            </button>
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
