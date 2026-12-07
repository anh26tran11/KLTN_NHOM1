import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import AxiosToastError from '../utils/AxiosToastError';
import toast from 'react-hot-toast';
import { FaLock, FaEye, FaEyeSlash } from 'react-icons/fa';
import { IoClose } from 'react-icons/io5';
import { useLanguage } from '../context/LanguageContext';
import { translateServerMessage } from '../i18n/serverMessages';

const ChangePassword = ({ close }) => {
    const { t, language } = useLanguage();
    const navigate = useNavigate();
    const [formData, setFormData] = useState({
        currentPassword: '',
    });
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [failedAttempts, setFailedAttempts] = useState(0);
    const [showForgotPassword, setShowForgotPassword] = useState(false);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!formData.currentPassword) {
            toast.error(t('changePasswordModal.enterPasswordError'));
            return;
        }

        try {
            setLoading(true);
            // First verify the current password
            const response = await Axios({
                ...SummaryApi.verify_password,
                data: {
                    password: formData.currentPassword,
                },
            });

            if (response.data.success) {
                // Show success toast
                toast.success(
                    translateServerMessage(response.data.message, language) ||
                        t('changePasswordModal.verifySuccess')
                );
                
                // If password is correct, navigate to reset password page
                close();
                navigate('/reset-password', {
                    state: {
                        email: response.data.email,
                        userId: response.data.userId, // Add user ID for change password flow
                        currentPassword: formData.currentPassword, // Pass current password for validation
                        fromProfile: true,
                        fromForgotPassword: false,
                    },
                    replace: true,
                });
            }
        } catch (error) {
            const newFailedAttempts = failedAttempts + 1;
            setFailedAttempts(newFailedAttempts);

            if (newFailedAttempts >= 3) {
                setShowForgotPassword(true);
                toast.error(t('changePasswordModal.tooManyAttempts'));
            } else {
                AxiosToastError(error);
            }
        } finally {
            setLoading(false);
        }
    };

    return createPortal(
        <section
            data-modal="true"
            onClick={close}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 p-4 sm:p-6 overflow-y-auto flex items-center justify-center"
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-lg my-auto"
            >
                <button
                    type="button"
                    onClick={close}
                    title={t('changePasswordModal.closeTitle')}
                    aria-label={t('changePasswordModal.closeAria')}
                    className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10
                        rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/50
                        flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer"
                >
                    <IoClose size={22} />
                </button>

                <div className="bg-card border border-border text-foreground rounded-xl shadow-2xl w-full p-5 sm:p-6 grid gap-4">
                    <div className="flex justify-between items-center border-b border-border/60 pb-3">
                        <h2 className="sm:text-lg text-base text-highlight flex items-center gap-2 font-bold uppercase tracking-wide">
                            <FaLock size={16} />
                            <span>{t('changePasswordModal.title')}</span>
                        </h2>
                    </div>

                    <p className="text-muted-foreground text-sm">
                        {t('changePasswordModal.description')}
                    </p>

                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div>
                            <label className="block text-sm font-medium text-secondary-200 mb-2">
                                {t('changePasswordModal.currentPasswordLabel')}
                            </label>
                            <div className="relative">
                                <input
                                    type={
                                        showCurrentPassword
                                            ? 'text'
                                            : 'password'
                                    }
                                    name="currentPassword"
                                    value={formData.currentPassword}
                                    onChange={handleChange}
                                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-secondary-100
                                    focus:border-secondary-200 pr-10 sm:text-sm text-xs text-red-700"
                                    placeholder={t('changePasswordModal.currentPasswordPlaceholder')}
                                    required
                                    autoFocus
                                />
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowCurrentPassword(
                                            !showCurrentPassword
                                        )
                                    }
                                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-secondary-200 hover:text-secondary-100"
                                >
                                    {showCurrentPassword ? (
                                        <FaEye />
                                    ) : (
                                        <FaEyeSlash />
                                    )}
                                </button>
                            </div>
                        </div>

                        <div className="flex sm:text-base text-sm justify-end gap-4">
                            <button
                                type="button"
                                onClick={close}
                                className="px-6 py-[6px] border-2 border-secondary-100 rounded-lg text-secondary-200 hover:bg-secondary-100
                                focus:outline-none focus:ring-2 focus:ring-offset-2 hover:text-white font-semibold focus:ring-secondary-200"
                                disabled={loading}
                            >
                                {t('changePasswordModal.cancel')}
                            </button>
                            <button
                                type="submit"
                                className="px-4 py-[6px] bg-primary text-secondary-200 shadow-lg rounded-lg hover:opacity-80
                            focus:outline-none flex items-center disabled:opacity-50 font-semibold"
                                disabled={loading}
                            >
                                {loading ? (
                                    <>
                                        <svg
                                            className="animate-spin -ml-1 mr-2 h-4 w-4 text-white"
                                            xmlns="http://www.w3.org/2000/svg"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                        >
                                            <circle
                                                className="opacity-25"
                                                cx="12"
                                                cy="12"
                                                r="10"
                                                stroke="currentColor"
                                                strokeWidth="4"
                                            ></circle>
                                            <path
                                                className="opacity-75"
                                                fill="currentColor"
                                                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                                            ></path>
                                        </svg>
                                        {t('changePasswordModal.verifying')}
                                    </>
                                ) : (
                                    t('changePasswordModal.continueBtn')
                                )}
                            </button>
                        </div>

                        {showForgotPassword && (
                            <div className="grid gap-1 place-items-center py-2">
                                <p className="text-sm text-gray-600 font-semibold">
                                    {t('changePasswordModal.forgotQuestion')}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        close();
                                        navigate('/forgot-password');
                                    }}
                                    className="text-blue-600 hover:text-blue-800 text-sm font-bold"
                                >
                                    {t('changePasswordModal.resetPassword')}
                                </button>
                            </div>
                        )}
                    </form>
                </div>
            </div>
        </section>,
        document.body
    );
};

export default ChangePassword;
