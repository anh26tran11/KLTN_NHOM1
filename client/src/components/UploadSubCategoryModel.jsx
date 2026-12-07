import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { IoAddSharp, IoClose } from 'react-icons/io5';
import uploadImage from '@/utils/UploadImage.js';
import Axios from '@/utils/Axios.js';
import SummaryApi from '@/common/SummaryApi.js';
import AxiosToastError from '@/utils/AxiosToastError.js';
import { useSelector } from 'react-redux';
import successAlert from '@/utils/successAlert.js';
import Loading from './Loading';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from './ui/select';
import EnglishFieldsSection from './EnglishFieldsSection';
import { useLanguage } from '@/context/LanguageContext';

const UploadSubCategoryModel = ({ close, fetchData }) => {
    const { t, localize } = useLanguage();
    const [subCategoryData, setSubCategoryData] = useState({
        name: '',
        image: '',
        category: [],
        i18n: { en: { name: '' } },
    });

    const [loading, setLoading] = useState(false);
    const [selectCategoryValue, setSelectCategoryValue] = useState('');

    const allCategory = useSelector((state) => state.product.allCategory);

    const handleOnChange = (e) => {
        const { name, value } = e.target;

        setSubCategoryData((prev) => {
            return {
                ...prev,
                [name]: value,
            };
        });
    };

    const handleUploadSubCategoryImage = async (e) => {
        const file = e.target.files[0];

        if (!file) {
            return;
        }

        setLoading(true);
        try {
            const response = await uploadImage(file);
            const { data: ImageResponse } = response;

            setSubCategoryData((prev) => ({
                ...prev,
                image: ImageResponse?.data?.data?.url || '',
            }));
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    const handleRemoveCategorySelected = (categoryId) => {
        const updated = subCategoryData.category.filter(
            (el) => el._id !== categoryId
        );

        setSubCategoryData((prev) => ({
            ...prev,
            category: updated,
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!subCategoryData.name.trim()) {
            AxiosToastError({
                message: t('adminCatalog.subCategory.validationNameRequired'),
            });
            return;
        }
        if (!subCategoryData.image) {
            AxiosToastError({
                message: t('adminCatalog.subCategory.validationImageRequired'),
            });
            return;
        }
        if (subCategoryData.category.length === 0) {
            AxiosToastError({
                message: t(
                    'adminCatalog.subCategory.validationCategoryRequired'
                ),
            });
            return;
        }

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.add_sub_category,
                data: subCategoryData,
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
            <div className="relative w-full max-w-2xl my-auto">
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

                <Card className="w-full overflow-hidden overflow-y-auto max-h-[calc(100vh-100px)] scrollbarCustom scrollbar-hide border-border shadow-2xl rounded-xl bg-card">
                    <CardHeader className="pt-5 pb-3 sticky top-0 bg-card z-10 border-b border-border/50">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-lg text-highlight font-bold uppercase tracking-wide">
                                {t('adminCatalog.subCategory.addModalTitle')}
                            </CardTitle>
                        </div>
                    </CardHeader>

                <form onSubmit={handleSubmit}>
                    <CardContent className="py-4 space-y-5 text-sm">
                        <div className="space-y-2">
                            <Label id="name" htmlFor="name">
                                {t('adminCatalog.subCategory.nameLabel')} (
                                <span className="text-red-500">*</span>)
                            </Label>
                            <Input
                                type="text"
                                className="text-sm h-12"
                                id="name"
                                placeholder={t(
                                    'adminCatalog.subCategory.namePlaceholder'
                                )}
                                name="name"
                                value={subCategoryData.name}
                                onChange={handleOnChange}
                                required
                            />
                        </div>

                        {/* Optional English Translation */}
                        <EnglishFieldsSection
                            fields={['name']}
                            enData={subCategoryData.i18n?.en}
                            onChange={(en) =>
                                setSubCategoryData((prev) => ({
                                    ...prev,
                                    i18n: { ...prev.i18n, en },
                                }))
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
                                subCategoryData.image
                                    ? 'border-green-300 bg-green-50'
                                    : 'border-gray-300 hover:border-red-500'
                            }`}
                            >
                                {subCategoryData.image ? (
                                    <div className="relative">
                                        <img
                                            src={subCategoryData.image}
                                            alt={t(
                                                'adminCatalog.common.previewAlt'
                                            )}
                                            className="sm:h-40 h-32 mx-auto object-contain rounded-lg"
                                        />
                                        <div className="absolute inset-0 bg-black bg-opacity-0 hover:bg-opacity-10 rounded-lg transition-all flex items-center justify-center">
                                            <span className="text-white bg-black/70 text-xs px-2 py-1 rounded">
                                                {t(
                                                    'adminCatalog.common.changeImage'
                                                )}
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
                                                {t(
                                                    'adminCatalog.common.uploadImage'
                                                )}
                                            </p>
                                            <p className="sm:text-xs text-[10px] text-red-300">
                                                {t(
                                                    'adminCatalog.common.imageHint10MB'
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                )}
                                <input
                                    type="file"
                                    id="image"
                                    className="hidden"
                                    onChange={handleUploadSubCategoryImage}
                                    accept="image/*"
                                />
                            </Label>
                        </div>

                        <div className="space-y-2">
                            <Label>
                                {t('adminCatalog.subCategory.categoryLabel')} (
                                <span className="text-red-500">*</span>)
                            </Label>

                            {/* Display Value */}
                            <div
                                className={`${
                                    subCategoryData.category[0]
                                        ? 'flex'
                                        : 'hidden'
                                } gap-4 flex-wrap`}
                            >
                                {subCategoryData.category.map((cate) => {
                                    return (
                                        <span
                                            key={cate._id + 'selectedValue'}
                                            className="inline-flex items-center gap-2 bg-rose-600/90 text-white sm:text-sm text-xs px-3 py-1 rounded-full"
                                        >
                                            {localize(cate, 'name')}
                                            <div
                                                onClick={() =>
                                                    handleRemoveCategorySelected(
                                                        cate._id
                                                    )
                                                }
                                                className="cursor-pointer hover:text-red-600"
                                            >
                                                <IoClose size={18} />
                                            </div>
                                        </span>
                                    );
                                })}
                            </div>

                            {/* Select Category */}
                            {allCategory.length === 0 ? (
                                <div className="w-full p-3 border border-dashed border-amber-400/70 bg-amber-500/10 rounded-md">
                                    <p className="text-xs sm:text-sm text-amber-600 dark:text-amber-400">
                                        {t(
                                            'adminCatalog.subCategory.noCategoryWarning'
                                        )}
                                    </p>
                                </div>
                            ) : (
                                <Select
                                    value={selectCategoryValue}
                                    onValueChange={(value) => {
                                        if (!value) return;
                                        const categoryDetails = allCategory.find(
                                            (el) => el._id == value
                                        );

                                        // Kiểm tra trùng lặp
                                        const alreadySelected =
                                            subCategoryData.category.some(
                                                (cate) => cate._id === value
                                            );

                                        if (alreadySelected || !categoryDetails) {
                                            return;
                                        }

                                        setSubCategoryData((prev) => {
                                            return {
                                                ...prev,
                                                category: [
                                                    ...prev.category,
                                                    categoryDetails,
                                                ],
                                            };
                                        });

                                        setSelectCategoryValue('');
                                    }}
                                >
                                    <SelectTrigger
                                        className={`${
                                            subCategoryData.category[0]
                                                ? 'mt-1'
                                                : 'mt-0'
                                        } w-full h-12`}
                                    >
                                        <SelectValue
                                            placeholder={t(
                                                'adminCatalog.subCategory.selectCategoryPlaceholder'
                                            )}
                                        />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {allCategory
                                            .filter(
                                                (cat) =>
                                                    !subCategoryData.category.some(
                                                        (sel) => sel._id === cat._id
                                                    )
                                            )
                                            .map((category) => {
                                                return (
                                                    <SelectItem
                                                        value={category?._id}
                                                        key={
                                                            category._id + 'subCategory'
                                                        }
                                                    >
                                                        {localize(
                                                            category,
                                                            'name'
                                                        )}
                                                    </SelectItem>
                                                );
                                            })}
                                    </SelectContent>
                                </Select>
                            )}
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
                                type="submit"
                                disabled={
                                    !subCategoryData.name.trim() ||
                                    !subCategoryData.image ||
                                    subCategoryData.category.length === 0 ||
                                    loading
                                }
                                className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl"
                            >
                                {loading ? (
                                    <Loading />
                                ) : (
                                    t('adminCatalog.common.addNew')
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

export default UploadSubCategoryModel;
