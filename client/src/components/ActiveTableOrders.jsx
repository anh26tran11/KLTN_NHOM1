import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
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
    Crown,
    PlusCircle,
    LayoutGrid,
    Wrench,
    Search,
    X,
    QrCode,
    ChevronDown,
    BellRing,
    Clock,
    Flame,
    CheckCircle2,
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import ThermalReceiptModal from './ThermalReceiptModal';
import StaffAddOrderModal from './StaffAddOrderModal';
import toast from 'react-hot-toast';
import { useLanguage } from '@/context/LanguageContext';

const LOCATION_KEY_MAP = {
    'Tầng 1': 'adminTables.locations.floor1',
    'Tầng 2': 'adminTables.locations.floor2',
    'Tầng 3': 'adminTables.locations.floor3',
    'Phòng VIP': 'adminTables.locations.vipRoom',
    'Khu VIP': 'adminTables.locations.vipArea',
    'Ngoài trời': 'adminTables.locations.outdoor',
    'Sân vườn': 'adminTables.locations.garden',
    'Ban công': 'adminTables.locations.balcony',
    'Khu gia đình': 'adminTables.locations.familyArea',
    'Gần cửa sổ': 'adminTables.locations.windowSeat',
};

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

const getMobileTableTitle = (table, isVip, t, language) => {
    const num = String(table.tableNumber || '').trim();
    if (isVip) {
        const vipMatch = num.match(/^V(?:IP)?[-_\s]?0*(\d+)$/i);
        if (vipMatch) return t('staffPos.vipRoomLabel', { number: vipMatch[1] });
    }
    if (/^(bàn|phòng)\s/i.test(num)) {
        if (language === 'en') {
            return num
                .replace(/^phòng\s+/i, 'Room ')
                .replace(/^bàn\s+/i, 'Table ');
        }
        return num;
    }
    return t('staffPos.tableLabel', { number: num });
};

const formatOrderTime = (order, language) => {
    const raw = order?.createdAt || order?.items?.[0]?.addedAt;
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(language === 'en' ? 'en-GB' : 'vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
    });
};

