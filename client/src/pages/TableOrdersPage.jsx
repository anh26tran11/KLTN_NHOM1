import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { RefreshCw, PlusCircle, Utensils } from 'lucide-react';
import ActiveTableOrders from '@/components/ActiveTableOrders';
import StaffAddOrderModal from '@/components/StaffAddOrderModal';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';
import AxiosToastError from '@/utils/AxiosToastError';
import { getSocket } from '@/utils/socket';

const TableOrdersPage = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const targetTable = searchParams.get('table');

    const [orders, setOrders] = useState([]);
    const [tables, setTables] = useState([]);
    const [loading, setLoading] = useState(false);
    const [openAddModal, setOpenAddModal] = useState(false);

    const fetchData = async () => {
        try {
            setLoading(true);
            const [ordersRes, tablesRes] = await Promise.all([
                Axios({ ...SummaryApi.get_all_active_table_orders }),
                Axios({ ...SummaryApi.get_all_tables })
            ]);

            if (ordersRes.data?.success) {
                setOrders(ordersRes.data.data || []);
            }
            if (tablesRes.data?.success) {
                const sorted = (tablesRes.data.data || []).sort((a, b) => {
                    return (a.tableNumber || '').localeCompare(b.tableNumber || '', undefined, {
                        numeric: true,
                        sensitivity: 'base'
                    });
                });
                setTables(sorted);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();

        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const handleUpdate = () => {
            fetchData();
        };

        socket.on('table_order:updated', handleUpdate);
        socket.on('dish:ready', handleUpdate);
        socket.on('kitchen:new_order', handleUpdate);
        socket.on('table:updated', handleUpdate);

        // Poll every 15 seconds
        const interval = setInterval(fetchData, 15000);
        return () => {
            socket.off('table_order:updated', handleUpdate);
            socket.off('dish:ready', handleUpdate);
            socket.off('kitchen:new_order', handleUpdate);
            socket.off('table:updated', handleUpdate);
            clearInterval(interval);
        };
    }, []);

    return (
        <div className="w-full space-y-3.5 sm:space-y-4 pb-4 min-w-0">
            {/* Header Card đồng bộ chuẩn CategoryPage */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between gap-3.5 sm:gap-4 border-border/80 rounded-2xl sm:rounded-xl shadow-xs items-start sm:items-center bg-card w-full min-w-0">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Utensils className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight leading-tight">
                            <span className="sm:hidden">Đơn gọi món (POS)</span>
                            <span className="hidden sm:inline">
                                Quản lý đơn gọi món (POS)
                            </span>
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            <span className="sm:hidden">
                                Theo dõi món đang nấu, bưng món cho khách và thu tiền qua VietQR.
                            </span>
                            <span className="hidden sm:inline">
                                Theo dõi món đang nấu, bưng món cho khách, in bill nhiệt K80 và thu tiền tự động qua VietQR SePay
                            </span>
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 w-full sm:flex sm:items-center sm:w-auto shrink-0">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={fetchData}
                        disabled={loading}
                        className="w-full sm:w-auto h-10 px-3.5 has-[>svg]:px-3.5 text-xs sm:text-sm font-semibold sm:font-medium flex items-center justify-center gap-2 rounded-xl cursor-pointer"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin text-primary' : ''}`}
                        />
                        <span>Làm mới</span>
                    </Button>

                    <Button
                        type="button"
                        onClick={() => setOpenAddModal(true)}
                        className="w-full sm:w-auto h-10 px-3.5 sm:px-4 has-[>svg]:px-3.5 sm:has-[>svg]:px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 rounded-xl cursor-pointer whitespace-nowrap shadow-xs"
                    >
                        <PlusCircle className="w-4 h-4 shrink-0" />
                        <span className="sm:hidden">Đặt món</span>
                        <span className="hidden sm:inline">Đặt món cho khách</span>
                    </Button>
                </div>
            </Card>

            <ActiveTableOrders
                tables={tables}
                orders={orders}
                loading={loading}
                onReload={fetchData}
                targetTable={targetTable}
                onClearTargetTable={() => setSearchParams({})}
            />

            <StaffAddOrderModal
                open={openAddModal}
                onClose={() => setOpenAddModal(false)}
                onOrderAdded={fetchData}
            />
        </div>
    );
};

export default TableOrdersPage;