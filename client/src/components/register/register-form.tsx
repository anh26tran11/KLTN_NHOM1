import type React from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { setUserDetails } from '@/store/userSlice';
import fetchUserDetails from '@/utils/fetchUserDetails';
import { Eye, EyeOff } from 'lucide-react';
import GlareHover from '../GlareHover';
import { FaFacebookSquare } from 'react-icons/fa';
import { Link, useNavigate } from 'react-router-dom';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';
import toast from 'react-hot-toast';
import AxiosToastError from '@/utils/AxiosToastError';
import Loading from '../Loading';
import { useGoogleLogin } from '@react-oauth/google';
import { FaGoogle } from 'react-icons/fa';
import { useLanguage } from '@/context/LanguageContext';

export function RegisterForm({
    className,
    ...props
}: React.ComponentPropsWithoutRef<'form'>) {
    const { t } = useLanguage();
    const [data, setData] = useState({
        name: '',
        email: '',
        mobile: '',
        password: '',
        confirmPassword: '',
    });

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setData((prev) => ({ ...prev, [name]: value }));
    };

    const validateEmail = (rawEmail) => {
        if (!rawEmail) return false;
        const email = String(rawEmail).trim().toLowerCase();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/;
        if (!emailRegex.test(email)) return false;
        if (
            email.includes('..') ||
            email.startsWith('.') ||
            email.endsWith('.') ||
            email.split('@')[0].endsWith('.')
        )
            return false;
        return true;
    };

    const redirectByRole = (role?: string) => {
        switch (role) {
            case 'MANAGER':
                navigate('/dashboard/report');
                break;
            case 'CHEF':
                navigate('/dashboard/kitchen');
                break;
            case 'CASHIER':
                navigate('/dashboard/bill');
                break;
            case 'WAITER':
                navigate('/dashboard/table-orders');
                break;
            case 'USER':
            default:
                navigate('/');
                break;
        }
    };

    const validateMobile = (mobile) => {
        // Vietnamese phone number: 10 digits, starts with 0
        const mobileRegex = /^0[1-9][0-9]{8}$/;
        return mobile && mobileRegex.test(mobile);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!data.name && !data.email && !data.mobile && !data.password) {
            toast.error(t('auth.validation.fillAll'));
            return;
        }
        if (!data.name?.trim()) {
            toast.error(t('auth.validation.nameRequired'));
            return;
        }
        if (!data.email) {
            toast.error(t('auth.validation.fillAll'));
            return;
        } else if (!validateEmail(data.email)) {
            toast.error(t('auth.validation.emailInvalid'));
            return;
        }
        if (!data.mobile) {
            toast.error(t('auth.validation.fillAll'));
            return;
        } else if (!validateMobile(data.mobile)) {
            toast.error(t('auth.validation.phoneInvalid'));
            return;
        }
        if (!data.password) {
            toast.error(t('auth.validation.fillAll'));
            return;
        } else if (data.password.length < 6) {
            toast.error(t('auth.validation.passwordMinLength'));
            return;
        }
        if (!data.confirmPassword) {
            toast.error(t('auth.validation.fillAll'));
            return;
        } else if (data.password !== data.confirmPassword) {
            toast.error(t('auth.validation.passwordMismatch'));
            return;
        }

        try {
            setLoading(true);
            const response = await Axios({ ...SummaryApi.register, data });

            if (response.data.error) {
                toast.error(response.data.message);
            }
            if (response.data.success) {
                toast.success(response.data.message);
                navigate('/registration-success', {
                    state: { email: data.email },
                    replace: true,
                });
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    // Google OAuth — dùng useGoogleLogin (implicit flow) + custom button
    const googleLogin = useGoogleLogin({
        onSuccess: async (tokenResponse) => {
            try {
                setGoogleLoading(true);
                const response = await Axios({
                    ...SummaryApi.google_login,
                    data: { accessToken: tokenResponse.access_token },
                });

                if (response.data.error) {
                    toast.error(response.data.message);
                    return;
                }

                if (response.data.success) {
                    toast.success(t('auth.register.googleSuccess'));
                    localStorage.setItem(
                        'accesstoken',
                        response.data.data.accessToken
                    );
                    localStorage.setItem(
                        'refreshToken',
                        response.data.data.refreshToken
                    );
                    const userDetails = await fetchUserDetails();
                    dispatch(setUserDetails(userDetails.data));
                    const userRole = userDetails?.data?.role || response.data.data?.role;
                    redirectByRole(userRole);
                }
            } catch (error) {
                AxiosToastError(error);
            } finally {
                setGoogleLoading(false);
            }
        },
        onError: () => {
            toast.error(t('auth.register.googleError'));
            setGoogleLoading(false);
        },
        onNonOAuthError: () => {
            setGoogleLoading(false);
        },
        flow: 'implicit',
    });

    return (
        <form
            className={cn(
                'flex flex-col gap-5 text-foreground',
                className
            )}
            {...props}
            onSubmit={handleSubmit}
        >
            <div className="flex flex-col items-center gap-1.5 text-center">
                <h1 className="text-2xl font-bold">{t('auth.register.title')}</h1>
                <p className="text-balance text-sm text-muted-foreground">
                    {t('auth.register.subtitle')}
                </p>
            </div>
            <div className="grid gap-4">
                <div className="grid gap-2">
                    <Label htmlFor="name">{t('auth.fields.fullName')}</Label>
                    <Input
                        id="name"
                        type="text"
                        name="name"
                        autoFocus
                        placeholder={t('auth.fields.fullNamePlaceholder')}
                        onChange={handleChange}
                        value={data.name}
                        className="h-11 border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background/80 shadow-2xs"
                    />
                </div>
                <div className="grid gap-2">
                    <Label htmlFor="email">{t('auth.fields.email')}</Label>
                    <Input
                        id="email"
                        type="email"
                        name="email"
                        placeholder={t('auth.fields.emailPlaceholder')}
                        onChange={handleChange}
                        value={data.email}
                        className="h-11 border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background/80 shadow-2xs"
                    />
                </div>
                <div className="grid gap-2">
                    <Label htmlFor="mobile">{t('auth.fields.phone')}</Label>
                    <Input
                        id="mobile"
                        type="tel"
                        name="mobile"
                        placeholder={t('auth.fields.phonePlaceholder')}
                        onChange={handleChange}
                        value={data.mobile}
                        className="h-11 border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background/80 shadow-2xs"
                    />
                </div>
                <div className="grid gap-2">
                    <Label htmlFor="password">{t('auth.fields.password')}</Label>
                    <div className="relative">
                        <Input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            name="password"
                            placeholder={t('auth.fields.passwordPlaceholder')}
                            onChange={handleChange}
                            value={data.password}
                            className="h-11 pr-10 border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background/80 shadow-2xs"
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={
                                showPassword
                                    ? t('auth.fields.hidePassword')
                                    : t('auth.fields.showPassword')
                            }
                            className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent cursor-pointer"
                            onClick={() => setShowPassword(!showPassword)}
                        >
                            {showPassword ? (
                                <EyeOff className="h-4 w-4" />
                            ) : (
                                <Eye className="h-4 w-4" />
                            )}
                        </Button>
                    </div>
                </div>
                <div className="grid gap-2">
                    <Label htmlFor="confirmPassword">
                        {t('auth.fields.confirmPassword')}
                    </Label>
                    <div className="relative">
                        <Input
                            id="confirmPassword"
                            type={showConfirmPassword ? 'text' : 'password'}
                            name="confirmPassword"
                            placeholder={t(
                                'auth.fields.confirmPasswordPlaceholder'
                            )}
                            onChange={handleChange}
                            value={data.confirmPassword}
                            className="h-11 pr-10 border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background/80 shadow-2xs"
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={
                                showConfirmPassword
                                    ? t('auth.fields.hidePassword')
                                    : t('auth.fields.showPassword')
                            }
                            className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent cursor-pointer"
                            onClick={() =>
                                setShowConfirmPassword(!showConfirmPassword)
                            }
                        >
                            {showConfirmPassword ? (
                                <EyeOff className="h-4 w-4" />
                            ) : (
                                <Eye className="h-4 w-4" />
                            )}
                        </Button>
                    </div>
                </div>

                <Button
                    type="submit"
                    className="bg-primary hover:bg-primary/90 text-primary-foreground w-full h-11 font-semibold rounded-xl shadow-xs transition-all hover:scale-[1.01] active:scale-[0.99]"
                >
                    {loading ? <Loading /> : t('auth.register.submit')}
                </Button>

                <>
                    <div className="relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-border/80">
                        <span className="relative z-10 bg-background px-3 py-0.5 rounded-md text-muted-foreground text-xs uppercase font-medium">
                            {t('auth.register.orContinueWith')}
                        </span>
                    </div>

                    <div className="text-foreground">
                        {/* Google — custom button */}
                        <Button
                            type="button"
                            variant="outline"
                            className="w-full flex items-center justify-center gap-2 h-11 border border-border/80 hover:bg-muted text-foreground rounded-xl shadow-2xs cursor-pointer font-medium"
                            onClick={() => {
                                setGoogleLoading(true);
                                googleLogin();
                            }}
                            disabled={googleLoading}
                        >
                            {googleLoading ? (
                                <Loading />
                            ) : (
                                <>
                                    <FaGoogle className="text-red-500" />
                                    Google
                                </>
                            )}
                        </Button>
                    </div>
                </>
            </div>
            <div className="text-center text-sm">
                {t('auth.register.hasAccount')}{' '}
                <Link
                    to={'/login'}
                    className="p-0 h-auto text-sm hover:text-opacity-80 font-medium cursor-pointer text-highlight"
                >
                    {t('auth.register.loginLink')}
                </Link>
            </div>
        </form>
    );
}
