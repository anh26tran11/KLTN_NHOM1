import type React from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useState } from 'react';
import GlareHover from '../GlareHover';
import { Link, useNavigate } from 'react-router-dom';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';
import toast from 'react-hot-toast';
import AxiosToastError from '@/utils/AxiosToastError';
import Loading from '../Loading';
import { useLanguage } from '@/context/LanguageContext';

export function ForgotPasswordForm({
    className,
    ...props
}: React.ComponentPropsWithoutRef<'form'>) {
    const { t } = useLanguage();
    const [data, setData] = useState({
        email: '',
    });

    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);

    const handleChange = (e) => {
        const { name, value } = e.target;

        setData((prev) => {
            return {
                ...prev,
                [name]: value,
            };
        });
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
        ) {
            return false;
        }
        return true;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!data.email) {
            toast.error(t('auth.validation.emailRequired'));
            return;
        } else if (!validateEmail(data.email)) {
            toast.error(t('auth.validation.emailInvalid'));
            return;
        }

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.forgot_password,
                data: data,
            });

            if (response.data.error) {
                toast.error(response.data.message);
            }

            if (response.data.success) {
                toast.success(response.data.message);
                navigate('/verification-otp', {
                    state: data,
                });

                setData({
                    email: '',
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
                    {t('auth.forgotPassword.title')}
                </h1>
                <p className="text-balance text-sm text-muted-foreground">
                    {t('auth.forgotPassword.subtitle')}
                </p>
            </div>
            <div className="grid gap-5">
                <div className="grid gap-2">
                    <Label htmlFor="email">{t('auth.fields.email')}</Label>
                    <Input
                        id="email"
                        type="email"
                        name="email"
                        autoFocus
                        placeholder={t('auth.forgotPassword.emailPlaceholder')}
                        onChange={handleChange}
                        value={data.email}
                        className="h-11 border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background/80 shadow-2xs"
                    />
                </div>

                <Button
                    type="submit"
                    className="bg-primary hover:bg-primary/90 text-primary-foreground w-full h-11 font-semibold rounded-xl shadow-xs transition-all hover:scale-[1.01] active:scale-[0.99]"
                >
                    {loading ? <Loading /> : t('auth.forgotPassword.submit')}
                </Button>
            </div>
            <div className="text-center text-sm">
                {t('auth.forgotPassword.rememberPassword')}{' '}
                <Link
                    to={'/login'}
                    className="p-0 h-auto text-sm hover:text-opacity-80 font-medium cursor-pointer text-highlight"
                >
                    {t('auth.forgotPassword.backToLogin')}
                </Link>
            </div>
        </form>
    );
}
