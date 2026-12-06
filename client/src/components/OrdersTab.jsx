import React, { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';
import { vi } from 'date-fns/locale';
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

import ViewImage from '../components/ViewImage';
import Loading from '../components/Loading';
import DynamicTable from '@/components/table/dynamic-table';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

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

const statusOptions = [
    { value: 'ALL', label: 'Trạng thái (Tất cả)' },
    { value: 'Đã thanh toán', label: 'Đã thanh toán' },
    { value: 'Chờ thanh toán', label: 'Chờ thanh toán' },
    { value: 'Đang chờ thanh toán', label: 'Đang chờ thanh toán' },
    { value: 'Đã hủy', label: 'Đã hủy' },
];

const periodPresets = [
    { key: 'today', label: 'Hôm nay' },
    { key: '7days', label: '7 ngày qua' },
    { key: '30days', label: '30 ngày qua' },
    { key: 'thismonth', label: 'Tháng này' },
    { key: 'all', label: 'Tất cả' },
    { key: 'custom', label: 'Tùy chọn ngày' },
];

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

const OrdersTab = () => {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { allOrders: orders = [], loading } = useSelector(
        (state) => state.orders
    );
    const user = useSelector((state) => state.user);
    const canAccessReports = user?.role === 'MANAGER';
    const [imageURL, setImageURL] = useState('');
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
                    toast.error(
                        error || 'Có lỗi xảy ra khi tải báo cáo đơn hàng'
                    );
                }
            }
        };

        loadOrders();
    }, [dispatch, canAccessReports, navigate, filters]);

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
                setDateError(
                    'Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc'
                );
                return;
            }
        }
        setDateError('');
        setFilters(next);
    };

    const getStatusBadge = (status) => {
        const statusConfig = {
            'Đang chờ thanh toán': {
                text: 'Chờ thanh toán',
                className:
                    'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
            },
            'Chờ thanh toán': {
                text: 'Chờ thanh toán',
                className:
                    'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
            },
            'Đã thanh toán': {
                text: 'Đã thanh toán',
                className:
                    'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
            },
            'Đã hủy': {
                text: 'Đã hủy',
                className:
                    'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
            },
        };

        const config = statusConfig[status] || {
            text: status || 'Chưa xác định',
            className: 'bg-muted text-muted-foreground border-border',
        };

        return (
            <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${config.className}`}
            >
                {config.text}
            </span>
        );
    };

    const columns = React.useMemo(
        () => [
            {
                key: 'orderId',
                label: 'Mã đơn',
                type: 'string',
                sortable: true,
                format: (value) => (
                    <span
                        title={value}
                        className="font-mono font-bold text-xs sm:text-sm text-primary block max-w-[140px] truncate"
                    >
                        {value || '—'}
                    </span>
                ),
            },
            {
                key: 'customer',
                label: 'Khách hàng',
                type: 'string',
                sortable: true,
                format: (_, row) => (
                    <div className="min-w-[130px] max-w-[180px]">
                        <div className="font-semibold text-foreground truncate">
                            {row.rawData.userId?.name || 'Khách tại bàn'}
                        </div>
                        {row.rawData.userId?.email && (
                            <p
                                title={row.rawData.userId?.email}
                                className="text-xs text-muted-foreground truncate"
                            >
                                {row.rawData.userId?.email}
                            </p>
                        )}
                    </div>
                ),
            },
            {
                key: 'product',
                label: 'Món ăn',
                type: 'string',
                sortable: true,
                format: (_, row) => (
                    <div className="flex items-center gap-3 min-w-[180px] max-w-[280px]">
                        {row.rawData.product_details?.image?.[0] ? (
                            <img
                                src={row.rawData.product_details.image[0]}
                                alt={row.rawData.product_details?.name || ''}
                                className="w-11 h-11 border border-border/80 object-cover rounded-xl shrink-0 cursor-pointer hover:scale-105 transition-transform"
                                onClick={() =>
                                    setImageURL(
                                        row.rawData.product_details?.image?.[0]
                                    )
                                }
                            />
                        ) : (
                            <div className="w-11 h-11 rounded-xl bg-muted flex items-center justify-center text-base shrink-0">
                                🍲
                            </div>
                        )}
                        <div className="min-w-0">
                            <p
                                title={row.rawData.product_details?.name}
                                className="font-semibold text-foreground line-clamp-1"
                            >
                                {row.rawData.product_details?.name || 'Món ăn'}
                            </p>
                            <p className="text-xs text-orange-500 font-bold">
                                SL: ×{row.rawData.quantity || 1}
                            </p>
                        </div>
                    </div>
                ),
            },
            {
                key: 'totalAmt',
                label: 'Thành tiền',
                type: 'number',
                sortable: true,
                format: (value) => (
                    <span className="font-bold text-foreground whitespace-nowrap">
                        {DisplayPriceInVND(value || 0)}
                    </span>
                ),
            },
            {
                key: 'payment_status',
                label: 'Trạng thái',
                type: 'string',
                sortable: true,
                format: (value) => getStatusBadge(value),
            },
            {
                key: 'createdAt',
                label: 'Thời gian',
                type: 'date',
                sortable: true,
                format: (value) => (
                    <span className="text-xs sm:text-sm text-muted-foreground whitespace-nowrap">
                        {value
                            ? format(new Date(value), 'dd/MM/yyyy HH:mm', {
                                  locale: vi,
                              })
                            : '—'}
                    </span>
                ),
            },
        ],
        []
    );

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
                    order.product_details?.name,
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
    }, [orders, filters]);

    const tableData = React.useMemo(() => {
        return filteredOrders.map((order, index) => ({
            id: index + 1,
            orderId: order.orderId,
            customer: order.userId?.name || 'Khách tại bàn',
            product: order.product_details?.name || 'Món ăn',
            totalAmt: order.totalAmt || 0,
            payment_status: order.payment_status,
            createdAt: order.createdAt,
            rawData: order,
        }));
    }, [filteredOrders]);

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
        setFilters({
            search: '',
            status: '',
            startDate: '',
            endDate: '',
        });
        setDateRange('30days');
        setDateError('');
    };

    const exportToExcel = () => {
        if (filteredOrders.length === 0) {
            toast.error('Không có dữ liệu đơn hàng để xuất Excel');
            return;
        }
        const data = filteredOrders.map((order, idx) => ({
            STT: idx + 1,
            'Mã đơn hàng': order.orderId,
            'Ngày tạo': format(new Date(order.createdAt), 'dd/MM/yyyy HH:mm', {
                locale: vi,
            }),
            'Khách hàng': order.userId?.name || 'Khách tại bàn',
            'Món ăn': order.product_details?.name || '',
            'Số lượng': order.quantity || 1,
            'Tổng tiền (VNĐ)': order.totalAmt || 0,
            'Trạng thái thanh toán': order.payment_status || 'Chưa xác định',
        }));

        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'BaoCaoDonHang');
        XLSX.writeFile(
            wb,
            `bao-cao-don-hang-${new Date().toISOString().split('T')[0]}.xlsx`
        );
        toast.success('Đã xuất báo cáo Excel thành công!');
    };

    const exportToPdf = () => {
        if (filteredOrders.length === 0) {
            toast.error('Không có dữ liệu đơn hàng để xuất PDF');
            return;
        }
        try {
            const doc = new jsPDF();

            doc.setFontSize(18);
            doc.setTextColor(30, 41, 59);
            doc.text('RESTOHUB RESTAURANT', 14, 20);

            doc.setFontSize(13);
            doc.setTextColor(234, 88, 12);
            doc.text('BAO CAO DOANH THU & DON HANG', 14, 28);

            doc.setFontSize(9);
            doc.setTextColor(100, 116, 139);
            doc.text(
                `Ngay xuat: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`,
                14,
                34
            );

            doc.setFontSize(10);
            doc.setTextColor(30, 41, 59);
            doc.text(
                `Tong doanh thu: ${toAsciiVi(
                    DisplayPriceInVND(totalRevenue)
                )}  |  So don hang: ${orderCount}  |  Mon da ban: ${totalItemsSold}`,
                14,
                42
            );

            const rows = filteredOrders.map((order, idx) => [
                idx + 1,
                toAsciiVi(order.orderId || 'N/A'),
                order.createdAt
                    ? format(new Date(order.createdAt), 'dd/MM/yyyy HH:mm')
                    : '-',
                toAsciiVi(order.userId?.name || 'Khach tai ban'),
                toAsciiVi(order.product_details?.name || 'N/A'),
                order.quantity || 1,
                toAsciiVi(DisplayPriceInVND(order.totalAmt || 0)),
                toAsciiVi(order.payment_status || 'Chua xac dinh'),
            ]);

            autoTable(doc, {
                startY: 48,
                head: [
                    [
                        'STT',
                        'Ma don',
                        'Thoi gian',
                        'Khach hang',
                        'Mon an',
                        'SL',
                        'Thanh tien',
                        'Trang thai',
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
                `bao-cao-doanh-thu-${new Date().toISOString().split('T')[0]}.pdf`
            );
            toast.success('Đã xuất báo cáo PDF thành công!');
        } catch (error) {
            console.error('Error generating PDF:', error);
            toast.error('Không thể xuất file PDF');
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
            const status = order.payment_status || 'Chưa xác định';
            acc[status] = (acc[status] || 0) + 1;
            return acc;
        }, {});

        const productSales = filteredOrders.reduce((acc, order) => {
            if (!isPaidValidOrder(order)) return acc;
            const productName =
                order.product_details?.name || 'Không xác định';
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
                        label: 'Doanh thu (VNĐ)',
                        data: Object.values(ordersByDate).map(
                            (item) => item.total
                        ),
                        borderColor: '#f59e0b',
                        backgroundColor: 'rgba(245, 158, 11, 0.25)',
                        borderRadius: 8,
                        tension: 0.35,
                        fill: true,
                        yAxisID: 'y',
                    },
                    {
                        label: 'Số đơn hàng',
                        data: Object.values(ordersByDate).map(
                            (item) => item.count
                        ),
                        borderColor: '#10b981',
                        backgroundColor: 'rgba(16, 185, 129, 0.25)',
                        borderRadius: 8,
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
                            'rgba(245, 158, 11, 0.8)',
                            'rgba(244, 63, 94, 0.8)',
                            'rgba(56, 189, 248, 0.8)',
                            'rgba(167, 139, 250, 0.8)',
                        ],
                        borderColor: [
                            '#10b981',
                            '#f59e0b',
                            '#f43f5e',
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
                        label: 'Doanh thu',
                        data: topProducts.map((item) => item.total),
                        backgroundColor: 'rgba(245, 158, 11, 0.7)',
                        borderColor: '#f59e0b',
                        borderWidth: 1,
                        borderRadius: 8,
                    },
                ],
            },
            lowProductsData: {
                labels: lowProducts.map((item) => item.name),
                datasets: [
                    {
                        label: 'Doanh thu',
                        data: lowProducts.map((item) => item.total),
                        backgroundColor: 'rgba(244, 63, 94, 0.65)',
                        borderColor: '#f43f5e',
                        borderWidth: 1,
                        borderRadius: 8,
                    },
                ],
            },
            topProductsList: topProducts,
            lowProductsList: lowProducts,
        };
    }, [filteredOrders]);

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
                borderColor: 'rgba(245, 158, 11, 0.3)',
                borderWidth: 1,
                padding: 10,
                callbacks: {
                    label: function (context) {
                        const label = context.dataset.label || '';
                        if (context.parsed.y === null) return label;
                        return context.dataset.yAxisID === 'y1'
                            ? `${label}: ${context.parsed.y} đơn`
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
                    color: '#f59e0b',
                    font: { size: 11 },
                    callback: (v) => DisplayPriceInVND(v),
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
            return (
                <Line data={chartData.salesData} options={mainChartOptions} />
            );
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
                                        return `${label}: ${value} mục (${pct}%)`;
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
        <div className="space-y-4 min-w-0">
            {/* Unified Filter & Export Toolbar AT THE TOP for immediate control */}
            <div className="rounded-xl border border-border/80 bg-card p-3.5 sm:p-4 space-y-3 shadow-xs">
                {/* Row 1: Quick Period Pills + Export Actions */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-1.5">
                        <span className="text-xs font-semibold text-muted-foreground sm:mr-1 inline-flex items-center gap-1.5 shrink-0">
                            <Calendar className="w-3.5 h-3.5" /> Kỳ báo cáo:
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

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                        <Button
                            type="button"
                            onClick={exportToPdf}
                            className="h-9 px-3.5 rounded-xl text-xs sm:text-sm font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer w-full sm:w-auto justify-center"
                        >
                            <FileText className="w-4 h-4" />
                            <span>Xuất PDF</span>
                        </Button>
                        <Button
                            type="button"
                            onClick={exportToExcel}
                            className="h-9 px-3.5 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer w-full sm:w-auto justify-center"
                        >
                            <FileSpreadsheet className="w-4 h-4" />
                            <span>Xuất Excel</span>
                        </Button>
                    </div>
                </div>

                {/* Custom Date Picker Row (only when custom selected) */}
                {dateRange === 'custom' && (
                    <div className="pt-2.5 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-xs font-semibold text-muted-foreground">
                                Từ ngày
                            </label>
                            <input
                                type="date"
                                className={`w-full h-10 border ${
                                    dateError
                                        ? 'border-rose-500'
                                        : 'border-border'
                                } bg-background text-foreground px-3 rounded-xl text-xs sm:text-sm`}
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
                        <div className="space-y-1">
                            <label className="text-xs font-semibold text-muted-foreground">
                                Đến ngày
                            </label>
                            <input
                                type="date"
                                className={`w-full h-10 border ${
                                    dateError
                                        ? 'border-rose-500'
                                        : 'border-border'
                                } bg-background text-foreground px-3 rounded-xl text-xs sm:text-sm`}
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
                <div className="pt-2.5 border-t border-border/60 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                        <Input
                            type="text"
                            placeholder="Tìm theo mã đơn, tên khách hàng hoặc tên món ăn..."
                            className="w-full pl-10 pr-8 h-10 text-xs sm:text-sm rounded-xl bg-background"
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

                    <Select
                        value={filters.status || 'ALL'}
                        onValueChange={(val) =>
                            setFilters((prev) => ({
                                ...prev,
                                status: val === 'ALL' ? '' : val,
                            }))
                        }
                    >
                        <SelectTrigger className="w-full sm:w-56 h-10 rounded-xl bg-background text-xs sm:text-sm shrink-0">
                            <SelectValue placeholder="Trạng thái thanh toán" />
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
                        className="h-10 px-3.5 text-xs sm:text-sm font-medium rounded-xl cursor-pointer shrink-0"
                    >
                        <FilterX className="w-4 h-4" />
                        <span>Đặt lại</span>
                    </Button>
                </div>
            </div>

            {/* 4 Modern KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-card border border-border/80 rounded-xl p-4 sm:p-5 flex items-center justify-between shadow-xs">
                    <div className="space-y-0.5 min-w-0 pr-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            Tổng doanh thu
                        </p>
                        <p className="text-xl sm:text-2xl font-bold text-amber-500 truncate">
                            {DisplayPriceInVND(totalRevenue)}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            Đơn đã thanh toán hợp lệ
                        </p>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                        <Wallet className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-xl p-4 sm:p-5 flex items-center justify-between shadow-xs">
                    <div className="space-y-0.5 min-w-0 pr-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            Tổng số đơn hàng
                        </p>
                        <p className="text-xl sm:text-2xl font-bold text-foreground">
                            {orderCount} đơn
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            Gộp theo mã thanh toán
                        </p>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                        <Receipt className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-xl p-4 sm:p-5 flex items-center justify-between shadow-xs">
                    <div className="space-y-0.5 min-w-0 pr-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            Giá trị đơn TB
                        </p>
                        <p className="text-xl sm:text-2xl font-bold text-emerald-500 truncate">
                            {orderCount > 0
                                ? DisplayPriceInVND(totalRevenue / orderCount)
                                : '0 ₫'}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            Trung bình mỗi hóa đơn
                        </p>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                        <TrendingUp className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-xl p-4 sm:p-5 flex items-center justify-between shadow-xs">
                    <div className="space-y-0.5 min-w-0 pr-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            Số phần đã bán
                        </p>
                        <p className="text-xl sm:text-2xl font-bold text-sky-500">
                            {totalItemsSold} phần
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            Hiển thị {filteredOrders.length} / {orders.length}{' '}
                            dòng món
                        </p>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                        <ShoppingBag className="w-5 h-5" />
                    </div>
                </div>
            </div>

            {/* Main Revenue & Order Volume Chart */}
            <Card className="p-4 sm:p-5 rounded-xl border border-border/80 bg-card text-foreground shadow-xs space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                        <h2 className="text-base sm:text-lg font-bold text-foreground">
                            Biểu đồ biến động doanh thu & đơn hàng
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Chuyển đổi nhanh kiểu biểu đồ để quan sát xu hướng
                            hoặc tỷ trọng trạng thái
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70 w-full lg:w-auto shrink-0">
                        {[
                            {
                                key: 'bar',
                                label: 'Biểu đồ cột',
                                icon: BarChart3,
                            },
                            {
                                key: 'line',
                                label: 'Xu hướng',
                                icon: LineChartIcon,
                            },
                            {
                                key: 'pie',
                                label: 'Tỷ trọng',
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
                                    className={`flex-1 sm:flex-initial h-8 px-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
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

                <div className="h-72 sm:h-80">
                    {filteredOrders.length > 0 ? (
                        renderChart()
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full text-muted-foreground border border-dashed border-border/70 rounded-xl bg-muted/10">
                            <BarChart3 className="w-10 h-10 mb-2 opacity-40" />
                            <p className="text-sm font-semibold text-foreground">
                                Chưa có dữ liệu đơn hàng trong khoảng thời gian
                                này
                            </p>
                            <p className="text-xs mt-0.5">
                                Hãy chọn kỳ báo cáo "Tất cả" hoặc khoảng ngày
                                khác để xem biểu đồ
                            </p>
                        </div>
                    )}
                </div>
            </Card>

            {/* Top Selling & Low Selling Dishes (PB18) */}
            {chartData.topProductsList.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <Card className="p-4 sm:p-5 rounded-xl border border-border/80 bg-card text-foreground shadow-xs space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <TrendingUp className="w-5 h-5 text-amber-500 shrink-0" />
                                <h2 className="text-base font-bold text-foreground">
                                    Top 5 món bán chạy nhất
                                </h2>
                            </div>
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-500 font-semibold border border-amber-500/25 shrink-0">
                                Chủ lực doanh thu
                            </span>
                        </div>

                        <div className="h-52">
                            <Bar
                                data={chartData.productsData}
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    plugins: {
                                        legend: { display: false },
                                        tooltip: {
                                            callbacks: {
                                                label: (ctx) =>
                                                    `Doanh thu: ${DisplayPriceInVND(
                                                        ctx.parsed.y
                                                    )}`,
                                            },
                                        },
                                    },
                                    scales: {
                                        x: {
                                            ticks: {
                                                color: '#a8a29e',
                                                font: { size: 11 },
                                            },
                                            grid: { display: false },
                                        },
                                        y: {
                                            beginAtZero: true,
                                            ticks: {
                                                color: '#a8a29e',
                                                font: { size: 11 },
                                                callback: (v) =>
                                                    DisplayPriceInVND(v),
                                            },
                                            grid: {
                                                color: 'rgba(168, 162, 158, 0.12)',
                                            },
                                        },
                                    },
                                }}
                            />
                        </div>

                        <div className="overflow-x-auto text-xs border border-border/60 rounded-xl">
                            <table className="w-full text-left">
                                <thead className="bg-muted/40 text-muted-foreground uppercase text-[10px] sm:text-[11px]">
                                    <tr>
                                        <th className="py-2 px-2 sm:px-3">Món ăn</th>
                                        <th className="py-2 px-2 sm:px-3 text-center whitespace-nowrap">
                                            SL bán
                                        </th>
                                        <th className="py-2 px-2 sm:px-3 text-right whitespace-nowrap">
                                            Doanh thu
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/50">
                                    {chartData.topProductsList.map((p, idx) => (
                                        <tr
                                            key={idx}
                                            className="hover:bg-muted/20"
                                        >
                                            <td className="py-2 px-2 sm:px-3 font-semibold text-foreground truncate max-w-[130px] sm:max-w-[180px]">
                                                {idx + 1}. {p.name}
                                            </td>
                                            <td className="py-2 px-2 sm:px-3 text-center text-amber-500 font-bold whitespace-nowrap">
                                                {p.count}
                                            </td>
                                            <td className="py-2 px-2 sm:px-3 text-right font-bold text-foreground whitespace-nowrap">
                                                {DisplayPriceInVND(p.total)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>

                    <Card className="p-4 sm:p-5 rounded-xl border border-rose-500/30 bg-card text-foreground shadow-xs space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <TrendingDown className="w-5 h-5 text-rose-500 shrink-0" />
                                <h2 className="text-base font-bold text-foreground">
                                    Top 5 món doanh thu thấp
                                </h2>
                            </div>
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-500 font-semibold border border-rose-500/25 shrink-0">
                                Cần tối ưu thực đơn
                            </span>
                        </div>

                        <div className="h-52">
                            <Bar
                                data={chartData.lowProductsData}
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    plugins: {
                                        legend: { display: false },
                                        tooltip: {
                                            callbacks: {
                                                label: (ctx) =>
                                                    `Doanh thu: ${DisplayPriceInVND(
                                                        ctx.parsed.y
                                                    )}`,
                                            },
                                        },
                                    },
                                    scales: {
                                        x: {
                                            ticks: {
                                                color: '#a8a29e',
                                                font: { size: 11 },
                                            },
                                            grid: { display: false },
                                        },
                                        y: {
                                            beginAtZero: true,
                                            ticks: {
                                                color: '#a8a29e',
                                                font: { size: 11 },
                                                callback: (v) =>
                                                    DisplayPriceInVND(v),
                                            },
                                            grid: {
                                                color: 'rgba(168, 162, 158, 0.12)',
                                            },
                                        },
                                    },
                                }}
                            />
                        </div>

                        <div className="overflow-x-auto text-xs border border-border/60 rounded-xl">
                            <table className="w-full text-left">
                                <thead className="bg-muted/40 text-muted-foreground uppercase text-[10px] sm:text-[11px]">
                                    <tr>
                                        <th className="py-2 px-2 sm:px-3">Món ăn</th>
                                        <th className="py-2 px-2 sm:px-3 text-center whitespace-nowrap">
                                            SL bán
                                        </th>
                                        <th className="py-2 px-2 sm:px-3 text-right whitespace-nowrap">
                                            Doanh thu
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/50">
                                    {chartData.lowProductsList.map((p, idx) => (
                                        <tr
                                            key={idx}
                                            className="hover:bg-muted/20"
                                        >
                                            <td className="py-2 px-2 sm:px-3 font-semibold text-foreground truncate max-w-[130px] sm:max-w-[180px]">
                                                {idx + 1}. {p.name}
                                            </td>
                                            <td className="py-2 px-2 sm:px-3 text-center text-rose-500 font-bold whitespace-nowrap">
                                                {p.count}
                                            </td>
                                            <td className="py-2 px-2 sm:px-3 text-right font-bold text-foreground whitespace-nowrap">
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

            {/* Detailed Orders Table */}
            <Card className="p-4 sm:p-5 rounded-xl border border-border/80 bg-card shadow-xs space-y-3 overflow-hidden">
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h2 className="text-base sm:text-lg font-bold text-foreground">
                            Chi tiết danh sách mục đơn hàng
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Nhấn tiêu đề cột để sắp xếp theo mã đơn, thành tiền
                            hoặc thời gian
                        </p>
                    </div>
                </div>

                {loading ? (
                    <Loading />
                ) : (
                    <DynamicTable
                        data={tableData}
                        columns={columns}
                        pageSize={10}
                        sortable={true}
                        searchable={false}
                        filterable={false}
                        groupable={false}
                    />
                )}

                {imageURL && (
                    <ViewImage url={imageURL} close={() => setImageURL('')} />
                )}
            </Card>
        </div>
    );
};

export default OrdersTab;
