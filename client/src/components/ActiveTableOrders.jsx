import React, { useState, useMemo, useEffect } from 'react';
import Loading from '../components/Loading';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Plus,
    Check,
    Utensils,
    Sparkles,
    Printer,
    Users,
    Crown,
    PlusCircle,
    LayoutGrid,
    Wrench,
    Search,
    X,
    QrCode,
    ChevronDown,
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import ThermalReceiptModal from './ThermalReceiptModal';
import StaffAddOrderModal from './StaffAddOrderModal';
import toast from 'react-hot-toast';

// Kiểm tra nhận diện bàn VIP (Bàn VIP màu tím, Bàn thường màu cam)
const isVipTable = (tableNumber = '', type = '', location = '') => {
    const num = String(tableNumber || '').toUpperCase().trim();
    return (
        num.startsWith('VIP') ||
        String(type || '').toUpperCase() === 'VIP' ||
        String(location || '').toLowerCase().includes('vip')
    );
};

const isMaintenanceTable = (table) =>
    table?.status === 'maintenance' || table?.isActive === false;

const normalizeSearchText = (value = '') =>
    String(value)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .trim();

const findOrderForTable = (orders, table) => {
    const normalizedNum = table.tableNumber?.toUpperCase().trim();
    return orders.find(
        (o) =>
            (o.tableNumber &&
                o.tableNumber.toUpperCase().trim() === normalizedNum) ||
            (o.tableId && String(o.tableId) === String(table._id))
    );
};

const getMobileBadgeCode = (tableNumber = '') => {
    const clean = String(tableNumber || '').toUpperCase().trim();
    const vipMatch = clean.match(/^VIP[-_\s]?(\d+)$/);
    if (vipMatch) return `V${vipMatch[1].padStart(2, '0')}`;
    return clean;
};

const getMobileTableTitle = (table, isVip) => {
    const num = String(table.tableNumber || '').trim();
    if (isVip) {
        const vipMatch = num.match(/^V(?:IP)?[-_\s]?0*(\d+)$/i);
        if (vipMatch) return `Phòng VIP ${vipMatch[1]}`;
    }
    if (/^(bàn|phòng)\s/i.test(num)) return num;
    return `Bàn ${num}`;
};

const formatOrderTime = (order) => {
    const raw = order?.createdAt || order?.items?.[0]?.addedAt;
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
    });
};

const getCustomerDisplayName = (order, table) => {
    const name =
        order?.customerName ||
        order?.userId?.name ||
        order?.customer?.name ||
        order?.customerContact?.name ||
        '';
    if (String(name).trim()) return String(name).trim();
    return table?.location?.trim() || 'Khách tại bàn';
};

const ITEM_STATUS_PRIORITY = { done: 0, cooking: 1, pending: 2, served: 3 };

