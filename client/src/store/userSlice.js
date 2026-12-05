import { createSlice } from '@reduxjs/toolkit'

const initialValue = {
    _id: '',
    name: '',
    email: '',
    avatar: '',
    mobile: '',
    verify_email: false,
    verity_email: false,
    last_login_date: '',
    status: '',
    shopping_cart: [],
    orderHistory: [],
    role: '',
    rewardsPoint: 0,
    isHydrated: false
}

const userSlice = createSlice({
    name: 'user',
    initialState: initialValue,
    reducers: {
        setUserDetails: (state, action) => {
            const payload = action.payload;
            state._id = payload?._id || ''
            state.name = payload?.name || ''
            state.email = payload?.email || ''
            state.avatar = payload?.avatar || ''
            state.mobile = payload?.mobile || ''
            state.verify_email = Boolean(payload?.verify_email ?? payload?.verity_email ?? false)
            state.verity_email = state.verify_email
            state.last_login_date = payload?.last_login_date || ''
            state.status = payload?.status || ''
            state.shopping_cart = Array.isArray(payload?.shopping_cart) ? payload.shopping_cart : []
            state.orderHistory = Array.isArray(payload?.orderHistory) ? payload.orderHistory : []
            state.role = payload?.role || ''
            state.rewardsPoint = Number(payload?.rewardsPoint) || 0
            state.isHydrated = true
        },
        updatedAvatar: (state, action) => {
            state.avatar = action.payload || ''
        },
        logout: (state) => {
            state._id = ''
            state.name = ''
            state.email = ''
            state.avatar = ''
            state.mobile = ''
            state.verify_email = false
            state.verity_email = false
            state.last_login_date = ''
            state.status = ''
            state.shopping_cart = []
            state.orderHistory = []
            state.role = ''
            state.rewardsPoint = 0
            state.isHydrated = true
        }
    }
})

export const { setUserDetails, logout, updatedAvatar } = userSlice.actions

export default userSlice.reducer