const getCustomerDisplayName = (order, table, t, translateLocation) => {
    const name =
        order?.customerName ||
        order?.userId?.name ||
        order?.customer?.name ||
        order?.customerContact?.name ||
        '';
    if (String(name).trim()) return String(name).trim();
    if (table?.location?.trim()) return translateLocation(table.location.trim());
    return t('staffPos.walkInGuest');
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
    const { t, language, localize } = useLanguage();
    const user = useSelector((state) => state.user);
    const translateLocation = useCallback(
        (loc) => {
            if (!loc || loc === 'Chưa xác định') {
                return t('adminTables.locations.unspecified');
            }
            const key = LOCATION_KEY_MAP[loc];
            return key ? t(key) : loc;
        },
        [t]
    );
    const getDishName = useCallback(
        (item) =>
            localize(item, 'name') ||
            localize(item?.productId, 'name') ||
            localize(item?.product_details, 'name') ||
            item?.name ||
            '',
        [localize]
    );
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
                          getMobileTableTitle(table, isVip, t, language),
                          table.location,
                          translateLocation(table.location),
                          ord?.customerName,
                          ord?.customerPhone,
                          ord?.userId?.name,
                          ord?.customer?.name,
                          ord?.customerContact?.name,
                          ...(ord?.items || []).map((it) => `${it.name || ''} ${getDishName(it)}`),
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
    }, [filteredTables, orders, searchQuery, targetTable, t, language, translateLocation, getDishName]);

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
            toast.error(error.response?.data?.message || t('staffPos.toasts.createBillError'));
        } finally {
            setEndingOrderId(null);
        }
    };

    const handleOpenAddFood = (table) => {
        const target =
            typeof table === 'string'
                ? allTables.find(
                      (tbl) => tbl.tableNumber?.toUpperCase().trim() === table.toUpperCase().trim()
                  ) || { tableNumber: table }
                : table;
        if (isMaintenanceTable(target)) {
            toast.error(t('staffPos.toasts.tableBlocked', { table: target.tableNumber }));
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
            toast.success(t('staffPos.toasts.servedSuccess'));
            onReload && onReload();
        } catch (error) {
            console.error(error);
            toast.error(t('staffPos.toasts.servedError'));
        }
    };

    return (
        <div className="space-y-4">
            {/* Banner hiển thị khi được điều hướng từ thông báo món ăn hoàn tất */}
            {targetTable && (
                <div className="bg-primary/10 border border-primary/35 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-center gap-3 min-w-0">
                        <span className="px-3 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-sm tracking-wide shadow-xs shrink-0">
                            {t('staffPos.tableLabel', { number: targetTable.toUpperCase() })}
                        </span>
                        <div className="min-w-0">
                            <p className="text-sm font-bold text-foreground flex items-center gap-2 flex-wrap">
                                <span className="inline-flex items-center gap-1.5">
                                    <Utensils className="w-4 h-4 text-primary shrink-0" />
                                    {t('staffPos.bannerReadyTitle', { table: targetTable.toUpperCase() })}
                                </span>
                                <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px] font-semibold">
                                    {t('staffPos.bannerFromNotification')}
                                </Badge>
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                {t('staffPos.bannerReadyDescBefore')}<strong>{t('staffPos.bannerServeQuote')}</strong>{t('staffPos.bannerReadyDescAfter')}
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
                        className="text-xs font-semibold h-9 px-3.5 rounded-xl border-border hover:bg-muted cursor-pointer shrink-0 inline-flex items-center gap-1.5"
                    >
                        <X className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('staffPos.viewAllTables')}</span>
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
                            placeholder={t('staffPos.searchPlaceholder')}
                            aria-label={t('staffPos.searchAria')}
                            className="h-10 w-full pl-9 pr-8 text-xs sm:text-sm bg-card border-border/80 rounded-xl shadow-xs"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                aria-label={t('staffPos.clearSearchAria')}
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
                            aria-label={t('staffPos.filterAria')}
                            className="w-[115px] sm:w-44 h-10 text-xs sm:text-sm font-medium bg-card border-border/80 rounded-xl shadow-xs shrink-0"
                        >
                            <SelectValue placeholder={t('staffPos.filters.all')} />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="ALL" className="text-xs sm:text-sm">
                                {t('staffPos.filters.all')}
                            </SelectItem>
                            <SelectItem value="READY" className="text-xs sm:text-sm">
                                {t('staffPos.filters.ready')}
                            </SelectItem>
                            <SelectItem value="COOKING" className="text-xs sm:text-sm">
                                {t('staffPos.filters.cooking')}
                            </SelectItem>
                            <SelectItem value="IN_USE" className="text-xs sm:text-sm">
                                {t('staffPos.filters.inUse')}
                            </SelectItem>
                            <SelectItem value="AVAILABLE" className="text-xs sm:text-sm">
                                {t('staffPos.filters.available')}
                            </SelectItem>
                            {maintenanceTablesCount > 0 && (
                                <SelectItem value="MAINTENANCE" className="text-xs sm:text-sm">
                                    {t('staffPos.filters.maintenance')}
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
                                ? t('staffPos.empty.searchNoMatch')
                                : filterTab === 'READY'
                                ? t('staffPos.empty.noReady')
                                : filterTab === 'COOKING'
                                ? t('staffPos.empty.noCooking')
                                : filterTab === 'IN_USE'
                                ? t('staffPos.empty.noInUse')
                                : filterTab === 'AVAILABLE'
                                ? t('staffPos.empty.allOccupied')
                                : t('staffPos.empty.noTables')}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                            {searchQuery || filterTab !== 'ALL'
                                ? t('staffPos.empty.tryResetHint')
                                : t('staffPos.empty.checkConfigHint')}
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
                                {t('staffPos.viewAllTables')}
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
                            const displayName = getMobileTableTitle(table, isVip, t, language);
                            const locationDisplay = translateLocation(
                                table.location || (isVip ? 'Phòng VIP' : 'Tầng 1')
                            );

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
                                                    {t('staffPos.seatsCount', { count: table.capacity || 4 })} ·{' '}
                                                    {locationDisplay}
                                                </p>
                                            </div>
                                        </div>

                                        {isMaintenance ? (
                                            <span className="shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold bg-muted text-muted-foreground border border-border whitespace-nowrap">
                                                <Wrench className="w-3 h-3 shrink-0" />
                                                {t('staffPos.status.maintenance')}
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
                                                <span>{t('staffPos.orderFood')}</span>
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
                            const orderTime = formatOrderTime(activeOrder, language);
                            const customerLabel = getCustomerDisplayName(activeOrder, table, t, translateLocation);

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
                                      label: t('staffPos.status.paymentRequestedShort'),
                                      className:
                                          'bg-rose-600 text-white border-rose-600',
                                  }
                                : readyDishesCount > 0
                                ? {
                                      label: t('staffPos.status.readyDishesPill', { count: readyDishesCount }),
                                      className:
                                          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
                                  }
                                : isWaitingPayment
                                ? {
                                      label: t('staffPos.status.waitingPayment'),
                                      className:
                                          'bg-primary/15 text-primary border-primary/30',
                                  }
                                : {
                                      label: t('staffPos.status.serving'),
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
                                                    isCustomerRequestedPayment
                                                        ? 'bg-rose-600 text-white shadow-xs'
                                                        : readyDishesCount > 0
                                                        ? 'bg-emerald-600 text-white shadow-xs'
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
                                                        {t('staffPos.itemsCount', { count: itemsCount })}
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
                                        <div className="mt-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                                            <span className="flex items-center gap-1.5 min-w-0">
                                                <BellRing className="w-3.5 h-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                                                <span className="truncate">
                                                    {t('staffPos.paymentRequestStrip')}
                                                    {activeOrder.paymentRequest?.preference === 'cash'
                                                        ? t('staffPos.paymentPrefCash')
                                                        : activeOrder.paymentRequest?.preference ===
                                                          'qr'
                                                        ? t('staffPos.paymentPrefQr')
                                                        : ''}
                                                </span>
                                            </span>
                                            <span className="shrink-0 whitespace-nowrap font-bold">{t('staffPos.bringBillShort')}</span>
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
                                                                {getDishName(item)}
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
                                                                ? t('staffPos.dishStatus.doneShort')
                                                                : itemStatus === 'cooking'
                                                                ? t('staffPos.dishStatus.cookingShort')
                                                                : t('staffPos.dishStatus.pendingShort')}
                                                        </span>
                                                    </span>
                                                );
                                            })}
                                            {extraPreviewCount > 0 && (
                                                <span className="block pt-0.5 text-[11px] font-medium text-primary">
                                                    {t('staffPos.moreDishesTap', { count: extraPreviewCount })}
                                                </span>
                                            )}
                                        </button>
                                    )}

                                    {/* Expanded Full Dish List & Waiter Controls */}
                                    {isExpanded && (
                                        <div className="mt-2.5 bg-primary/5 rounded-xl p-3 space-y-2.5">
                                            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/60">
                                                <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                                                    {t('staffPos.dishDetailsCount', { count: itemsCount })}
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
                                                        {isMaintenance ? t('staffPos.status.maintenance') : t('staffPos.addDish')}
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
                                                                        {getDishName(item)}
                                                                    </span>
                                                                    {item.notes && (
                                                                        <p className="text-[11px] text-amber-700 dark:text-amber-400 italic mt-0.5">
                                                                            {t('staffPos.notePrefix', { note: item.notes })}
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
                                                                        ? t('staffPos.dishStatus.doneShort')
                                                                        : itemStatus === 'cooking'
                                                                        ? t('staffPos.dishStatus.cookingShort')
                                                                        : itemStatus === 'pending'
                                                                        ? t('staffPos.dishStatus.pendingShort')
                                                                        : t('staffPos.dishStatus.servedShort')}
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
                                                                        {t('staffPos.serveDish')}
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
                                                            <span>{t('staffPos.voucherDiscount')}</span>
                                                            <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                                                                -{voucherDisc.toLocaleString('vi-VN')}đ
                                                            </span>
                                                        </div>
                                                    )}
                                                    {depositDisc > 0 && (
                                                        <div className="flex items-center justify-between">
                                                            <span>{t('staffPos.depositDeduction')}</span>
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
                                                {t('staffPos.provisionalTotal')}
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
                                                <span>{t('staffPos.printBill')}</span>
                                            </Button>

                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={isEndingBusy}
                                                onClick={() => handlePrintBill(activeOrder)}
                                                className={`h-9 px-3.5 has-[>svg]:px-3.5 rounded-xl text-xs font-bold gap-1.5 shadow-xs cursor-pointer ${
                                                    isCustomerRequestedPayment
                                                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                                        : 'bg-primary hover:bg-primary/90 text-primary-foreground'
                                                }`}
                                            >
                                                <QrCode className="w-3.5 h-3.5 shrink-0" />
                                                <span>
                                                    {isEndingBusy ? t('staffPos.openingBill') : t('staffPos.collectPayment')}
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
                        <span>{t('staffPos.filters.allCount', { count: totalTablesCount })}</span>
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
                        <span>{t('staffPos.filters.inUseCount', { count: occupiedTablesCount })}</span>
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
                        <span>{t('staffPos.filters.availableCount', { count: availableTablesCount })}</span>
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
                            <span>{t('staffPos.filters.maintenanceCount', { count: maintenanceTablesCount })}</span>
                        </button>
                    )}
                </div>

                <div className="text-xs sm:text-sm text-muted-foreground flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    {t('staffPos.realtimeSync')}
                </div>
            </div>

            {/* Grid hiển thị danh sách bàn theo Tab đang chọn (Desktop >= md) */}
            <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
                {filteredTables.length === 0 ? (
                    <div className="col-span-full text-center py-12 px-4 bg-card border border-border/80 rounded-xl">
                        <Utensils className="mx-auto h-10 w-10 text-muted-foreground/30 mb-2" />
                        <p className="text-sm font-bold text-foreground">
                            {filterTab === 'IN_USE'
                                ? t('staffPos.empty.noInUseDesktop')
                                : filterTab === 'AVAILABLE'
                                ? t('staffPos.empty.allOccupiedDesktop')
                                : t('staffPos.empty.noTables')}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                            {filterTab === 'IN_USE'
                                ? t('staffPos.empty.allAvailableHint')
                                : filterTab === 'AVAILABLE'
                                ? t('staffPos.empty.fullHouseHint')
                                : t('staffPos.empty.checkConfigHint')}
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
                            {t('staffPos.viewAllTables')}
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
                        const desktopLocationDisplay = translateLocation(
                            table.location || (isVip ? 'Phòng VIP' : 'Tầng 1')
                        );
                        const desktopBadgeCode = getMobileBadgeCode(table.tableNumber);
                        const desktopBadgeSizeClass =
                            desktopBadgeCode.length <= 3
                                ? 'text-xs'
                                : desktopBadgeCode.length <= 5
                                ? 'text-[11px]'
                                : 'text-[10px]';
                        const desktopOrderTime = hasOrder ? formatOrderTime(activeOrder, language) : '';

                        return (
                            <div
                                key={table._id || table.tableNumber}
                                id={`table-card-${table.tableNumber?.toUpperCase().trim()}`}
                                data-table-card={table.tableNumber?.toUpperCase().trim()}
                                className={`bg-card rounded-2xl overflow-hidden border transition-all flex flex-col justify-between ${
                                    isTarget
                                        ? 'border-primary ring-2 ring-primary/35 shadow-md'
                                        : isMaintenance && !hasOrder
                                        ? 'border-border/70 opacity-80 shadow-xs'
                                        : isCustomerRequestedPayment
                                        ? 'border-rose-500/70 dark:border-rose-500/60 ring-1 ring-rose-500/20 shadow-sm'
                                        : readyDishesCount > 0
                                        ? 'border-emerald-500/60 dark:border-emerald-500/50 shadow-xs'
                                        : hasOrder && isVip
                                        ? 'border-purple-500/40 hover:border-purple-500/70 shadow-xs hover:shadow-sm'
                                        : hasOrder
                                        ? 'border-primary/30 hover:border-primary/55 shadow-xs hover:shadow-sm'
                                        : 'border-border/80 hover:border-border shadow-xs'
                                }`}
                            >
                                <div>
                                    {/* Card Header: Đồng bộ giao diện RestoHub (sạch, phân tầng trạng thái rõ ràng) */}
                                    <div className="px-4 py-3 bg-card border-b border-border/70 flex items-center justify-between gap-2.5">
                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                            <span
                                                className={`w-9 h-9 rounded-xl flex items-center justify-center font-extrabold tracking-tight shrink-0 ${desktopBadgeSizeClass} ${
                                                    isCustomerRequestedPayment
                                                        ? 'bg-rose-600 text-white shadow-xs'
                                                        : readyDishesCount > 0
                                                        ? 'bg-emerald-600 text-white shadow-xs'
                                                        : isMaintenance && !hasOrder
                                                        ? 'bg-muted text-muted-foreground'
                                                        : hasOrder && isVip
                                                        ? 'bg-purple-600 text-white shadow-xs'
                                                        : hasOrder
                                                        ? 'bg-primary text-primary-foreground shadow-xs'
                                                        : isVip
                                                        ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300'
                                                        : 'bg-muted text-muted-foreground'
                                                }`}
                                            >
                                                {desktopBadgeCode}
                                            </span>

                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    {isVip && (
                                                        <Crown className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                                                    )}
                                                    <h3 className="font-bold text-[15px] text-foreground tracking-tight truncate leading-tight">
                                                        {t('staffPos.tableLabel', { number: table.tableNumber })}
                                                    </h3>
                                                </div>
                                                <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5 tabular-nums truncate leading-tight">
                                                    {hasOrder ? (
                                                        <>
                                                            <span>
                                                                {t('staffPos.itemsCount', {
                                                                    count: activeOrder.items?.length || 0,
                                                                })}
                                                            </span>
                                                            {desktopOrderTime && (
                                                                <>
                                                                    <span aria-hidden="true">·</span>
                                                                    <span>{desktopOrderTime}</span>
                                                                </>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <>
                                                            <span>
                                                                {t('staffPos.seatsCount', {
                                                                    count: table.capacity || 4,
                                                                })}
                                                            </span>
                                                            <span aria-hidden="true">·</span>
                                                            <span className="truncate">{desktopLocationDisplay}</span>
                                                        </>
                                                    )}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="shrink-0 flex items-center">
                                            {isCustomerRequestedPayment ? (
                                                <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide bg-rose-600 text-white shadow-xs whitespace-nowrap leading-none">
                                                    <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                                                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-white" />
                                                    </span>
                                                    <span>{t('staffPos.status.paymentRequestedBadge')}</span>
                                                </span>
                                            ) : isTarget ? (
                                                <span className="inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide bg-primary text-primary-foreground shadow-xs whitespace-nowrap leading-none">
                                                    {t('staffPos.status.needServiceBadge')}
                                                </span>
                                            ) : readyDishesCount > 0 ? (
                                                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 whitespace-nowrap leading-none">
                                                    <Sparkles className="w-3 h-3 shrink-0" />
                                                    <span>
                                                        {t('staffPos.status.readyDishesPill', {
                                                            count: readyDishesCount,
                                                        })}
                                                    </span>
                                                </span>
                                            ) : hasOrder ? (
                                                <span
                                                    className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold border whitespace-nowrap leading-none ${
                                                        isWaitingPayment
                                                            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30'
                                                            : isVip
                                                            ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30'
                                                            : 'bg-primary/10 text-primary border-primary/25'
                                                    }`}
                                                >
                                                    {isWaitingPayment
                                                        ? t('staffPos.status.waitingPayment')
                                                        : t('staffPos.status.dining')}
                                                </span>
                                            ) : isMaintenance ? (
                                                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold bg-muted text-muted-foreground border border-border whitespace-nowrap leading-none">
                                                    <Wrench className="w-3 h-3 shrink-0" />
                                                    <span>{t('staffPos.status.underMaintenance')}</span>
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 whitespace-nowrap leading-none">
                                                    <Check className="w-3 h-3 shrink-0" />
                                                    <span>{t('staffPos.status.availableBadge')}</span>
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {/* TH1: BÀN ĐANG CÓ ĐƠN (Đang dùng / Đang nấu) */}
                                    {hasOrder ? (
                                        <>
                                            {/* Banner thông báo nếu khách hàng đã bấm yêu cầu thanh toán */}
                                            {isCustomerRequestedPayment && (
                                                <div className="px-4 py-2.5 bg-rose-500/10 dark:bg-rose-500/15 border-b border-rose-500/20 flex items-center gap-2.5">
                                                    <span className="w-7 h-7 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                                                        <BellRing className="w-3.5 h-3.5" />
                                                    </span>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 leading-snug">
                                                            {t('staffPos.paymentRequestStrip')}
                                                            {activeOrder?.paymentRequest?.preference === 'cash'
                                                                ? t('staffPos.paymentPrefCash')
                                                                : activeOrder?.paymentRequest?.preference === 'qr'
                                                                ? t('staffPos.paymentPrefQrFull')
                                                                : ''}
                                                        </p>
                                                        <p className="text-[11px] text-rose-600/80 dark:text-rose-300/80 leading-tight mt-0.5">
                                                            {t('staffPos.bringBillDesktop')}
                                                        </p>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Banner thông báo nếu có món bếp nấu xong */}
                                            {readyDishesCount > 0 && (
                                                <div className="px-4 py-2 bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2 border-b border-emerald-500/20">
                                                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                                    <span className="leading-snug">
                                                        {t('staffPos.readyDishesBanner', { count: readyDishesCount })}
                                                    </span>
                                                </div>
                                            )}

                                            {/* Danh sách món ăn của bàn */}
                                            <div className="px-4 py-3 max-h-72 overflow-y-auto">
                                                <ul className="divide-y divide-border/60">
                                                    {activeOrder.items?.map((item, index) => {
                                                        const itemStatus = item.status || 'pending';
                                                        return (
                                                            <li
                                                                key={item._id || index}
                                                                className="py-2.5 first:pt-0 last:pb-0 space-y-1.5"
                                                            >
                                                                <div className="flex items-start justify-between gap-3">
                                                                    <div className="min-w-0 flex-1">
                                                                        <div className="flex items-baseline gap-1.5 min-w-0">
                                                                            <span className="font-semibold text-[13px] text-foreground leading-snug break-words">
                                                                                {getDishName(item)}
                                                                            </span>
                                                                            <span
                                                                                className={`inline-flex items-center font-bold text-[11px] px-1.5 py-0.5 rounded-md tabular-nums shrink-0 leading-none ${
                                                                                    isVip
                                                                                        ? 'text-purple-700 bg-purple-500/10 dark:text-purple-300'
                                                                                        : 'text-primary bg-primary/10'
                                                                                }`}
                                                                            >
                                                                                ×{item.quantity}
                                                                            </span>
                                                                        </div>

                                                                        {item.notes && (
                                                                            <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-1 px-2 py-0.5 rounded-md bg-amber-500/10 inline-block max-w-full leading-snug">
                                                                                {t('staffPos.notePrefix', { note: item.notes })}
                                                                            </p>
                                                                        )}
                                                                    </div>

                                                                    <span className="text-right text-[13px] font-semibold text-foreground whitespace-nowrap tabular-nums shrink-0 leading-snug">
                                                                        {(
                                                                            item.price * item.quantity
                                                                        ).toLocaleString('vi-VN')}{' '}
                                                                        đ
                                                                    </span>
                                                                </div>

                                                                <div className="flex items-center justify-between gap-2">
                                                                    <span
                                                                        className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-medium leading-tight border ${
                                                                            itemStatus === 'pending'
                                                                                ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/20'
                                                                                : itemStatus === 'cooking'
                                                                                ? 'bg-orange-500/10 text-orange-800 dark:text-orange-300 border-orange-500/20'
                                                                                : itemStatus === 'done'
                                                                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold border-emerald-500/30'
                                                                                : 'bg-muted text-muted-foreground border-border/60'
                                                                        }`}
                                                                    >
                                                                        {itemStatus === 'pending' && (
                                                                            <>
                                                                                <Clock className="w-3 h-3 shrink-0" />
                                                                                <span>{t('staffPos.dishStatus.pendingFull')}</span>
                                                                            </>
                                                                        )}
                                                                        {itemStatus === 'cooking' && (
                                                                            <>
                                                                                <Flame className="w-3 h-3 shrink-0" />
                                                                                <span>{t('staffPos.dishStatus.cookingFull')}</span>
                                                                            </>
                                                                        )}
                                                                        {itemStatus === 'done' && (
                                                                            <>
                                                                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                                                                <span>{t('staffPos.dishStatus.doneFull')}</span>
                                                                            </>
                                                                        )}
                                                                        {itemStatus === 'served' && (
                                                                            <>
                                                                                <Utensils className="w-3 h-3 shrink-0" />
                                                                                <span>{t('staffPos.dishStatus.servedFull')}</span>
                                                                            </>
                                                                        )}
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
                                                                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                                                                            title={t('staffPos.serveDishTitle')}
                                                                        >
                                                                            <Check className="w-3 h-3 shrink-0" />
                                                                            <span>{t('staffPos.serveDish')}</span>
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            </div>
                                        </>
                                    ) : (
                                        /* TH2: BÀN TRỐNG HOẶC BẢO TRÌ (Chưa có đơn) */
                                        <div className="p-6 text-center flex flex-col items-center justify-center min-h-[160px] text-muted-foreground">
                                            <div
                                                className={`p-3 rounded-2xl mb-2.5 ${
                                                    isMaintenance
                                                        ? 'bg-muted text-muted-foreground'
                                                        : isVip
                                                        ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                                                        : 'bg-primary/10 text-primary'
                                                }`}
                                            >
                                                {isMaintenance ? (
                                                    <Wrench className="w-6 h-6" />
                                                ) : (
                                                    <Utensils className="w-6 h-6" />
                                                )}
                                            </div>
                                            <p className="text-xs font-semibold text-foreground">
                                                {isMaintenance
                                                    ? t('staffPos.maintenanceBodyText')
                                                    : t('staffPos.availableReadyText')}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                                                {t('staffPos.seatsFull', { count: table.capacity || 4 })} ·{' '}
                                                {desktopLocationDisplay}
                                            </p>
                                        </div>
                                    )}
                                </div>

                                {/* Card Footer */}
                                <div>
                                    {hasOrder ? (
                                        <>
                                            <div className="bg-muted/30 px-4 py-2.5 border-t border-border/70 flex justify-between items-center gap-2">
                                                <span className="font-medium text-xs text-muted-foreground">
                                                    {t('staffPos.tableTotal')}
                                                </span>
                                                <span
                                                    className={`font-bold text-base sm:text-lg tabular-nums tracking-tight whitespace-nowrap ${
                                                        isCustomerRequestedPayment
                                                            ? 'text-rose-600 dark:text-rose-400'
                                                            : isVip
                                                            ? 'text-purple-600 dark:text-purple-400'
                                                            : 'text-primary'
                                                    }`}
                                                >
                                                    {(activeOrder.total || 0).toLocaleString('vi-VN')} đ
                                                </span>
                                            </div>

                                            <div className="p-3 bg-card border-t border-border/70 flex items-center gap-2">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={isMaintenance}
                                                    onClick={() =>
                                                        handleOpenAddFood(table)
                                                    }
                                                    className={`shrink-0 rounded-xl text-xs h-9 px-3 has-[>svg]:px-3 font-semibold whitespace-nowrap gap-1.5 cursor-pointer ${
                                                        isMaintenance
                                                            ? 'opacity-50 cursor-not-allowed'
                                                            : isVip
                                                            ? 'hover:border-purple-500/60 hover:text-purple-600 hover:bg-purple-500/5'
                                                            : 'hover:border-primary/60 hover:text-primary hover:bg-primary/5'
                                                    }`}
                                                >
                                                    <Plus
                                                        className={`w-3.5 h-3.5 shrink-0 ${
                                                            isVip
                                                                ? 'text-purple-600 dark:text-purple-400'
                                                                : 'text-primary'
                                                        }`}
                                                    />
                                                    <span>
                                                        {isMaintenance ? t('staffPos.status.underMaintenance') : t('staffPos.addDish')}
                                                    </span>
                                                </Button>

                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    onClick={() => handlePrintBill(activeOrder)}
                                                    disabled={isEndingBusy}
                                                    className={`flex-1 min-w-0 rounded-xl text-xs h-9 px-3 has-[>svg]:px-3 font-semibold shadow-xs flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                                                        isCustomerRequestedPayment
                                                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                                            : isVip
                                                            ? 'bg-purple-600 hover:bg-purple-700 text-white'
                                                            : 'bg-primary hover:bg-primary/90 text-primary-foreground'
                                                    }`}
                                                >
                                                    <Printer className="w-3.5 h-3.5 shrink-0" />
                                                    <span className="truncate">
                                                        {isEndingBusy
                                                            ? t('staffPos.loadingBill')
                                                            : isCustomerRequestedPayment
                                                            ? t('staffPos.printAndCollect')
                                                            : t('staffPos.printBillTitle')}
                                                    </span>
                                                </Button>
                                            </div>
                                        </>
                                    ) : isMaintenance ? (
                                        /* Bàn bảo trì: Khóa thao tác đặt món */
                                        <div className="p-3 bg-muted/30 border-t border-border/70">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                disabled
                                                className="w-full rounded-xl text-xs h-9 font-medium flex items-center justify-center gap-1.5 text-muted-foreground border-dashed cursor-not-allowed"
                                            >
                                                <Wrench className="w-3.5 h-3.5 shrink-0" />
                                                <span className="truncate">{t('staffPos.maintenanceLockedBtn')}</span>
                                            </Button>
                                        </div>
                                    ) : (
                                        /* Bàn trống: Nút Đặt món ngay cho bàn */
                                        <div className="p-3 bg-card border-t border-border/70">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                    handleOpenAddFood(table)
                                                }
                                                className={`w-full rounded-xl text-xs h-9 font-semibold flex items-center justify-center gap-1.5 border-dashed transition-colors cursor-pointer ${
                                                    isVip
                                                        ? 'border-purple-500/45 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10'
                                                        : 'border-primary/40 text-primary hover:bg-primary/10'
                                                }`}
                                            >
                                                <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                                                <span>{t('staffPos.orderForTableBtn').replace(/^\+\s*/, '')}</span>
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
                cashierName={user?.name || t('staffPos.posStaff')}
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