const ActiveTableOrders = ({
    tables = [],
    orders = [],
    loading,
    onReload,
    targetTable = null,
    onClearTargetTable,
}) => {
    const [selectedOrderForReceipt, setSelectedOrderForReceipt] = useState(null);
    const [openReceiptModal, setOpenReceiptModal] = useState(false);
    const [openAddModal, setOpenAddModal] = useState(false);
    const [addModalTableNumber, setAddModalTableNumber] = useState('');
    const [endingOrderId, setEndingOrderId] = useState(null);

    // Bộ lọc trạng thái: ALL | IN_USE | READY | COOKING | AVAILABLE | MAINTENANCE
    const [filterTab, setFilterTab] = useState('ALL');
    const [searchQuery, setSearchQuery] = useState('');
    const [expandedTables, setExpandedTables] = useState({});

    const toggleExpandTable = (tableKey) => {
        setExpandedTables((prev) => ({ ...prev, [tableKey]: !prev[tableKey] }));
    };

    // Tự động cuộn đến bàn cần phục vụ khi chuyển từ thông báo sang
    useEffect(() => {
        if (targetTable) {
            const key = targetTable.toUpperCase().trim();
            setExpandedTables((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
            const timer = setTimeout(() => {
                const candidates = document.querySelectorAll('[data-table-card]');
                const visibleEl =
                    Array.from(candidates).find(
                        (el) =>
                            el.getAttribute('data-table-card') === key &&
                            el.offsetParent !== null
                    ) || document.getElementById(`table-card-${key}`);
                if (visibleEl) {
                    visibleEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            }, 150);
            return () => clearTimeout(timer);
        }
    }, [targetTable, tables, orders]);

    // Danh sách toàn bộ bàn trong nhà hàng (hợp nhất từ bảng tables và các đơn đang có)
    const allTables = useMemo(() => {
        const list = [...tables];
        orders.forEach((ord) => {
            if (
                ord.tableNumber &&
                !list.some((t) => t.tableNumber?.toUpperCase() === ord.tableNumber.toUpperCase())
            ) {
                list.push({
                    _id: ord.tableId || ord._id,
                    tableNumber: ord.tableNumber,
                    capacity: 4,
                    location: isVipTable(ord.tableNumber) ? 'Phòng VIP' : 'Tầng 1'
                });
            }
        });

        // Sắp xếp thứ tự tự nhiên: Bàn thường (A01, A02, B01...) trước, rồi đến Bàn VIP (VIP01, VIP02...)
        return list.sort((a, b) => {
            const aNum = a.tableNumber || '';
            const bNum = b.tableNumber || '';
            return aNum.localeCompare(bNum, undefined, { numeric: true, sensitivity: 'base' });
        });
    }, [tables, orders]);

    // Thống kê nhanh
    const totalTablesCount = allTables.length;
    const occupiedTablesCount = allTables.filter((t) => Boolean(findOrderForTable(orders, t))).length;
    const maintenanceTablesCount = allTables.filter(
        (t) => !findOrderForTable(orders, t) && isMaintenanceTable(t)
    ).length;
    const availableTablesCount = Math.max(
        0,
        totalTablesCount - occupiedTablesCount - maintenanceTablesCount
    );

    // Lọc danh sách hiển thị theo Tab hoặc theo Bàn từ thông báo
    const filteredTables = useMemo(() => {
        if (targetTable) {
            const matched = allTables.filter(
                (t) =>
                    t.tableNumber?.toUpperCase().trim() ===
                    targetTable.toUpperCase().trim()
            );
            if (matched.length > 0) return matched;
        }

        if (filterTab === 'IN_USE') {
            return allTables.filter((t) => Boolean(findOrderForTable(orders, t)));
        }
        if (filterTab === 'READY') {
            return allTables.filter((t) => {
                const ord = findOrderForTable(orders, t);
                return ord?.items?.some((i) => i.status === 'done');
            });
        }
        if (filterTab === 'COOKING') {
            return allTables.filter((t) => {
                const ord = findOrderForTable(orders, t);
                return ord?.items?.some(
                    (i) => (i.status || 'pending') === 'pending' || i.status === 'cooking'
                );
            });
        }
        if (filterTab === 'AVAILABLE') {
            return allTables.filter((t) => !findOrderForTable(orders, t) && !isMaintenanceTable(t));
        }
        if (filterTab === 'MAINTENANCE') {
            return allTables.filter((t) => isMaintenanceTable(t));
        }
        return allTables;
    }, [allTables, orders, filterTab, targetTable]);

    // Danh sách tối ưu cho mobile: hỗ trợ tìm kiếm số bàn / tên khách / tên món & ưu tiên bàn có đơn lên đầu
    const mobileFilteredTables = useMemo(() => {
        const keyword = normalizeSearchText(searchQuery);
        const searched = keyword
            ? filteredTables.filter((table) => {
                  const ord = findOrderForTable(orders, table);
                  const isVip = isVipTable(table.tableNumber, table.type, table.location);
                  const haystack = normalizeSearchText(
                      [
                          table.tableNumber,
                          getMobileBadgeCode(table.tableNumber),
                          getMobileTableTitle(table, isVip),
                          table.location,
                          ord?.customerName,
                          ord?.customerPhone,
                          ord?.userId?.name,
                          ord?.customer?.name,
                          ord?.customerContact?.name,
                          ...(ord?.items || []).map((it) => it.name),
                      ]
                          .filter(Boolean)
                          .join(' ')
                  );
                  return haystack.includes(keyword);
              })
            : filteredTables;

        const targetKey = targetTable?.toUpperCase().trim();
        const getPriority = (table) => {
            const key = table.tableNumber?.toUpperCase().trim();
            if (targetKey && key === targetKey) return 0;
            const ord = findOrderForTable(orders, table);
            if (!ord) return isMaintenanceTable(table) ? 6 : 5;
            if (ord.paymentRequest?.requested) return 1;
            if (ord.items?.some((i) => i.status === 'done')) return 2;
            if (
                ord.items?.some(
                    (i) => (i.status || 'pending') === 'pending' || i.status === 'cooking'
                )
            ) {
                return 3;
            }
            return 4;
        };

        return [...searched].sort((a, b) => getPriority(a) - getPriority(b));
    }, [filteredTables, orders, searchQuery, targetTable]);

    if (loading && allTables.length === 0) {
        return <Loading />;
    }

    // Bấm In Bill: Ghi nhận thời gian ra (endedAt), cập nhật trạng thái đơn bàn thành ending nếu chưa kết thúc và mở modal in bill K80
    const handlePrintBill = async (order) => {
        try {
            setEndingOrderId(order._id);
            let orderData = order;

            // Nếu đơn chưa kết thúc (đang dùng / active), gọi end_table_order để chốt thời gian ra và tạo mã SePay
            if (order.status !== 'ending') {
                const res = await Axios({
                    ...SummaryApi.end_table_order,
                    data: { orderId: order._id }
                });
                if (res.data.success) {
                    orderData = res.data.data?.tableOrder || {
                        ...order,
                        status: 'ending',
                        endedAt: new Date(),
                        paymentId: res.data.data?.paymentCode
                    };
                }
            }

            // Chuẩn hóa định dạng đơn cho ThermalReceiptModal (đồng bộ 0% VAT, trừ đủ Voucher & Tiền cọc đặt bàn)
            const rawSubTotal = orderData.subTotal || orderData.total || 0;
            const voucherDisc = orderData.voucherDiscount || 0;
            const depositDisc = orderData.depositAmount || 0;
            const netPayable = Math.max(0, rawSubTotal - voucherDisc - depositDisc);

            const formattedOrder = {
                ...orderData,
                _id: orderData._id,
                orderId: orderData.orderId || `BÀN-${orderData.tableNumber}`,
                tableNumber: orderData.tableNumber,
                items: orderData.items || [],
                subTotal: rawSubTotal,
                discountAmt: voucherDisc,
                depositAmount: depositDisc,
                vatAmt: 0,
                totalAmt: netPayable,
                timeIn: orderData.createdAt || orderData.items?.[0]?.addedAt || new Date(),
                timeOut: orderData.endedAt || new Date(),
                endedAt: orderData.endedAt || new Date(),
                payment_status: orderData.status === 'paid' ? 'Đã thanh toán' : 'Chờ thanh toán',
                paymentId: orderData.paymentId
            };

            setSelectedOrderForReceipt(formattedOrder);
            setOpenReceiptModal(true);
            onReload && onReload();
        } catch (error) {
            console.error('Error opening thermal receipt modal:', error);
            toast.error(error.response?.data?.message || 'Không thể tạo hóa đơn in');
        } finally {
            setEndingOrderId(null);
        }
    };

    const handleOpenAddFood = (table) => {
        const target =
            typeof table === 'string'
                ? allTables.find(
                      (t) => t.tableNumber?.toUpperCase().trim() === table.toUpperCase().trim()
                  ) || { tableNumber: table }
                : table;
        if (isMaintenanceTable(target)) {
            toast.error(`Bàn ${target.tableNumber} đang bảo trì hoặc ngừng phục vụ, không thể đặt món`);
            return;
        }
        setAddModalTableNumber(target.tableNumber);
        setOpenAddModal(true);
    };

    // Xác nhận đã bưng món ăn ra bàn cho khách
    const handleMarkServed = async (orderId, itemId) => {
        try {
            await Axios({
                ...SummaryApi.update_kitchen_item_status,
                data: { orderId, itemId, status: 'served' }
            });
            toast.success('Đã xác nhận bưng món cho khách');
            onReload && onReload();
        } catch (error) {
            console.error(error);
            toast.error('Lỗi khi cập nhật trạng thái phục vụ');
        }
    };

    return (
        <div className="space-y-4">
            {/* Banner hiển thị khi được điều hướng từ thông báo món ăn hoàn tất */}
            {targetTable && (
                <div className="bg-orange-500/10 border-2 border-orange-500/40 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-center gap-3">
                        <span className="p-2 px-3 rounded-xl bg-orange-600 text-white font-black text-sm tracking-wide shadow-sm shrink-0">
                            Bàn {targetTable.toUpperCase()}
                        </span>
                        <div>
                            <p className="text-sm font-bold text-foreground flex items-center gap-2">
                                <span>🍽️ Món ăn đã hoàn tất cần phục vụ cho Bàn {targetTable.toUpperCase()}</span>
                                <Badge className="bg-green-600 hover:bg-green-600 text-white text-[10px] font-bold">
                                    Theo thông báo
                                </Badge>
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Nhân viên kiểm tra món ăn bên dưới, bưng ra bàn cho khách và nhấn nút <strong>"Bưng món"</strong> để cập nhật.
                            </p>
                        </div>
                    </div>

                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            if (onClearTargetTable) onClearTargetTable();
                            setFilterTab('ALL');
                            setSearchQuery('');
                        }}
                        className="text-xs font-bold h-9 px-3.5 rounded-xl border-border hover:bg-muted cursor-pointer shrink-0"
                    >
                        ✕ Xem tất cả các bàn
                    </Button>
                </div>
            )}

            {/* Mobile POS Search, Status Filter & Order Cards (< md) */}
            <div className="md:hidden space-y-3">
                <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                        <Input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Tìm số bàn, tên khách..."
                            aria-label="Tìm số bàn, tên khách"
                            className="h-10 w-full pl-9 pr-8 text-xs sm:text-sm bg-card border-border/80 rounded-xl shadow-xs"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                aria-label="Xóa từ khóa tìm kiếm"
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    <Select
                        value={filterTab}
                        onValueChange={(val) => {
                            if (targetTable && onClearTargetTable) onClearTargetTable();
                            setFilterTab(val);
                        }}
                    >
                        <SelectTrigger
                            aria-label="Lọc theo trạng thái đơn bàn"
                            className="w-[115px] sm:w-44 h-10 text-xs sm:text-sm font-medium bg-card border-border/80 rounded-xl shadow-xs shrink-0"
                        >
                            <SelectValue placeholder="Tất cả" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="ALL" className="text-xs sm:text-sm">
                                Tất cả
                            </SelectItem>
                            <SelectItem value="READY" className="text-xs sm:text-sm">
                                Món xong
                            </SelectItem>
                            <SelectItem value="COOKING" className="text-xs sm:text-sm">
                                Đang nấu
                            </SelectItem>
                            <SelectItem value="IN_USE" className="text-xs sm:text-sm">
                                Đang phục vụ
                            </SelectItem>
                            <SelectItem value="AVAILABLE" className="text-xs sm:text-sm">
                                Bàn trống
                            </SelectItem>
                            {maintenanceTablesCount > 0 && (
                                <SelectItem value="MAINTENANCE" className="text-xs sm:text-sm">
                                    Bảo trì
                                </SelectItem>
                            )}
                        </SelectContent>
                    </Select>
                </div>

                {mobileFilteredTables.length === 0 ? (
                    <div className="rounded-2xl border border-border/80 bg-card p-6 text-center shadow-xs">
                        <Utensils className="mx-auto h-9 w-9 text-muted-foreground/30 mb-2" />
                        <p className="text-sm font-bold text-foreground">
                            {searchQuery
                                ? 'Không tìm thấy bàn hoặc khách hàng phù hợp'
                                : filterTab === 'READY'
                                ? 'Chưa có bàn nào có món nấu xong'
                                : filterTab === 'COOKING'
                                ? 'Hiện không có bàn nào đang chờ nấu'
                                : filterTab === 'IN_USE'
                                ? 'Hiện tại không có bàn nào đang phục vụ'
                                : filterTab === 'AVAILABLE'
                                ? 'Hiện tại tất cả các bàn đều đang có khách'
                                : 'Chưa có dữ liệu bàn ăn trong hệ thống'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                            {searchQuery || filterTab !== 'ALL'
                                ? 'Thử xóa từ khóa hoặc chuyển bộ lọc sang Tất cả.'
                                : 'Vui lòng kiểm tra lại cấu hình sơ đồ bàn.'}
                        </p>
                        {(searchQuery || filterTab !== 'ALL' || targetTable) && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                    if (targetTable && onClearTargetTable) onClearTargetTable();
                                    setFilterTab('ALL');
                                    setSearchQuery('');
                                }}
                                className="mt-3 h-9 px-3.5 text-xs font-semibold rounded-xl cursor-pointer"
                            >
                                Xem tất cả các bàn
                            </Button>
                        )}
                    </div>
                ) : (
                    <div className="space-y-3">
                        {mobileFilteredTables.map((table) => {
                            const tableKey = table.tableNumber?.toUpperCase().trim() || '';
                            const isVip = isVipTable(table.tableNumber, table.type, table.location);
                            const isTarget = Boolean(
                                targetTable && tableKey === targetTable.toUpperCase().trim()
                            );
                            const activeOrder = findOrderForTable(orders, table);
                            const hasOrder = Boolean(activeOrder);
                            const isMaintenance = isMaintenanceTable(table);
                            const badgeCode = getMobileBadgeCode(table.tableNumber);
                            const badgeSizeClass =
                                badgeCode.length <= 3
                                    ? 'text-sm'
                                    : badgeCode.length <= 5
                                    ? 'text-xs'
                                    : 'text-[11px]';
                            const displayName = getMobileTableTitle(table, isVip);

                            if (!hasOrder) {
                                return (
                                    <div
                                        key={table._id || table.tableNumber}
                                        data-table-card={tableKey}
                                        className={`rounded-2xl border border-border/80 bg-card p-3.5 sm:p-5 shadow-xs flex items-center justify-between gap-2.5 ${
                                            isMaintenance ? 'opacity-75' : ''
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                            <div
                                                className={`w-11 h-11 rounded-xl flex items-center justify-center font-extrabold shrink-0 tracking-tight bg-muted text-muted-foreground ${badgeSizeClass}`}
                                            >
                                                {badgeCode}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="font-bold text-[15px] text-foreground truncate leading-snug">
                                                    {displayName}
                                                </div>
                                                <p className="text-xs text-muted-foreground truncate mt-0.5 leading-snug">
                                                    {table.capacity || 4} chỗ ·{' '}
                                                    {table.location || (isVip ? 'Phòng VIP' : 'Tầng 1')}
                                                </p>
                                            </div>
                                        </div>

                                        {isMaintenance ? (
                                            <span className="shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold bg-muted text-muted-foreground border border-border whitespace-nowrap">
                                                <Wrench className="w-3 h-3 shrink-0" />
                                                Bảo trì
                                            </span>
                                        ) : (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => handleOpenAddFood(table)}
                                                className="h-9 px-3 has-[>svg]:px-3 rounded-xl text-xs font-semibold border-primary/35 text-primary hover:bg-primary/10 shrink-0 gap-1.5 cursor-pointer"
                                            >
                                                <Plus className="w-3.5 h-3.5 shrink-0" />
                                                <span>Đặt món</span>
                                            </Button>
                                        )}
                                    </div>
                                );
                            }

                            const isEndingBusy = endingOrderId === activeOrder._id;
                            const items = activeOrder.items || [];
                            const itemsCount = items.length;
                            const readyDishesCount = items.filter((i) => i.status === 'done').length;
                            const allDishesServed =
                                itemsCount > 0 && items.every((i) => i.status === 'served');
                            const isWaitingPayment =
                                activeOrder.status === 'ending' && allDishesServed;
                            const isCustomerRequestedPayment = Boolean(
                                activeOrder.paymentRequest?.requested
                            );
                            const isExpanded = Boolean(expandedTables[tableKey]);
                            const orderTime = formatOrderTime(activeOrder);
                            const customerLabel = getCustomerDisplayName(activeOrder, table);

                            const activeKitchenItems = items
                                .filter((i) => (i.status || 'pending') !== 'served')
                                .sort(
                                    (a, b) =>
                                        (ITEM_STATUS_PRIORITY[a.status || 'pending'] ?? 9) -
                                        (ITEM_STATUS_PRIORITY[b.status || 'pending'] ?? 9)
                                );
                            const previewItems = activeKitchenItems.slice(0, 3);
                            const extraPreviewCount = Math.max(
                                0,
                                activeKitchenItems.length - previewItems.length
                            );

                            const rawSubTotal = activeOrder.subTotal || activeOrder.total || 0;
                            const voucherDisc = activeOrder.voucherDiscount || 0;
                            const depositDisc = activeOrder.depositAmount || 0;
                            const netPayable = Math.max(
                                0,
                                rawSubTotal - voucherDisc - depositDisc
                            );

                            const statusPill = isCustomerRequestedPayment
                                ? {
                                      label: 'Yêu cầu TT',
                                      className:
                                          'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35 animate-pulse',
                                  }
                                : readyDishesCount > 0
                                ? {
                                      label: `${readyDishesCount} món xong`,
                                      className:
                                          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
                                  }
                                : isWaitingPayment
                                ? {
                                      label: 'Chờ thanh toán',
                                      className:
                                          'bg-primary/15 text-primary border-primary/30',
                                  }
                                : {
                                      label: 'Đang phục vụ',
                                      className:
                                          'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
                                  };

                            return (
                                <div
                                    key={table._id || table.tableNumber}
                                    data-table-card={tableKey}
                                    className={`rounded-2xl border bg-card p-3.5 sm:p-5 shadow-xs transition-all ${
                                        isTarget
                                            ? 'border-primary ring-2 ring-primary/40 shadow-md'
                                            : isCustomerRequestedPayment
                                            ? 'border-rose-500/70 ring-1 ring-rose-500/30 shadow-sm'
                                            : 'border-border/80'
                                    }`}
                                >
                                    {/* Top Header Row */}
                                    <div className="flex items-start justify-between gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => toggleExpandTable(tableKey)}
                                            aria-expanded={isExpanded}
                                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                        >
                                            <span
                                                className={`w-11 h-11 rounded-xl flex items-center justify-center font-extrabold shrink-0 tracking-tight ${badgeSizeClass} ${
                                                    readyDishesCount > 0 ||
                                                    isCustomerRequestedPayment
                                                        ? 'bg-primary text-primary-foreground shadow-xs'
                                                        : 'bg-primary/10 text-primary'
                                                }`}
                                            >
                                                {badgeCode}
                                            </span>
                                            <span className="min-w-0 flex-1 block">
                                                <span className="flex items-center gap-1 min-w-0">
                                                    <span className="font-bold text-[15px] text-foreground truncate leading-snug">
                                                        {displayName}
                                                    </span>
                                                    <span className="text-foreground/60 font-bold shrink-0">
                                                        ·
                                                    </span>
                                                    <span className="font-bold text-[15px] text-foreground shrink-0 whitespace-nowrap">
                                                        {itemsCount} món
                                                    </span>
                                                    <ChevronDown
                                                        className={`w-3.5 h-3.5 text-muted-foreground/70 shrink-0 transition-transform ${
                                                            isExpanded ? 'rotate-180' : ''
                                                        }`}
                                                    />
                                                </span>
                                                <span className="block text-xs text-muted-foreground truncate mt-0.5 leading-snug">
                                                    {orderTime ? `${orderTime} · ` : ''}
                                                    {customerLabel}
                                                </span>
                                            </span>
                                        </button>

                                        <span
                                            className={`shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border whitespace-nowrap mt-0.5 ${statusPill.className}`}
                                        >
                                            {statusPill.label}
                                        </span>
                                    </div>

                                    {/* Customer payment request strip */}
                                    {isCustomerRequestedPayment && (
                                        <div className="mt-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                                            <span className="truncate">
                                                Khách yêu cầu thanh toán
                                                {activeOrder.paymentRequest?.preference === 'cash'
                                                    ? ' (Tiền mặt)'
                                                    : activeOrder.paymentRequest?.preference ===
                                                      'qr'
                                                    ? ' (VietQR)'
                                                    : ''}
                                            </span>
                                            <span className="shrink-0 font-bold">Mang bill</span>
                                        </div>
                                    )}

                                    {/* Collapsed Highlighted Dish Preview Strip */}
                                    {!isExpanded && previewItems.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => toggleExpandTable(tableKey)}
                                            className="w-full text-left mt-2.5 bg-primary/5 hover:bg-primary/10 transition-colors rounded-xl px-3 py-2 space-y-1.5 cursor-pointer"
                                        >
                                            {previewItems.map((item, idx) => {
                                                const itemStatus = item.status || 'pending';
                                                return (
                                                    <span
                                                        key={item._id || idx}
                                                        className="flex items-center justify-between gap-2 text-xs"
                                                    >
                                                        <span className="min-w-0 flex-1 truncate text-foreground">
                                                            <span className="font-bold tabular-nums">
                                                                {item.quantity}x
                                                            </span>{' '}
                                                            <span className="font-medium">
                                                                {item.name}
                                                            </span>
                                                        </span>
                                                        <span
                                                            className={`shrink-0 inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                                                                itemStatus === 'done'
                                                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                                    : itemStatus === 'cooking'
                                                                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                                                    : 'bg-muted text-muted-foreground'
                                                            }`}
                                                        >
                                                            {itemStatus === 'done'
                                                                ? 'Sẵn sàng'
                                                                : itemStatus === 'cooking'
                                                                ? 'Đang nấu'
                                                                : 'Chờ nấu'}
                                                        </span>
                                                    </span>
                                                );
                                            })}
                                            {extraPreviewCount > 0 && (
                                                <span className="block pt-0.5 text-[11px] font-medium text-primary">
                                                    +{extraPreviewCount} món khác · Chạm để xem chi tiết
                                                </span>
                                            )}
                                        </button>
                                    )}

                                    {/* Expanded Full Dish List & Waiter Controls */}
                                    {isExpanded && (
                                        <div className="mt-2.5 bg-primary/5 rounded-xl p-3 space-y-2.5">
                                            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/60">
                                                <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                                                    Chi tiết món ({itemsCount})
                                                </span>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={isMaintenance}
                                                    onClick={() => handleOpenAddFood(table)}
                                                    className="h-7 px-2.5 has-[>svg]:px-2.5 rounded-lg text-[11px] font-semibold border-primary/35 text-primary hover:bg-primary/10 bg-card gap-1 cursor-pointer"
                                                >
                                                    <Plus className="w-3 h-3 shrink-0" />
                                                    <span>
                                                        {isMaintenance ? 'Bảo trì' : 'Thêm món'}
                                                    </span>
                                                </Button>
                                            </div>

                                            <ul className="divide-y divide-border/50">
                                                {items.map((item, idx) => {
                                                    const itemStatus = item.status || 'pending';
                                                    return (
                                                        <li
                                                            key={item._id || idx}
                                                            className="py-2 first:pt-0 last:pb-0 space-y-1"
                                                        >
                                                            <div className="flex items-start justify-between gap-2 text-xs">
                                                                <div className="min-w-0 flex-1 text-foreground">
                                                                    <span className="font-bold tabular-nums">
                                                                        {item.quantity}x
                                                                    </span>{' '}
                                                                    <span className="font-semibold">
                                                                        {item.name}
                                                                    </span>
                                                                    {item.notes && (
                                                                        <p className="text-[11px] text-amber-700 dark:text-amber-400 italic mt-0.5">
                                                                            Ghi chú: {item.notes}
                                                                        </p>
                                                                    )}
                                                                </div>
                                                                <span className="font-bold text-foreground tabular-nums whitespace-nowrap shrink-0">
                                                                    {(
                                                                        item.price * item.quantity
                                                                    ).toLocaleString('vi-VN')}
                                                                    đ
                                                                </span>
                                                            </div>

                                                            <div className="flex items-center justify-between gap-2">
                                                                <span
                                                                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                                                        itemStatus === 'done'
                                                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                                            : itemStatus ===
                                                                              'cooking'
                                                                            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                                                            : itemStatus ===
                                                                              'pending'
                                                                            ? 'bg-muted text-muted-foreground'
                                                                            : 'bg-muted/70 text-muted-foreground font-medium'
                                                                    }`}
                                                                >
                                                                    {itemStatus === 'done'
                                                                        ? 'Sẵn sàng'
                                                                        : itemStatus === 'cooking'
                                                                        ? 'Đang nấu'
                                                                        : itemStatus === 'pending'
                                                                        ? 'Chờ nấu'
                                                                        : 'Đã phục vụ'}
                                                                </span>

                                                                {itemStatus === 'done' && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            handleMarkServed(
                                                                                activeOrder._id,
                                                                                item._id
                                                                            )
                                                                        }
                                                                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer"
                                                                    >
                                                                        <Check className="w-3 h-3 shrink-0" />
                                                                        Bưng món
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </li>
                                                    );
                                                })}
                                            </ul>

                                            {(voucherDisc > 0 || depositDisc > 0) && (
                                                <div className="border-t border-border/60 pt-2 space-y-0.5 text-[11px] text-muted-foreground">
                                                    {voucherDisc > 0 && (
                                                        <div className="flex items-center justify-between">
                                                            <span>Voucher giảm giá</span>
                                                            <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                                                                -{voucherDisc.toLocaleString('vi-VN')}đ
                                                            </span>
                                                        </div>
                                                    )}
                                                    {depositDisc > 0 && (
                                                        <div className="flex items-center justify-between">
                                                            <span>Trừ cọc đặt bàn</span>
                                                            <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                                                -{depositDisc.toLocaleString('vi-VN')}đ
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Bottom Total & Actions Row */}
                                    <div className="border-t border-border/60 pt-2.5 mt-2.5 flex items-center justify-between gap-2">
                                        <div className="min-w-0">
                                            <div className="text-[11px] text-muted-foreground leading-tight">
                                                Tạm tính
                                            </div>
                                            <div className="text-base font-extrabold text-primary tabular-nums leading-tight mt-0.5 truncate">
                                                {netPayable.toLocaleString('vi-VN')}đ
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={isEndingBusy}
                                                onClick={() => handlePrintBill(activeOrder)}
                                                className="h-9 px-3 has-[>svg]:px-3 rounded-xl text-xs font-semibold gap-1.5 bg-card cursor-pointer"
                                            >
                                                <Printer className="w-3.5 h-3.5 shrink-0" />
                                                <span>In bill</span>
                                            </Button>

                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={isEndingBusy}
                                                onClick={() => handlePrintBill(activeOrder)}
                                                className={`h-9 px-3.5 has-[>svg]:px-3.5 rounded-xl text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs cursor-pointer ${
                                                    isCustomerRequestedPayment
                                                        ? 'ring-2 ring-rose-500/60'
                                                        : ''
                                                }`}
                                            >
                                                <QrCode className="w-3.5 h-3.5 shrink-0" />
                                                <span>
                                                    {isEndingBusy ? 'Đang mở…' : 'Thu tiền'}
                                                </span>
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Thanh Tab lọc duy nhất gồm 3 tab đồng bộ chuẩn CategoryPage (Desktop >= md) */}
            <div className="hidden md:flex md:items-center justify-between gap-3 bg-card border border-border/80 p-3.5 sm:p-4 rounded-xl shadow-xs">
                <div className="inline-flex items-center gap-1 bg-muted p-1 rounded-xl border border-border/60 overflow-x-auto max-w-full touch-scroll scrollbar-hide min-h-11">
                    {/* Tab 1: Tất cả */}
                    <button
                        type="button"
                        onClick={() => {
                            if (targetTable && onClearTargetTable) onClearTargetTable();
                            setFilterTab('ALL');
                        }}
                        className={`shrink-0 h-9 px-4 rounded-lg text-xs sm:text-sm font-semibold border transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            !targetTable && filterTab === 'ALL'
                                ? 'bg-card text-foreground border-border/70 shadow-xs'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        <LayoutGrid className="w-4 h-4 shrink-0" />
                        <span>Tất cả ({totalTablesCount})</span>
                    </button>

                    {/* Tab 2: Bàn đang sử dụng */}
                    <button
                        type="button"
                        onClick={() => {
                            if (targetTable && onClearTargetTable) onClearTargetTable();
                            setFilterTab('IN_USE');
                        }}
                        className={`shrink-0 h-9 px-4 rounded-lg text-xs sm:text-sm font-semibold border transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            !targetTable && filterTab === 'IN_USE'
                                ? 'bg-card text-foreground border-border/70 shadow-xs'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        <Utensils className="w-4 h-4 shrink-0" />
                        <span>Bàn đang sử dụng ({occupiedTablesCount})</span>
                    </button>

                    {/* Tab 3: Bàn trống */}
                    <button
                        type="button"
                        onClick={() => {
                            if (targetTable && onClearTargetTable) onClearTargetTable();
                            setFilterTab('AVAILABLE');
                        }}
                        className={`shrink-0 h-9 px-4 rounded-lg text-xs sm:text-sm font-semibold border transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            !targetTable && filterTab === 'AVAILABLE'
                                ? 'bg-card text-foreground border-border/70 shadow-xs'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        <Check className="w-4 h-4 shrink-0" />
                        <span>Bàn trống ({availableTablesCount})</span>
                    </button>

                    {maintenanceTablesCount > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                if (targetTable && onClearTargetTable) onClearTargetTable();
                                setFilterTab('MAINTENANCE');
                            }}
                            className={`shrink-0 h-9 px-4 rounded-lg text-xs sm:text-sm font-semibold border transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                !targetTable && filterTab === 'MAINTENANCE'
                                    ? 'bg-card text-foreground border-border/70 shadow-xs'
                                    : 'border-transparent text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <Wrench className="w-4 h-4 shrink-0 text-slate-500" />
                            <span>Bảo trì ({maintenanceTablesCount})</span>
                        </button>
                    )}
                </div>

                <div className="text-xs sm:text-sm text-muted-foreground flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    Cập nhật tự động thời gian thực
                </div>
            </div>

            {/* Grid hiển thị danh sách bàn theo Tab đang chọn (Desktop >= md) */}
            <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
                {filteredTables.length === 0 ? (
                    <div className="col-span-full text-center py-12 px-4 bg-card border border-border/80 rounded-xl">
                        <Utensils className="mx-auto h-10 w-10 text-muted-foreground/30 mb-2" />
                        <p className="text-sm font-bold text-foreground">
                            {filterTab === 'IN_USE'
                                ? 'Hiện tại không có bàn nào đang sử dụng'
                                : filterTab === 'AVAILABLE'
                                ? 'Hiện tại toàn bộ các bàn đều đang có khách sử dụng'
                                : 'Chưa có dữ liệu bàn ăn trong hệ thống'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                            {filterTab === 'IN_USE'
                                ? 'Tất cả các bàn đều đang trống và sẵn sàng đón khách vào ngồi.'
                                : filterTab === 'AVAILABLE'
                                ? 'Nhà hàng đã kín bàn. Khi khách thanh toán, bàn sẽ tự động trống.'
                                : 'Vui lòng kiểm tra lại cấu hình sơ đồ bàn.'}
                        </p>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                                if (targetTable && onClearTargetTable) onClearTargetTable();
                                setFilterTab('ALL');
                            }}
                            className="mt-3 text-xs h-8 font-semibold cursor-pointer"
                        >
                            Xem tất cả các bàn
                        </Button>
                    </div>
                ) : (
                    filteredTables.map((table) => {
                        const isVip = isVipTable(table.tableNumber, table.type, table.location);
                        const isTarget = targetTable && table.tableNumber?.toUpperCase().trim() === targetTable.toUpperCase().trim();
                        const activeOrder = findOrderForTable(orders, table);

                        const hasOrder = Boolean(activeOrder);
                        const isMaintenance = isMaintenanceTable(table);
                        const isEndingBusy = activeOrder && endingOrderId === activeOrder._id;
                        const readyDishesCount =
                            activeOrder?.items?.filter((i) => i.status === 'done').length || 0;
                        const allDishesServed =
                            activeOrder?.items?.length > 0 &&
                            activeOrder.items.every((i) => i.status === 'served');

                        // Đơn chỉ chuyển sang "Chờ thanh toán" khi đã bấm in bill / ending VÀ toàn bộ món đã được bưng phục vụ
                        const isWaitingPayment = activeOrder?.status === 'ending' && allDishesServed;
                        const isCustomerRequestedPayment = Boolean(activeOrder?.paymentRequest?.requested);

                        return (
                            <div
                                key={table._id || table.tableNumber}
                                id={`table-card-${table.tableNumber?.toUpperCase().trim()}`}
                                data-table-card={table.tableNumber?.toUpperCase().trim()}
                                className={`bg-card rounded-2xl shadow-sm overflow-hidden border transition-all flex flex-col justify-between ${
                                        isTarget
                                            ? 'ring-4 ring-orange-500 shadow-2xl scale-[1.01]'
                                            : isMaintenance && !hasOrder
                                            ? 'border-slate-400/50 dark:border-slate-600/60 opacity-85'
                                            : isCustomerRequestedPayment
                                            ? 'ring-2 ring-rose-500 border-rose-500/80 shadow-lg'
                                            : isVip
                                            ? 'border-purple-500/40 hover:border-purple-500 hover:shadow-md hover:shadow-purple-500/10'
                                            : 'border-orange-500/40 hover:border-orange-500 hover:shadow-md hover:shadow-orange-500/10'
                                }`}
                            >
                                <div>
                                    {/* Card Header: Bảo trì màu xám, Bàn VIP màu tím, Bàn thường màu cam */}
                                    <div
                                        className={`px-4 py-3 text-white flex justify-between items-center ${
                                            isMaintenance && !hasOrder
                                                ? 'bg-gradient-to-r from-slate-600 to-slate-700'
                                                : isVip
                                                ? 'bg-gradient-to-r from-purple-600 to-indigo-600'
                                                : 'bg-gradient-to-r from-orange-500 to-amber-600'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2">
                                            <h3 className="font-black text-lg tracking-tight flex items-center gap-1.5">
                                                {isVip && (
                                                    <Crown
                                                        size={16}
                                                        className="text-amber-300 drop-shadow-xs"
                                                    />
                                                )}
                                                Bàn {table.tableNumber}
                                            </h3>
                                            {isTarget && (
                                                <Badge className="bg-white text-orange-600 font-extrabold text-[10px] animate-pulse shadow-sm">
                                                    CẦN PHỤC VỤ
                                                </Badge>
                                            )}
                                            {isCustomerRequestedPayment ? (
                                                <Badge className="bg-rose-500 text-white font-extrabold text-[10px] animate-pulse shadow-md border-0">
                                                    🔔 YÊU CẦU THANH TOÁN
                                                </Badge>
                                            ) : hasOrder ? (
                                                <Badge
                                                    variant="secondary"
                                                    className="text-[11px] font-bold border-0 bg-white/20 text-white"
                                                >
                                                    {isWaitingPayment
                                                        ? 'Chờ thanh toán'
                                                        : 'Đang dùng bữa'}
                                                </Badge>
                                            ) : isMaintenance ? (
                                                <Badge
                                                    variant="secondary"
                                                    className="text-[11px] font-bold border-0 bg-amber-500/90 text-white shadow-xs inline-flex items-center gap-1"
                                                >
                                                    <Wrench size={11} />
                                                    Đang bảo trì
                                                </Badge>
                                            ) : (
                                                <Badge
                                                    variant="secondary"
                                                    className="text-[11px] font-bold border-0 bg-emerald-500 text-white shadow-xs"
                                                >
                                                    ✓ Bàn trống
                                                </Badge>
                                            )}
                                        </div>

                                        {hasOrder ? (
                                            <span className="text-xs bg-black/25 backdrop-blur-sm text-white px-2.5 py-0.5 rounded-full font-bold">
                                                {activeOrder.items?.length || 0} món
                                            </span>
                                        ) : (
                                            <span className="text-[11px] bg-black/20 backdrop-blur-sm text-white/90 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                                                <Users size={12} /> {table.capacity || 4} chỗ
                                            </span>
                                        )}
                                    </div>

                                    {/* TH1: BÀN ĐANG CÓ ĐƠN (Đang dùng / Đang nấu) */}
                                    {hasOrder ? (
                                        <>
                                            {/* Banner thông báo nếu khách hàng đã bấm yêu cầu thanh toán */}
                                            {isCustomerRequestedPayment && (
                                                <div className="bg-rose-500/15 text-rose-700 dark:text-rose-300 px-4 py-2 text-xs font-bold flex items-center justify-between border-b border-rose-500/30 animate-pulse">
                                                    <span className="flex items-center gap-1.5">
                                                        🔔 Khách yêu cầu thanh toán
                                                        {activeOrder?.paymentRequest?.preference === 'cash'
                                                            ? ' (Tiền mặt)'
                                                            : activeOrder?.paymentRequest?.preference === 'qr'
                                                            ? ' (Mã QR VietQR)'
                                                            : ''}
                                                    </span>
                                                    <span className="text-[10px] font-bold bg-rose-600 text-white px-2 py-0.5 rounded-full shadow-xs">
                                                        Mang bill tới bàn
                                                    </span>
                                                </div>
                                            )}

                                            {/* Banner thông báo nếu có món bếp nấu xong */}
                                            {readyDishesCount > 0 && (
                                                <div className="bg-green-500/15 text-green-700 dark:text-green-300 px-4 py-2 text-xs font-bold flex items-center justify-between border-b border-green-500/25 animate-pulse">
                                                    <span className="flex items-center gap-1.5">
                                                        <Sparkles
                                                            size={14}
                                                            className="text-green-600 shrink-0"
                                                        />
                                                        Có {readyDishesCount} món đã xong, vui lòng bưng ra bàn!
                                                    </span>
                                                </div>
                                            )}

                                            {/* Danh sách món ăn của bàn */}
                                            <div className="p-4 max-h-72 overflow-y-auto divide-y divide-border/60">
                                                <ul className="space-y-3">
                                                    {activeOrder.items?.map((item, index) => {
                                                        const itemStatus = item.status || 'pending';
                                                        return (
                                                            <li
                                                                key={item._id || index}
                                                                className="pt-2.5 first:pt-0 flex justify-between items-start gap-2"
                                                            >
                                                                <div className="flex-1 min-w-0">
                                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                                        <span className="font-bold text-sm text-foreground truncate">
                                                                            {item.name}
                                                                        </span>
                                                                        <span
                                                                            className={`font-extrabold text-xs px-1 rounded ${
                                                                                isVip
                                                                                    ? 'text-purple-600 bg-purple-500/10'
                                                                                    : 'text-orange-600 bg-orange-500/10'
                                                                            }`}
                                                                        >
                                                                            x{item.quantity}
                                                                        </span>
                                                                    </div>

                                                                    {item.notes && (
                                                                        <div className="text-[11px] text-amber-600 dark:text-amber-400 italic mt-0.5">
                                                                            Ghi chú: {item.notes}
                                                                        </div>
                                                                    )}

                                                                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                                                                        <span
                                                                            className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                                                                itemStatus === 'pending'
                                                                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                                                                    : itemStatus === 'cooking'
                                                                                    ? 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300'
                                                                                    : itemStatus === 'done'
                                                                                    ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300 font-bold ring-1 ring-green-500/40'
                                                                                    : 'bg-muted text-muted-foreground'
                                                                            }`}
                                                                        >
                                                                            {itemStatus === 'pending' &&
                                                                                '⏳ Chờ chế biến'}
                                                                            {itemStatus === 'cooking' &&
                                                                                '🔥 Đang nấu'}
                                                                            {itemStatus === 'done' &&
                                                                                '✅ Bếp đã nấu xong'}
                                                                            {itemStatus === 'served' &&
                                                                                '🍽️ Đã phục vụ'}
                                                                        </span>

                                                                        {itemStatus === 'done' && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    handleMarkServed(
                                                                                        activeOrder._id,
                                                                                        item._id
                                                                                    )
                                                                                }
                                                                                className="text-[11px] text-green-600 hover:text-green-700 font-bold flex items-center gap-1 bg-green-500/10 px-2 py-0.5 rounded-full border border-green-500/30 transition-colors cursor-pointer"
                                                                                title="Xác nhận đã bưng món tới bàn"
                                                                            >
                                                                                <Check size={12} /> Bưng món
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                <div className="text-right text-xs font-bold text-foreground whitespace-nowrap pl-2">
                                                                    {(
                                                                        item.price * item.quantity
                                                                    ).toLocaleString('vi-VN')}{' '}
                                                                    đ
                                                                </div>
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            </div>
                                        </>
                                    ) : (
                                        /* TH2: BÀN TRỐNG (Chưa có đơn) */
                                        <div className="p-6 text-center flex flex-col items-center justify-center min-h-[160px] text-muted-foreground">
                                            <div
                                                className={`p-3.5 rounded-2xl mb-2.5 ${
                                                    isVip
                                                        ? 'bg-purple-500/10 text-purple-600'
                                                        : 'bg-orange-500/10 text-orange-600'
                                                }`}
                                            >
                                                <Utensils size={28} />
                                            </div>
                                            <p className="text-xs font-semibold text-foreground">
                                                Bàn trống sẵn sàng đón khách
                                            </p>
                                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                                {table.capacity || 4} chỗ ngồi •{' '}
                                                {table.location ||
                                                    (isVip ? 'Phòng VIP' : 'Tầng 1')}
                                            </p>
                                        </div>
                                    )}
                                </div>

                                {/* Card Footer */}
                                <div>
                                    {hasOrder ? (
                                        <>
                                            <div className="bg-muted/30 px-4 py-2.5 border-t border-border flex justify-between items-center">
                                                <span className="font-semibold text-xs text-muted-foreground">
                                                    Tổng tiền bàn:
                                                </span>
                                                <span
                                                    className={`font-black text-lg ${
                                                        isVip
                                                            ? 'text-purple-600 dark:text-purple-400'
                                                            : 'text-orange-600 dark:text-orange-400'
                                                    }`}
                                                >
                                                    {activeOrder.total?.toLocaleString('vi-VN')} đ
                                                </span>
                                            </div>

                                            <div className="p-3 bg-card border-t border-border flex flex-wrap gap-2">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={isMaintenance}
                                                    onClick={() =>
                                                        handleOpenAddFood(table)
                                                    }
                                                    className={`flex-1 text-xs h-9 font-semibold ${
                                                        isMaintenance
                                                            ? 'opacity-50 cursor-not-allowed'
                                                            : isVip
                                                            ? 'hover:border-purple-500 hover:text-purple-600'
                                                            : 'hover:border-orange-500 hover:text-orange-600'
                                                    }`}
                                                >
                                                    <Plus
                                                        size={14}
                                                        className={`mr-1 ${
                                                            isVip
                                                                ? 'text-purple-600'
                                                                : 'text-orange-600'
                                                        }`}
                                                    />{' '}
                                                    {isMaintenance ? 'Đang bảo trì' : 'Thêm món'}
                                                </Button>

                                                <Button
                                                    size="sm"
                                                    onClick={() => handlePrintBill(activeOrder)}
                                                    disabled={isEndingBusy}
                                                    className={`flex-1 text-xs h-9 text-white font-bold shadow-sm flex items-center justify-center gap-1.5 ${
                                                        isCustomerRequestedPayment
                                                            ? 'bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-700 hover:to-amber-700 ring-2 ring-rose-400 animate-pulse'
                                                            : isVip
                                                            ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-600/20'
                                                            : 'bg-orange-600 hover:bg-orange-700 shadow-orange-600/20'
                                                    }`}
                                                >
                                                    <Printer size={14} />
                                                    {isEndingBusy
                                                        ? 'Đang tải bill…'
                                                        : isCustomerRequestedPayment
                                                        ? 'In Bill & Thu Tiền'
                                                        : 'In Bill'}
                                                </Button>
                                            </div>
                                        </>
                                    ) : isMaintenance ? (
                                        /* Bàn bảo trì: Khóa thao tác đặt món */
                                        <div className="p-3 bg-muted/40 border-t border-border">
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                disabled
                                                className="w-full text-xs h-9 font-semibold flex items-center justify-center gap-1.5 text-muted-foreground border-dashed cursor-not-allowed"
                                            >
                                                <Wrench size={13} />
                                                Bàn đang bảo trì — Không thể đặt món
                                            </Button>
                                        </div>
                                    ) : (
                                        /* Bàn trống: Nút Đặt món ngay cho bàn */
                                        <div className="p-3 bg-card border-t border-border">
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                    handleOpenAddFood(table)
                                                }
                                                className={`w-full text-xs h-9 font-bold flex items-center justify-center gap-1.5 border-dashed transition-all ${
                                                    isVip
                                                        ? 'border-purple-500/50 text-purple-600 hover:bg-purple-500/10'
                                                        : 'border-orange-500/50 text-orange-600 hover:bg-orange-500/10'
                                                }`}
                                            >
                                                <PlusCircle size={14} />
                                                + Đặt món cho bàn
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Modal In Hóa Đơn Nhiệt K80 (có VietQR SePay & Tự động kết thúc khi thanh toán) */}
            <ThermalReceiptModal
                open={openReceiptModal}
                onClose={() => {
                    setOpenReceiptModal(false);
                    setSelectedOrderForReceipt(null);
                }}
                order={selectedOrderForReceipt}
                cashierName="Nhân viên POS"
                onPaymentSuccess={onReload}
            />

            {/* Modal Thêm món cho khách tại bàn */}
            <StaffAddOrderModal
                open={openAddModal}
                onClose={() => setOpenAddModal(false)}
                defaultTableNumber={addModalTableNumber}
                onOrderAdded={onReload}
            />
        </div>
    );
};

export default ActiveTableOrders;
