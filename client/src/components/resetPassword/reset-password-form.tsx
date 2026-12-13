import type React from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useEffect, useState } from 'react';
import GlareHover from '../GlareHover';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';
import toast from 'react-hot-toast';
import AxiosToastError from '@/utils/AxiosToastError';
import Loading from '../Loading';
import { Eye, EyeOff } from 'lucide-react';
import { IoIosArrowRoundBack } from 'react-icons/io';
import { useLanguage } from '@/context/LanguageContext';
import { destroySocket } from '@/utils/socket';

export function ResetPasswordForm({
    className,
    ...props
}: React.ComponentPropsWithoutRef<'form'>) {
    const { t } = useLanguage();
    const [data, setData] = useState({
        email: '',
        newPassword: '',
        confirmNewPassword: '',
    });

    const location = useLocation();
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!location?.state?.fromProfile && !location?.state?.email) {
            navigate('/forgot-password', { replace: true });
            return;
        }

        if (location?.state?.email) {
            setData((prev) => ({
                ...prev,
                email: location.state.email,
            }));
        }
    }, [location, navigate]);

    const handleChange = (e) => {
        const { name, value } = e.target;

        setData((prev) => {
            return {
                ...prev,
                [name]: value,
            };
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!data.newPassword || !data.confirmNewPassword) {
            toast.error(t('auth.validation.fillAll'));
            return;
        }

        if (data.newPassword !== data.confirmNewPassword) {
            toast.error(t('auth.resetPassword.mismatch'));
            return;
        }

        if (data.newPassword.length < 6) {
            toast.error(t('auth.validation.passwordMinLength'));
            return;
        }

        if (
            location?.state?.fromProfile &&
            data.newPassword === location.state.currentPassword
        ) {
            toast.error(t('auth.resetPassword.sameAsCurrent'));
            return;
        }

        try {
            setLoading(true);

            const isChangePasswordFlow = location?.state?.fromProfile;
            const resetToken =
                location?.state?.data?.data?.resetToken ||
                location?.state?.resetToken ||
                '';
            const requestData = isChangePasswordFlow
                ? {
                      userId: location.state.userId,
                      newPassword: data.newPassword,
                      confirmNewPassword: data.confirmNewPassword,
                  }
                : {
                      email: data.email || '',
                      newPassword: data.newPassword,
                      confirmNewPassword: data.confirmNewPassword,
                      resetToken,
                  };

            const response = await Axios({
                ...(isChangePasswordFlow
                    ? SummaryApi.change_password
                    : SummaryApi.reset_password),
                data: requestData,
            });

            if (response.data.error) {
                toast.error(response.data.message);
                return;
            }

            if (response.data.success) {
                toast.success(response.data.message);

                if (location?.state?.fromProfile) {
                    // Persist newly rotated tokens after tokenVersion bump so profile stays signed in (FUNC-MK04/MK05)
                    const nextAccessToken = response.data?.data?.accessToken;
                    const nextRefreshToken = response.data?.data?.refreshToken;
                    if (nextAccessToken) {
                        localStorage.setItem('accesstoken', nextAccessToken);
                    }
                    if (nextRefreshToken) {
                        localStorage.setItem('refreshToken', nextRefreshToken);
                    }
                    destroySocket();
                    navigate('/dashboard/profile');
                } else {
                    navigate('/login');
                }

                setData({
                    email: '',
                    newPassword: '',
                    confirmNewPassword: '',
                });
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <form
            className={cn(
                'flex flex-col gap-6 text-foreground',
                className
            )}
            {...props}
            onSubmit={handleSubmit}
        >
            <div className="flex flex-col items-center gap-1.5 text-center">
                <h1 className="text-2xl font-bold">
                    {t('auth.resetPassword.title')}
                </h1>
                <p className="text-balance text-sm text-muted-foreground">
                    {t('auth.resetPassword.subtitle')}
                </p>
            </div>
            <div className="grid gap-5">
                <div className="grid gap-2">
                    <Label htmlFor="newPassword">
                        {t('auth.resetPassword.newPassword')}
                    </Label>
                    <div className="relative">
                        <Input
                            id="newPassword"
                            type={showNewPassword ? 'text' : 'password'}
                            name="newPassword"
                            autoFocus
                            placeholder={t(
                                'auth.resetPassword.newPasswordPlaceholder'
                            )}
                            onChange={handleChange}
                            value={data.newPassword}
                            className="h-11 pr-10 border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background/80 shadow-2xs"
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={
                                showNewPassword
                                    ? t('auth.fields.hidePassword')
                                    : t('auth.fields.showPassword')
                            }
                            className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent cursor-pointer"
                            onClick={() => setShowNewPassword(!showNewPassword)}
                        >
                            {showNewPassword ? (
                                <EyeOff className="h-4 w-4" />
                            ) : (
                                <Eye className="h-4 w-4" />
                            )}
                        </Button>
                    </div>
                </div>
                <div className="grid gap-2">
                    <Label htmlFor="confirmNewPassword">
                        {t('auth.resetPassword.confirmNewPassword')}
                    </Label>
                    <div className="relative">
                        <Input
                            id="confirmNewPassword"
                            type={showConfirmNewPassword ? 'text' : 'password'}
                            name="confirmNewPassword"
                            placeholder={t(
                                'auth.fields.confirmPasswordPlaceholder'
                            )}
                            onChange={handleChange}
                            value={data.confirmNewPassword}
                            className="h-11 pr-10 border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background/80 shadow-2xs"
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={
                                showConfirmNewPassword
                                    ? t('auth.fields.hidePassword')
                                    : t('auth.fields.showPassword')
                            }
                            className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent cursor-pointer"
                            onClick={() =>
                                setShowConfirmNewPassword(
                                    !showConfirmNewPassword
                                )
                            }
                        >
                            {showConfirmNewPassword ? (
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
                    {loading ? <Loading /> : t('auth.resetPassword.submit')}
                </Button>
            </div>
            <Link
                to={location?.state?.fromProfile ? '/dashboard/profile' : '/login'}
                className="text-center text-sm flex justify-center items-center gap-2
                hover:opacity-80 cursor-pointer text-highlight"
            >
                <IoIosArrowRoundBack size={28} className="mb-0.5" />
                {t('auth.resetPassword.back')}
            </Link>
        </form>
    );
}
