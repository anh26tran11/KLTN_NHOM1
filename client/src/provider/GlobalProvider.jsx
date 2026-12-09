import React, { createContext, useContext, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import Axios, { setIsLoggingOut } from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import AxiosToastError from '../utils/AxiosToastError';
import toast from 'react-hot-toast';
import { pricewithDiscount } from '../utils/PriceWithDiscount';
import { handleAddItemCart, clearCart } from '../store/cartProduct';
import { setOrder } from '../store/orderSlice';
import { logout } from '../store/userSlice';
import ConfirmBox from '../components/ConfirmBox';
import { getSocket, destroySocket } from '../utils/socket';
import { useLanguage } from '../context/LanguageContext';

export const GlobalContext = createContext(null);

export const useGlobalContext = () => useContext(GlobalContext);

const GlobalProvider = ({ children }) => {
    const { t } = useLanguage();
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const [totalPrice, setTotalPrice] = useState(0);
    const [notDiscountTotalPrice, setNotDiscountTotalPrice] = useState(0);
    const [totalQty, setTotalQty] = useState(0);
    const [openLogoutConfirm, setOpenLogoutConfirm] = useState(false);
    const cartItem = useSelector((state) => state.cartItem.cart);
    const user = useSelector((state) => state?.user);

    const openLogoutModal = () => setOpenLogoutConfirm(true);
    const closeLogoutModal = () => setOpenLogoutConfirm(false);

    const handleLogout = async () => {
        try {
            setIsLoggingOut(true);
            // 3. Khi xác nhận, hệ thống gửi yêu cầu API Logout tới máy chủ Backend để vô hiệu hóa phiên làm việc và Refresh Token
            await Axios({
                ...SummaryApi.logout,
            });
        } catch (error) {
            console.warn('Backend logout response or error:', error);
        } finally {
            // 4. Client xóa bỏ hoàn toàn JWT Access Token, Refresh Token và thông tin người dùng khỏi bộ nhớ lưu trữ trình duyệt (LocalStorage/SessionStorage/Cookies)
            localStorage.removeItem('accesstoken');
            localStorage.removeItem('refreshToken');
            localStorage.removeItem('checkoutSelectedItems');
            sessionStorage.clear();

            // Xóa cookies client nếu có
            document.cookie.split(';').forEach((c) => {
                document.cookie = c
                    .replace(/^ +/, '')
                    .replace(/=.*/, '=;expires=' + new Date().toUTCString() + ';path=/');
            });

            // Xóa Redux state
            dispatch(logout());
            dispatch(clearCart());
            destroySocket();

            setOpenLogoutConfirm(false);

            // 5. Hệ thống chuyển hướng người dùng an toàn về màn hình Đăng nhập (hoặc Trang chủ công khai) và hiển thị thông báo "Đăng xuất thành công"
            toast.success(t('userMenu.logoutSuccess'));
            navigate('/login', { replace: true });
            setTimeout(() => setIsLoggingOut(false), 300);
        }
    };

    const fetchCartItem = async () => {
        // Kiểm tra token và user._id
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken || !user?._id) {
            return;
        }

        try {
            const response = await Axios({
                ...SummaryApi.get_cart_item,
            });
            const { data: responseData } = response;

            if (responseData.success) {
                dispatch(handleAddItemCart(responseData.data));
            } else {
                toast.error(t('global.cartLoadError'));
            }
        } catch (error) {
            if (error?.response?.status !== 401) {
                toast.error(t('global.cartLoadErrorDetail', { message: error.message }));
            }
        }
    };

    const updateCartItem = async (id, qty) => {
        try {
            const response = await Axios({
                ...SummaryApi.update_cart_item_qty,
                data: {
                    _id: id,
                    qty: qty,
                },
            });
            const { data: responseData } = response;

            if (responseData.success) {
                return responseData;
            }
        } catch (error) {
            AxiosToastError(error);
            return error;
        }
    };

    const deleteCartItem = async (cartId) => {
        try {
            const response = await Axios({
                ...SummaryApi.delete_cart_item,
                data: {
                    _id: cartId,
                },
            });
            const { data: responseData } = response;

            if (responseData.success) {
                toast.success(responseData.message);
                return responseData;
            }
        } catch (error) {
            AxiosToastError(error);
            return error;
        }
    };

    useEffect(() => {
        const qty = cartItem.reduce(
            (prev, curr) => prev + (curr.quantity || 0),
            0
        );
        setTotalQty(qty);

        const tPrice = cartItem.reduce((prev, curr) => {
            const priceAfterDiscount = pricewithDiscount(
                curr?.productId?.price || 0,
                curr?.productId?.discount || 0
            );
            const optionsPrice =
                curr?.selectedOptions?.reduce(
                    (sum, opt) => sum + (opt?.priceModifier || 0),
                    0
                ) || 0;
            return prev + (priceAfterDiscount + optionsPrice) * (curr.quantity || 0);
        }, 0);
        setTotalPrice(tPrice);

        const notDiscountPrice = cartItem.reduce((prev, curr) => {
            const optionsPrice =
                curr?.selectedOptions?.reduce(
                    (sum, opt) => sum + (opt?.priceModifier || 0),
                    0
                ) || 0;
            return prev + ((curr?.productId?.price || 0) + optionsPrice) * (curr.quantity || 0);
        }, 0);
        setNotDiscountTotalPrice(notDiscountPrice);
    }, [cartItem]);

    const fetchOrder = () => async (dispatch, getState) => {
        // Chuyển thành thunk action
        const { user } = getState();

        // Kiểm tra token và user._id (sửa lại structure)
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken || !user?._id) {
            return;
        }

        try {
            const response = await Axios({
                ...SummaryApi.get_order_items,
            });
            const { data: responseData } = response;

            if (responseData.success) {
                dispatch(setOrder(responseData.data)); // Dispatch action
            } else {
                toast.error(t('global.orderLoadError'));
            }
        } catch (error) {
            if (error?.response?.status !== 401) {
                AxiosToastError(error);
            }
            throw error;
        }
    };

    // Chỉ fetch dữ liệu khi user thay đổi, không logout ngay
    useEffect(() => {
        const accessToken = localStorage.getItem('accesstoken');
        // Fetch khi có user._id và accessToken
        if (user?._id && accessToken) {
            fetchCartItem();
            dispatch(fetchOrder());
        } else if (user === null || !accessToken) {
            dispatch(handleAddItemCart([])); // Clear cart items
        }
    }, [user, dispatch]);

    // Lắng nghe sự kiện thu hồi phiên đăng nhập (Token revoked) theo thời gian thực khi tài khoản bị khóa / tạm ngưng
    useEffect(() => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!user?._id || !accessToken) return;

        const socket = getSocket();
        if (!socket.connected) {
            socket.connect();
        }
        socket.emit('user:register', { token: accessToken });

        const handleAccountRevoked = (payload) => {
            setIsLoggingOut(true);
            localStorage.removeItem('accesstoken');
            localStorage.removeItem('refreshToken');
            localStorage.removeItem('checkoutSelectedItems');
            sessionStorage.clear();

            dispatch(logout());
            dispatch(clearCart());
            destroySocket();

            toast.error(
                payload?.message || t('global.accountRevoked')
            );
            navigate('/login', { replace: true });
            setTimeout(() => setIsLoggingOut(false), 400);
        };

        socket.on('account:revoked', handleAccountRevoked);
        return () => {
            socket.off('account:revoked', handleAccountRevoked);
        };
    }, [user?._id, dispatch, navigate]);

    // Hàm reload thủ công sau thanh toán (gọi từ CheckoutPage.jsx)
    const reloadAfterPayment = async (selectedProductIds = null, selectedCartItemIds = null) => {
        try {
            let finalSelectedProductIds = selectedProductIds;

            if (
                (!selectedCartItemIds || selectedCartItemIds.length === 0) &&
                (!finalSelectedProductIds || finalSelectedProductIds.length === 0)
            ) {
                const storedSelectedItems = localStorage.getItem(
                    'checkoutSelectedItems'
                );
                if (storedSelectedItems) {
                    try {
                        const parsedItems = JSON.parse(storedSelectedItems);
                        if (
                            Array.isArray(parsedItems) &&
                            parsedItems.length > 0
                        ) {
                            finalSelectedProductIds = parsedItems;
                        }
                    } catch (e) {
                        AxiosToastError(e);
                    }
                }
            }

            const requestData =
                Array.isArray(selectedCartItemIds) && selectedCartItemIds.length > 0
                    ? { selectedCartItemIds }
                    : finalSelectedProductIds && finalSelectedProductIds.length > 0
                    ? { selectedProductIds: finalSelectedProductIds }
                    : { clearAll: true };

            const response = await Axios({
                ...SummaryApi.clear_cart,
                data: requestData,
            });

            if (response.data.success) {
                localStorage.removeItem('checkoutSelectedItems');
            }
        } catch (error) {
            AxiosToastError(error);
        }

        fetchCartItem();
        dispatch(fetchOrder());
    };

    return (
        <GlobalContext.Provider
            value={{
                fetchCartItem,
                updateCartItem,
                deleteCartItem,
                totalPrice,
                totalQty,
                notDiscountTotalPrice,
                fetchOrder,
                reloadAfterPayment,
                openLogoutModal,
                closeLogoutModal,
                handleLogout,
            }}
        >
            {children}
            {openLogoutConfirm && (
                <ConfirmBox
                    close={closeLogoutModal}
                    cancel={closeLogoutModal}
                    confirm={handleLogout}
                    title={t('userMenu.logoutConfirmTitle')}
                    message={t('userMenu.logoutConfirmMessage')}
                    confirmText={t('userMenu.logout')}
                    cancelText={t('common.cancel')}
                    confirmVariant="destructive"
                />
            )}
        </GlobalContext.Provider>
    );
};

export default GlobalProvider;
