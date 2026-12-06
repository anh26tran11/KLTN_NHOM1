import { useEffect, useState, FC } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
    FaCheckCircle,
    FaEnvelope,
    FaArrowRight,
    FaHome,
} from 'react-icons/fa';
import { toast } from 'react-hot-toast';
import GlareHover from '../GlareHover';
import { useLanguage } from '@/context/LanguageContext';

interface LocationState {
    email?: string;
}

const RegistrationSuccessForm: FC = () => {
    const { t } = useLanguage();
    const location = useLocation();
    const navigate = useNavigate();
    const [email, setEmail] = useState<string>('');

    useEffect(() => {
        const state = location.state as LocationState | null;
        if (state?.email) {
            setEmail(state.email);
        } else {
            toast.error(t('auth.registrationSuccess.notFoundError'));
            navigate('/register');
        }
    }, [location.state, navigate, t]);

    if (!email) {
        return null;
    }

    return (
        <div className="flex items-center justify-center text-sm text-foreground font-bold">
            <div className="max-w-xl w-full space-y-8 sm:p-8 py-8 px-6">
                <div className="text-center">
                    <div className="flex justify-center">
                        <div className="bg-orange-50 rounded-full p-3">
                            <FaCheckCircle className="h-12 w-12 text-orange-700" />
                        </div>
                    </div>
                    <h2 className="mt-6 pb-2 text-xl uppercase font-extrabold text-orange-700">
                        {t('auth.registrationSuccess.title')}
                    </h2>
                    <div className="grid gap-4">
                        <p className="flex items-center justify-center gap-2 opacity-90 text-orange-900 dark:text-orange-300">
                            <FaEnvelope className="mb-0.5" />
                            {t('auth.registrationSuccess.checkEmail')}
                        </p>
                        <p>
                            {t('auth.registrationSuccess.sentTo')}
                            <span className="block font-bold mt-1 text-orange-800 dark:text-orange-400">
                                {email}
                            </span>
                        </p>
                        <p>
                            {t('auth.registrationSuccess.instructions')}
                        </p>
                        <div className="py-5 px-2 bg-background/80 rounded-md text-xs text-orange-900 dark:text-orange-200">
                            <p>{t('auth.registrationSuccess.noteTitle')}</p>
                            <ul className="mt-1 space-y-2 opacity-80">
                                <li>
                                    {t('auth.registrationSuccess.noteSpam')}
                                </li>
                                <li>{t('auth.registrationSuccess.noteExpiry')}</li>
                            </ul>
                        </div>
                    </div>
                </div>
                <div className="mt-6 sm:text-sm text-xs">
                    <div className="text-center">
                        <p className="flex gap-1 items-center justify-center">
                            {t('auth.registrationSuccess.noEmail')}
                            <button
                                type="button"
                                className="font-medium text-red-700 dark:text-red-400 hover:opacity-80 cursor-pointer"
                                onClick={() => {
                                    // TODO: Implement resend verification email
                                    alert(
                                        t(
                                            'auth.registrationSuccess.resendNotImplemented'
                                        )
                                    );
                                }}
                            >
                                {t('auth.registrationSuccess.resend')}
                            </button>
                        </p>
                    </div>
                    <div className="mt-6">
                        <div className="grid grid-cols-2 w-full gap-4 font-medium text-background">
                            <GlareHover
                                background="transparent"
                                glareOpacity={0.3}
                                glareAngle={-30}
                                glareSize={300}
                                transitionDuration={800}
                                playOnce={false}
                            >
                                <Link
                                    to="/"
                                    className="flex justify-center items-center gap-2 bg-foreground w-full h-12 font-bold"
                                >
                                    <FaHome size={14} className="mb-0.5" />
                                    {t('common.backHome')}
                                </Link>
                            </GlareHover>

                            <GlareHover
                                background="transparent"
                                glareOpacity={0.3}
                                glareAngle={-30}
                                glareSize={300}
                                transitionDuration={800}
                                playOnce={false}
                            >
                                <Link
                                    to="/login"
                                    className="flex justify-center items-center gap-2 bg-foreground w-full h-12 font-bold"
                                >
                                    <FaArrowRight
                                        size={14}
                                        className="mb-0.5"
                                    />
                                    {t('auth.registrationSuccess.goToLogin')}
                                </Link>
                            </GlareHover>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default RegistrationSuccessForm;
