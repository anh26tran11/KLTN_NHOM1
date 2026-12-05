import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';

export const updateOrderStatus = createAsyncThunk(
    'orders/updateStatus',
    async ({ orderId, status }, { rejectWithValue }) => {
        try {
            const accessToken = localStorage.getItem('accesstoken');
            if (!accessToken) {
                throw new Error('Vui lòng đăng nhập để thực hiện thao tác này');
            }

            console.log('Updating order status:', {
                url: `${SummaryApi.update_order_status.url}/${orderId}`,
                method: 'PUT',
                data: { status },
                baseURL: Axios.defaults.baseURL
            });

            const response = await Axios({
                ...SummaryApi.update_order_status,
                url: `${SummaryApi.update_order_status.url}/${orderId}`,
                method: 'PUT',
                data: { status }
            });

            console.log('Update response:', response.data);

            if (response.data.success) {
                return { orderId, status, updatedOrder: response.data.data };
            }
            throw new Error(response.data.message || 'Cập nhật trạng thái thất bại');
        } catch (error) {
            return rejectWithValue(error.response?.data?.message || error.message);
        }
    }
);

export const fetchAllOrders = createAsyncThunk(
    'orders/fetchAll',
    async (filters = {}, { getState, rejectWithValue }) => {
        try {
            const { user } = getState();
            const accessToken = localStorage.getItem('accesstoken');

            // Allow MANAGER, WAITER, CASHIER to access
            const allowedRoles = ['MANAGER', 'WAITER', 'CASHIER'];
            if (!accessToken || !user?._id || !allowedRoles.includes(user?.role)) {
                throw new Error('Bạn không có quyền truy cập');
            }

            const normalizedEndDate =
                filters.endDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.endDate)
                    ? `${filters.endDate}T23:59:59`
                    : filters.endDate || undefined;

            const response = await Axios({
                ...SummaryApi.all_orders,
                params: {
                    ...filters,
                    search: filters.search?.trim() || undefined,
                    status: filters.status || undefined,
                    startDate: filters.startDate || undefined,
                    endDate: normalizedEndDate,
                },
            });

            if (response.data.success) {
                const orders = response.data.data || [];
                return { orders, filters };
            }
            throw new Error(response.data.message || 'Lỗi khi tải danh sách đơn hàng');
        } catch (error) {
            return rejectWithValue(error.message);
        }
    }
);

const initialState = {
    data: [],
    allOrders: [],
    loading: false,
    error: null,
    filters: {},
};

const orderSlice = createSlice({
    name: 'orders',
    initialState,
    reducers: {
        setOrder: (state, action) => {
            state.data = [...action.payload];
        },
        setAllOrders: (state, action) => {
            state.allOrders = [...action.payload];
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchAllOrders.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchAllOrders.fulfilled, (state, action) => {
                state.loading = false;
                state.allOrders = action.payload.orders;
                state.filters = action.payload.filters;
            })
            .addCase(fetchAllOrders.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload;
            })
            .addCase(updateOrderStatus.fulfilled, (state, action) => {
                const { orderId, status, updatedOrder } = action.payload;
                const targetOrder = state.allOrders.find(order => order._id === orderId);
                const sharedPaymentId = updatedOrder?.paymentId || targetOrder?.paymentId;

                state.allOrders.forEach((order) => {
                    if (
                        order._id === orderId ||
                        (sharedPaymentId && order.paymentId === sharedPaymentId)
                    ) {
                        order.payment_status = status;
                        if (['Đã thanh toán', 'paid', 'PAID'].includes(status)) {
                            order.isPaid = true;
                        }
                    }
                });
            })
            .addCase(updateOrderStatus.rejected, (state, action) => {
                state.error = action.payload;
            });
    },
});

export const { setOrder, setAllOrders } = orderSlice.actions;
export default orderSlice.reducer;
