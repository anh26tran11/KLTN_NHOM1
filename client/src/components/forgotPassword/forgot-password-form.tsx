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

export function ForgotPasswordForm({
    className,
    ...props
}: React.ComponentPropsWithoutRef<'form'>) {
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
            toast.error('Vui lòng nhập email');
            return;
        } else if (!validateEmail(data.email)) {
            toast.error('Vui lòng nhập địa chỉ email hợp lệ');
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
                <h1 className="text-2xl font-bold">Quên Mật Khẩu</h1>
                <p className="text-balance text-sm text-muted-foreground">
                    Nhập địa chỉ email của bạn và chúng tôi sẽ gửi cho bạn mã
                    OTP.
                </p>
            </div>
            <div className="grid gap-5">
                <div className="grid gap-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                        id="email"
                        type="email"
                        name="email"
                        autoFocus
                        placeholder="Nhập email của bạn"
                        onChange={handleChange}
                        value={data.email}
                        className="h-11 border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background/80 shadow-2xs"
                    />
                </div>

                <Button
                    type="submit"
                    className="bg-primary hover:bg-primary/90 text-primary-foreground w-full h-11 font-semibold rounded-xl shadow-xs transition-all hover:scale-[1.01] active:scale-[0.99]"
                >
                    {loading ? <Loading /> : 'Gửi mã OTP'}
                </Button>
            </div>
            <div className="text-center text-sm">
                Nhớ mật khẩu?{' '}
                <Link
                    to={'/login'}
                    className="p-0 h-auto text-sm hover:text-opacity-80 font-medium cursor-pointer text-highlight"
                >
                    Quay lại đăng nhập.
                </Link>
            </div>
        </form>
    );
}
