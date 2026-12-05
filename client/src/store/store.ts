import { Action, ThunkAction } from '@reduxjs/toolkit';
import { TypedUseSelectorHook, useDispatch, useSelector } from 'react-redux';
import { store as jsStore } from './store.js';

export interface UserState {
    _id: string;
    name: string;
    email: string;
    avatar: string;
    mobile: string;
    verify_email: boolean;
    verity_email: boolean;
    last_login_date: string;
    status: string;
    address_details?: any[];
    shopping_cart: any[];
    orderHistory: any[];
    role: string;
    rewardsPoint: number;
    isHydrated?: boolean;
}

interface ProductState {
    allCategory: Array<{
        _id: string;
        name: string;
    }>;
    allSubCategory?: any[];
    loadingCategory?: boolean;
    product?: any[];
}

interface CartState {
    cart: Array<any>;
}

interface AddressState {
    addressList?: any[];
}

interface OrderState {
    order?: any[];
    allOrders?: any[];
    loading?: boolean;
    error?: any;
}

export interface RootState {
    user: UserState;
    product: ProductState;
    cartItem: CartState;
    addresses: AddressState;
    orders: OrderState;
    table: any;
    booking: any;
}

// Re-export the single shared Redux store instance from store.js
export const store = jsStore;

export type AppDispatch = typeof store.dispatch;
export type AppThunk<ReturnType = void> = ThunkAction<
    ReturnType,
    RootState,
    unknown,
    Action<string>
>;

export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;

export default store;
