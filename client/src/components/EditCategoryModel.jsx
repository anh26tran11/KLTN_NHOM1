import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { IoAddSharp, IoClose } from 'react-icons/io5';
import Axios from '@/utils/Axios.js';
import SummaryApi from '@/common/SummaryApi.js';
import AxiosToastError from '@/utils/AxiosToastError.js';
import successAlert from '@/utils/successAlert.js';
import uploadImage from '@/utils/UploadImage.js';
import {
    Card,
    CardContent,
    CardFooter,
    CardHeader,
    CardTitle,
} from './ui/card';
import { Button } from './ui/button';
import { Label } from '@radix-ui/react-label';
import { Input } from './ui/input';
import Divider from './Divider';
import GlareHover from './GlareHover';
import Loading from './Loading';
import EnglishFieldsSection from './EnglishFieldsSection';
import { useLanguage } from '@/context/LanguageContext';

const EditCategoryModel = ({ close, fetchData, data: CategoryData }) => {
    const { t } = useLanguage();
    const [data, setData] = useState({
        _id: CategoryData._id,
        name: CategoryData.name,
        image: CategoryData.image,
        description: CategoryData.description,
        i18n: {
            en: {
                name: CategoryData?.i18n?.en?.name || '',
                description: CategoryData?.i18n?.en?.description || '',
            },
        },
    });

    const [loading, setLoading] = useState(false);

    const handleOnChange = (e) => {
        const { name, value } = e.target;

        setData((prev) => {
            return {
                ...prev,
                [name]: value,
            };
        });
    };

    const handleUploadCategoryImage = async (e) => {
        const file = e.target.files[0];

        if (!file) {
            return;
        }

        // Kiểm tra kích thước file (tối đa 10MB)
        const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
        if (file.size > MAX_FILE_SIZE) {
            AxiosToastError({
                response: {
                    data: {
                        message: t('adminCatalog.common.fileTooLarge10MB'),
                    },
                },
            });
            e.target.value = ''; // Reset input file
            return;
        }

        setLoading(true);
        try {
            const response = await uploadImage(file);
            const { data: ImageResponse } = response;

            setData((prev) => ({
                ...prev,
                image: ImageResponse?.data?.data?.url || '',
            }));
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.update_category,
                data: data,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                close();
                fetchData();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') close();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [close]);

    return createPortal(
        <section
            data-modal="true"
            onClick={(e) => {
                if (e.target === e.currentTarget) close();
            }}
            className="bg-black/60 backdrop-blur-xs z-50 fixed inset-0 overflow-y-auto
                flex items-center justify-center p-4 sm:p-6"
        >
            <div className="relative w-full max-w-lg my-auto">
                <button
                    type="button"
                    onClick={close}
                    title={t('adminCatalog.common.closeEsc')}
                    aria-label={t('adminCatalog.common.close')}
                    className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10
                        rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/50
                        flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer"
                >
                    <IoClose size={22} />
                </button>

                <Card className="w-full overflow-hidden border-border shadow-2xl rounded-xl bg-card">
                    {/* Header */}
                    <CardHeader className="pt-5 pb-3 border-b border-border/50">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-lg text-highlight font-bold uppercase tracking-wide">
                                {t('adminCatalog.category.editModalTitle')}
                            </CardTitle>
                        </div>
                    </CardHeader>

                <form onSubmit={handleSubmit}>
                    <CardContent className="py-4 space-y-5 text-sm">
                        {/* Category Name */}
                        <div className="space-y-2">
                            <Label htmlFor="name">
                                {t('adminCatalog.category.nameLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <Input
                                type="text"
                                id="name"
                                name="name"
                                autoFocus
                                value={data.name}
                                onChange={handleOnChange}
                                className="text-sm h-12"
                                placeholder={t('adminCatalog.category.namePlaceholder')}
                                required
                            />
                        </div>

                        {/* Description */}
                        <div className="space-y-2">
                            <Label htmlFor="description">
                                {t('adminCatalog.category.descriptionLabel')}
                            </Label>
                            <Input
                                type="text"
                                id="description"
                                name="description"
                                value={data.description}
                                onChange={handleOnChange}
                                className="text-sm h-12"
                                placeholder={t('adminCatalog.category.descriptionPlaceholder')}
                            />
                        </div>

                        {/* Optional English Translation */}
                        <EnglishFieldsSection
                            enData={data.i18n?.en}
                            fields={['name', 'description']}
                            onChange={(en) =>
                                setData((prev) => ({ ...prev, i18n: { ...prev.i18n, en } }))
                            }
                        />

                        {/* Image Upload */}
                        <div className="space-y-2">
                            <Label htmlFor="image">
                                {t('adminCatalog.common.image')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <Label
                                htmlFor="image"
                                className={`block border-2 border-dashed rounded-xl p-6 text-center cursor-pointer
                            transition-all duration-200 group ${
                                data.image
                                    ? 'border-green-300 bg-green-50'
                                    : 'border-gray-300 hover:border-red-500'
                            }`}
                            >
                                {data.image ? (
                                    <div className="relative">
                                        <img
                                            src={data.image}
                                            alt={t('adminCatalog.common.previewAlt')}
                                            className="sm:h-40 h-32 mx-auto object-contain rounded-lg"
                                        />
                                        <div className="absolute inset-0 bg-black bg-opacity-0 hover:bg-opacity-10 rounded-lg transition-all flex items-center justify-center">
                                            <span className="text-white bg-black/70 text-xs px-2 py-1 rounded">
                                                {t('adminCatalog.common.changeImage')}
                                            </span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <div
                                            className="mx-auto w-12 h-12 bg-gray-100 text-gray-400 group-hover:text-red-400 group-hover:bg-red-50 rounded-full
                                        flex items-center justify-center"
                                        >
                                            <IoAddSharp size={24} />
                                        </div>
                                        <div className="sm:text-sm text-xs text-red-500">
                                            <p className="font-medium">
                                                {t('adminCatalog.common.uploadImage')}
                                            </p>
                                            <p className="sm:text-xs text-[10px] text-red-300">
                                                {t('adminCatalog.common.imageHint10MB')}
                                            </p>
                                        </div>
                                    </div>
                                )}
                                <input
                                    type="file"
                                    id="image"
                                    className="hidden"
                                    onChange={handleUploadCategoryImage}
                                    accept="image/*"
                                />
                            </Label>
                        </div>

                        <Divider />
                        {/* Actions */}
                        <CardFooter className="px-0 text-sm flex items-center justify-end gap-3">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={close}
                                className="rounded-xl"
                            >
                                {t('adminCatalog.common.cancel')}
                            </Button>
                            <Button
                                disabled={
                                    !data.name || !data.image || loading
                                }
                                type="submit"
                                className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl"
                            >
                                {loading ? (
                                    <Loading />
                                ) : (
                                    t('adminCatalog.common.saveEdit')
                                )}
                            </Button>
                        </CardFooter>
                    </CardContent>
                </form>
            </Card>
            </div>
        </section>,
        document.body
    );
};

export default EditCategoryModel;
