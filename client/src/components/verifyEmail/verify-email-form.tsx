import { useEffect, useState, FC } from 'react';
import {
    useNavigate,
    useSearchParams,
} from 'react-router-dom';
import { FaCheckCircle, FaTimesCircle, FaSpinner } from 'react-icons/fa';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';
import AxiosToastError from '@/utils/AxiosToastError';
import { useLanguage } from '@/context/LanguageContext';

type VerifyStatus = 'loading' | 'missing_code' | 'success' | 'error';

const VerifyEmailForm: FC = () => {
    const { t } = useLanguage();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const [status, setStatus] = useState<VerifyStatus>('loading');
    const [serverMessage, setServerMessage] = useState('');

    useEffect(() => {
        let redirectTimer: ReturnType<typeof setTimeout> | undefined;

        const verifyEmail = async () => {
            const code = searchParams.get('code');

            if (!code) {
                setStatus('missing_code');
                return;
            }

            try {
                const response = await Axios({
                    ...SummaryApi.verifyEmail,
                    data: { code },
                });

                if (response.data.success) {
                    setStatus('success');

                    // Redirect to login after 3 seconds
                    redirectTimer = setTimeout(() => {
                        navigate('/login', { replace: true });
                    }, 3000);
                } else {
                    setServerMessage(response.data.message || '');
                    setStatus('error');
                }
            } catch (error: any) {
                setServerMessage(error?.response?.data?.message || '');
                setStatus('error');
                AxiosToastError(error);
            }
        };

        verifyEmail();

        return () => {
            if (redirectTimer) clearTimeout(redirectTimer);
        };
    }, [searchParams, navigate]);

    const displayMessage =
        status === 'loading'
            ? t('auth.verifyEmail.verifying')
            : status === 'missing_code'
              ? t('auth.verifyEmail.missingCode')
              : status === 'success'
                ? t('auth.verifyEmail.successDesc')
                : serverMessage || t('auth.verifyEmail.errorDesc');

    return (
        <div className="flex items-center justify-center text-sm text-foreground font-bold">
            <div className="liquid-glass rounded-lg max-w-xl w-full space-y-8 sm:p-8 py-8 px-6 text-center">
                {status === 'loading' ? (
                    <>
                        <div className="flex justify-center">
                            <FaSpinner className="h-16 w-16 text-blue-500 animate-spin" />
                        </div>
                        <p className="mt-4 text-lg text-gray-700 dark:text-muted-foreground">
                            {displayMessage}
                        </p>
                    </>
                ) : status === 'success' ? (
                    <>
                        <div className="flex justify-center">
                            <div className="bg-orange-50 rounded-full p-3">
                                <FaCheckCircle className="h-12 w-12 text-orange-700" />
                            </div>
                        </div>
                        <h2 className="mt-6 pb-2 text-xl uppercase font-extrabold text-orange-700">
                            {t('auth.verifyEmail.successTitle')}
                        </h2>
                        <p className="mt-4 font-bold text-orange-700 sm:text-base text-sm">
                            {displayMessage}
                        </p>
                    </>
                ) : (
                    <>
                        <div className="flex justify-center">
                            <div className="bg-red-100 rounded-full p-3">
                                <FaTimesCircle className="h-12 w-12 text-red-600" />
                            </div>
                        </div>
                        <h2 className="mt-6 sm:text-2xl text-lg font-extrabold text-red-700">
                            {t('auth.verifyEmail.errorTitle')}
                        </h2>
                        <p className="mt-4 font-bold text-rose-500 sm:text-base text-sm">
                            {displayMessage}
                        </p>
                        <div className="mt-6">
                            <button
                                onClick={() => navigate('/register')}
                                className="w-full flex justify-center py-2 px-4 border-2 border-secondary-200 rounded-md shadow-sm sm:text-sm text-xs
                                    font-medium text-secondary-200 bg-white hover:bg-secondary-200 focus:outline-none focus:ring-2 focus:ring-offset-2
                                    focus:ring-indigo-500"
                            >
                                {t('auth.verifyEmail.backToRegister')}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default VerifyEmailForm;
