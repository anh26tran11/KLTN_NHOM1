import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useSelector, useDispatch } from 'react-redux';
import { setAllCategory, setAllSubCategory } from '../store/productSlice';
import { IoAddCircleOutline, IoClose } from 'react-icons/io5';
import { FaCloudUploadAlt } from 'react-icons/fa';
import { MdDelete } from 'react-icons/md';
import uploadImage from '../utils/UploadImage';
import SummaryApi from '../common/SummaryApi';
import AxiosToastError from '../utils/AxiosToastError';
import Axios from '../utils/Axios';
import ViewImage from '../components/ViewImage';
import AddFieldComponent from '../components/AddFieldComponent';
import successAlert from './../utils/successAlert';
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
import { Textarea } from './ui/textarea';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from './ui/select';
import { useLanguage } from '@/context/LanguageContext';

const UploadProductModel = ({ close, fetchData }) => {
    const { t, localize } = useLanguage();
    const dispatch = useDispatch();
    const [data, setData] = useState({
        name: '',
        image: [],
        category: [],
        subCategory: [],
        unit: '',
        stock: 0,
        price: 0,
        discount: 0,
        description: '',
        more_details: {},
        status: 'available',
        preparationTime: 15,
        isFeatured: false,
        i18n: { en: { name: '', description: '', unit: '' } },
    });

    const [loading, setLoading] = useState(false);
    const [refsLoaded, setRefsLoaded] = useState(false);
    const [imageURL, setImageURL] = useState('');

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();

            // lấy tất cả input hợp lệ trong form
            const form = e.target.form;
            const focusable = Array.from(form.elements).filter(
                (el) =>
                    el.tagName === 'INPUT' ||
                    el.tagName === 'SELECT' ||
                    el.tagName === 'TEXTAREA'
            );

            // tìm vị trí hiện tại
            const index = focusable.indexOf(e.target);

            // focus phần tử tiếp theo nếu có
            if (index > -1 && index < focusable.length - 1) {
                focusable[index + 1].focus();
            }
        }
    };

    const handleOnChange = (e) => {
        const { name, value } = e.target;

        setData((prev) => {
            return {
                ...prev,
                [name]: value,
            };
        });
    };

    const handleUploadProductImage = async (e) => {
        const files = Array.from(e.target.files);

        if (files.length === 0) {
            return;
        }

        // Check total images won't exceed limit (e.g., 10 images)
        const maxImages = 10;
        if (data.image.length + files.length > maxImages) {
            alert(
                t('adminCatalog.product.maxImagesAlert', { max: maxImages })
            );
            return;
        }

        setLoading(true);

        try {
            const uploadPromises = files.map((file) => uploadImage(file));
            const responses = await Promise.all(uploadPromises);

            const newImageUrls = responses.map(
                (response) => response.data.data.data.url
            );

            setData((prev) => ({
                ...prev,
                image: [...prev.image, ...newImageUrls],
            }));
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    const handleRemoveImage = async (index) => {
        data.image.splice(index, 1);
        setData((prev) => {
            return {
                ...prev,
            };
        });
    };

    // Fetch fresh categories and subcategories on mount
    useEffect(() => {
        const fetchCategoriesAndSubCategories = async () => {
            try {
                const [catRes, subCatRes] = await Promise.all([
                    Axios({ ...SummaryApi.get_category }),
                    Axios({ ...SummaryApi.get_sub_category }),
                ]);

                if (catRes.data?.success) {
                    dispatch(
                        setAllCategory(
                            [...catRes.data.data].sort((a, b) =>
                                a.name.localeCompare(b.name)
                            )
                        )
                    );
                }
                if (subCatRes.data?.success) {
                    dispatch(
                        setAllSubCategory(
                            [...subCatRes.data.data].sort((a, b) =>
                                a.name.localeCompare(b.name)
                            )
                        )
                    );
                }
            } catch (error) {
                console.error('Error refreshing categories/subcategories:', error);
            } finally {
                setRefsLoaded(true);
            }
        };

        fetchCategoriesAndSubCategories();
    }, [dispatch]);

    // Category
    const [selectCategoryValue, setSelectCategoryValue] = useState('');
    const allCategory = useSelector((state) => state.product.allCategory);

    const handleRemoveCategorySelected = (categoryId) => {
        const updatedCategories = data.category.filter(
            (el) => String(el._id || el) !== String(categoryId)
        );

        // Tự động xóa các subcategory không còn thuộc về category nào đã chọn
        const updatedSubCategories = data.subCategory.filter((subCat) => {
            // Kiểm tra xem subcategory có thuộc về ít nhất 1 category còn lại không
            return (
                subCat.category &&
                Array.isArray(subCat.category) &&
                subCat.category.some((subCatCategory) => {
                    if (!subCatCategory) return false;
                    const subCatCatId = String(subCatCategory._id || subCatCategory);
                    return updatedCategories.some((selectedCategory) => {
                        if (!selectedCategory) return false;
                        const selectedCatId = String(selectedCategory._id || selectedCategory);
                        return selectedCatId === subCatCatId;
                    });
                })
            );
        });

        setData((prev) => ({
            ...prev,
            category: updatedCategories,
            subCategory: updatedSubCategories,
        }));
    };

    // Sub Category
    const [selectSubCategoryValue, setSelectSubCategoryValue] = useState('');
    const allSubCategory = useSelector((state) => state.product.allSubCategory);

    const getSubCatCategoryIds = (sub) =>
        (Array.isArray(sub?.category) ? sub.category : [])
            .filter(Boolean)
            .map((c) => String(c._id || c));

    const categoryHasSubCategory = (catId) =>
        allSubCategory.some((sub) => getSubCatCategoryIds(sub).includes(String(catId)));

    const uncoveredCategories = data.category.filter(
        (cat) =>
            !data.subCategory.some((sub) =>
                getSubCatCategoryIds(sub).includes(String(cat._id || cat))
            )
    );

    const availableSubCategories = allSubCategory.filter((subCat) => {
        const notSelected = !data.subCategory.some(
            (selected) => String(selected._id || selected) === String(subCat._id)
        );
        const subCatCatIds = getSubCatCategoryIds(subCat);
        const belongsToSelectedCategory = data.category.some((selectedCategory) =>
            subCatCatIds.includes(String(selectedCategory?._id || selectedCategory))
        );
        return notSelected && belongsToSelectedCategory;
    });

    const handleRemoveSubCategorySelected = (subCategoryId) => {
        const updated = data.subCategory.filter(
            (el) => el._id !== subCategoryId
        );

        setData((prev) => ({
            ...prev,
            subCategory: updated,
        }));
    };

    // Add More Field
    const [openAddField, setOpenAddField] = useState(false);
    const [fieldName, setFieldName] = useState('');

    const handleAddField = () => {
        setData((prev) => {
            return {
                ...prev,
                more_details: {
                    ...prev.more_details,
                    [fieldName]: '',
                },
            };
        });

        setFieldName('');
        setOpenAddField(false);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (data.category.length === 0) {
            AxiosToastError({
                message: t('adminCatalog.product.validationCategoryRequired'),
            });
            return;
        }
        if (data.subCategory.length === 0) {
            AxiosToastError({
                message: t(
                    'adminCatalog.product.validationSubCategoryRequired'
                ),
            });
            return;
        }
        if (uncoveredCategories.length > 0) {
            AxiosToastError({
                message: t(
                    'adminCatalog.product.validationUncoveredCategories',
                    {
                        names: uncoveredCategories
                            .map((c) => localize(c, 'name'))
                            .join(', '),
                    }
                ),
            });
            return;
        }

        try {
            const response = await Axios({
                ...SummaryApi.add_product,
                data: data,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                if (close) {
                    close();
                }
                fetchData();
                setData({
                    name: '',
                    image: [],
                    category: [],
                    subCategory: [],
                    unit: '',
                    stock: '',
                    price: '',
                    discount: '',
                    description: '',
                    more_details: {},
                    status: 'available',
                    preparationTime: 15,
                    isFeatured: false,
                    i18n: { en: { name: '', description: '', unit: '' } },
                });
            }
        } catch (error) {
            AxiosToastError(error);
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
            <div className="relative w-full max-w-4xl my-auto">
                {/* Nút X nổi bên ngoài góc trên khung modal - cố định không bị cuộn mất */}
                <button
                    type="button"
                    onClick={close}
                    title={t('adminCatalog.common.closeEsc')}
                    aria-label={t('adminCatalog.common.close')}
                    className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10 
                        rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/50 
                        flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 cursor-pointer"
                >
                    <IoClose size={22} />
                </button>

                <Card
                    className="w-full max-w-4xl overflow-hidden overflow-y-auto
                        max-h-[calc(100vh-120px)] scrollbarCustom scrollbar-hide border-border shadow-2xl rounded-xl"
                >
                    <CardHeader className="pt-5 pb-3 sticky top-0 bg-card z-10 border-b border-border/50">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-lg text-highlight font-bold uppercase tracking-wide">
                                {t('adminCatalog.product.addModalTitle')}
                            </CardTitle>
                        </div>
                    </CardHeader>
                    <form onSubmit={handleSubmit}>
                    <CardContent className="py-4 space-y-5 text-sm">
                        {/* Product Name */}
                        <div className="space-y-2">
                            <Label htmlFor="name">
                                {t('adminCatalog.product.nameLabel')}{' '}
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
                                placeholder={t(
                                    'adminCatalog.product.namePlaceholder'
                                )}
                                spellCheck={false}
                                required
                            />
                        </div>
                        {/* Image Upload */}
                        <div className="space-y-2">
                            <Label htmlFor="image">
                                {t('adminCatalog.common.image')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>

                            {/* Upload Area */}
                            <div className="space-y-2">
                                <input
                                    type="file"
                                    id="uploadProductImage"
                                    accept="image/*"
                                    onChange={handleUploadProductImage}
                                    className="hidden"
                                    multiple
                                    disabled={loading}
                                    required={!data.image.length}
                                />
                                <Label
                                    htmlFor="uploadProductImage"
                                    className={`block border-2 border-dashed rounded-xl p-6 text-center cursor-pointer
                                transition-all duration-200 group ${
                                    data.image.length
                                        ? 'border-green-300 bg-green-100/50'
                                        : 'border-gray-300 hover:border-red-500'
                                } ${
                                        loading
                                            ? 'opacity-70 cursor-not-allowed'
                                            : 'cursor-pointer'
                                    }`}
                                >
                                    <div className="space-y-2">
                                        <div className="mx-auto w-12 h-12 bg-gray-100 text-gray-400 group-hover:text-rose-400 group-hover:bg-rose-50 rounded-full flex items-center justify-center">
                                            {loading ? (
                                                <div className="w-5 h-5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"></div>
                                            ) : (
                                                <FaCloudUploadAlt
                                                    className=""
                                                    size={24}
                                                />
                                            )}
                                        </div>
                                        <div className="sm text-xs text-rose-600">
                                            <p className="font-medium">
                                                {t(
                                                    'adminCatalog.product.clickToChooseImages'
                                                )}
                                            </p>
                                            <p className="sm:text-xs text-[10px] text-rose-400">
                                                {t(
                                                    'adminCatalog.product.imagesHint'
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                </Label>
                            </div>

                            {/* Image Preview */}
                            {data.image.length > 0 && (
                                <div className="mt-3">
                                    <p className="sm:text-sm text-xs font-semibold text-rose-500 mb-2">
                                        {t(
                                            'adminCatalog.product.selectedImagesCount',
                                            { count: data.image.length }
                                        )}
                                    </p>
                                    <div className="flex flex-wrap gap-3">
                                        {data.image.map((img, index) => (
                                            <div
                                                key={img + index}
                                                className="relative group sm:h-24 sm:w-24 h-16 w-16 rounded-lg overflow-hidden border border-secondary-100"
                                            >
                                                <img
                                                    src={img}
                                                    alt={`${t('adminCatalog.common.previewAlt')} ${index + 1}`}
                                                    className="w-full h-full object-cover cursor-pointer hover:scale-110 transition-all
                                                    duration-200 border border-white rounded-lg"
                                                    onClick={() =>
                                                        setImageURL(img)
                                                    }
                                                />
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleRemoveImage(
                                                            index
                                                        );
                                                    }}
                                                    className="absolute top-0 right-0 bg-red-500 text-white rounded-md sm:p-1 p-[2px] opacity-0 group-hover:opacity-100
                                                transition-opacity"
                                                    title={t(
                                                        'adminCatalog.product.removeImageTitle'
                                                    )}
                                                >
                                                    <IoClose size={16} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                        {/* Category Selection */}
                        <div className="space-y-2">
                            <Label htmlFor="category">
                                {t('adminCatalog.product.categoryLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>

                            {/* Selected Categories */}
                            {data.category.length > 0 && (
                                <div className="flex flex-wrap gap-2 mb-2">
                                    {data.category.map((cate) => (
                                        <span
                                            key={cate._id}
                                            className="inline-flex items-center gap-2 bg-rose-600/90 text-white sm:text-sm text-xs px-3 py-1 rounded-full"
                                        >
                                            {localize(cate, 'name')}
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleRemoveCategorySelected(
                                                        cate._id
                                                    )
                                                }
                                                className="hover:opacity-80 mb-[1.5px]"
                                            >
                                                <IoClose size={16} />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}

                            {/* Category Selector */}
                            {refsLoaded && allCategory.length === 0 ? (
                                <div className="w-full p-3 border border-dashed border-amber-400/70 bg-amber-500/10 rounded-md">
                                    <p className="text-xs sm:text-sm text-amber-600 dark:text-amber-400">
                                        {t(
                                            'adminCatalog.product.noCategorySystemWarning'
                                        )}
                                    </p>
                                </div>
                            ) : (
                                <Select
                                    value={selectCategoryValue}
                                    onValueChange={(value) => {
                                        if (!value) return;

                                        const categoryDetails = allCategory.find(
                                            (el) => el._id === value
                                        );

                                        if (refsLoaded && !categoryHasSubCategory(value)) {
                                            AxiosToastError({
                                                message: t(
                                                    'adminCatalog.product.categoryMissingSubError',
                                                    {
                                                        name: categoryDetails
                                                            ? localize(
                                                                  categoryDetails,
                                                                  'name'
                                                              )
                                                            : '',
                                                    }
                                                ),
                                            });
                                            return;
                                        }

                                        // Check for duplicates
                                        const alreadySelected = data.category.some(
                                            (cate) => cate._id === value
                                        );

                                        if (!alreadySelected && categoryDetails) {
                                            setData((prev) => ({
                                                ...prev,
                                                category: [
                                                    ...prev.category,
                                                    categoryDetails,
                                                ],
                                            }));
                                            setSelectCategoryValue('');
                                        }
                                    }}
                                >
                                    <SelectTrigger className="w-full h-12">
                                        <SelectValue
                                            placeholder={t(
                                                'adminCatalog.product.selectCategoryPlaceholder'
                                            )}
                                        />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {allCategory
                                            .filter(
                                                (cat) =>
                                                    !data.category.some(
                                                        (selected) =>
                                                            selected._id === cat._id
                                                    )
                                            )
                                            .map((category) => {
                                                const hasSubs =
                                                    !refsLoaded ||
                                                    categoryHasSubCategory(category._id);
                                                return (
                                                    <SelectItem
                                                        key={category._id}
                                                        value={category._id}
                                                        disabled={!hasSubs}
                                                    >
                                                        {localize(
                                                            category,
                                                            'name'
                                                        )}
                                                        {!hasSubs
                                                            ? t(
                                                                  'adminCatalog.product.categoryMissingSubSuffix'
                                                              )
                                                            : ''}
                                                    </SelectItem>
                                                );
                                            })}
                                    </SelectContent>
                                </Select>
                            )}
                            {refsLoaded && allCategory.length > 0 && allSubCategory.length === 0 && (
                                <p className="text-xs text-amber-600 dark:text-amber-400">
                                    {t(
                                        'adminCatalog.product.noSubCategorySystemWarning'
                                    )}
                                </p>
                            )}
                        </div>

                        {/* Sub Category Selection */}
                        <div className="space-y-2">
                            <Label htmlFor="subCategory">
                                {t('adminCatalog.product.subCategoryLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>

                            {/* Selected SubCategories */}
                            {data.subCategory.length > 0 && (
                                <div className="flex flex-wrap gap-2 mb-2">
                                    {data.subCategory.map((subCate) => (
                                        <span
                                            key={subCate._id}
                                            className="inline-flex items-center gap-2 bg-rose-600/90 text-white sm:text-sm text-xs px-3 py-1 rounded-full"
                                        >
                                            {localize(subCate, 'name')}
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleRemoveSubCategorySelected(
                                                        subCate._id
                                                    )
                                                }
                                                className="hover:opacity-80 mb-[1.5px]"
                                            >
                                                <IoClose size={16} />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}

                            {/* SubCategory Selector */}
                            {data.category.length > 0 ? (
                                <Select
                                    value={selectSubCategoryValue}
                                    onValueChange={(value) => {
                                        if (!value) return;

                                        const subCategoryDetails =
                                            allSubCategory.find(
                                                (el) => el._id === value
                                            );

                                        // Check for duplicates
                                        const alreadySelected =
                                            data.subCategory.some(
                                                (subCate) =>
                                                    subCate._id === value
                                            );

                                        if (
                                            !alreadySelected &&
                                            subCategoryDetails
                                        ) {
                                            setData((prev) => ({
                                                ...prev,
                                                subCategory: [
                                                    ...prev.subCategory,
                                                    subCategoryDetails,
                                                ],
                                            }));
                                            setSelectSubCategoryValue('');
                                        }
                                    }}
                                >
                                    <SelectTrigger className="w-full h-12">
                                        <SelectValue
                                            placeholder={t(
                                                'adminCatalog.product.selectSubCategoryPlaceholder'
                                            )}
                                        />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {availableSubCategories.length > 0 ? (
                                            availableSubCategories.map((subCategory) => (
                                                <SelectItem
                                                    key={subCategory._id}
                                                    value={subCategory._id}
                                                >
                                                    {localize(
                                                        subCategory,
                                                        'name'
                                                    )}
                                                </SelectItem>
                                            ))
                                        ) : (
                                            <div className="px-3 py-2 text-xs text-muted-foreground">
                                                {t(
                                                    'adminCatalog.product.noAvailableSubCategory'
                                                )}
                                            </div>
                                        )}
                                    </SelectContent>
                                </Select>
                            ) : (
                                <div className="w-full h-12 flex items-center justify-center border border-dashed border-gray-300 rounded-md opacity-50">
                                    <p className="text-sm text-muted-foreground">
                                        {t(
                                            'adminCatalog.product.selectCategoryFirst'
                                        )}
                                    </p>
                                </div>
                            )}
                            {data.category.length > 0 && uncoveredCategories.length > 0 && (
                                <p className="text-xs text-amber-600 dark:text-amber-400">
                                    {t(
                                        'adminCatalog.product.uncoveredCategoriesHint'
                                    )}{' '}
                                    <span className="font-semibold">
                                        {uncoveredCategories
                                            .map((c) => localize(c, 'name'))
                                            .join(', ')}
                                    </span>
                                    .
                                </p>
                            )}
                        </div>

                        {/* Unit */}
                        <div className="space-y-2">
                            <Label htmlFor="unit">
                                {t('adminCatalog.product.unitLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <Input
                                type="text"
                                id="unit"
                                name="unit"
                                value={data.unit}
                                onChange={handleOnChange}
                                className="text-sm h-12"
                                placeholder={t(
                                    'adminCatalog.product.unitPlaceholder'
                                )}
                                spellCheck={false}
                                required
                                onKeyDown={handleKeyDown}
                            />
                        </div>
                        {/* Stock */}
                        <div className="space-y-2">
                            <Label htmlFor="stock">
                                {t('adminCatalog.product.stockLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <Input
                                type="number"
                                id="stock"
                                name="stock"
                                min="0"
                                value={data.stock || ''}
                                onChange={handleOnChange}
                                className="text-sm h-12 no-spinner"
                                placeholder={t(
                                    'adminCatalog.product.stockPlaceholder'
                                )}
                                required
                                onKeyDown={handleKeyDown}
                            />
                        </div>
                        {/* Price */}
                        <div className="space-y-2">
                            <Label htmlFor="price">
                                {t('adminCatalog.product.priceLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary-200 font-sem">
                                    VND
                                </span>
                                <Input
                                    type="number"
                                    id="price"
                                    name="price"
                                    min="0"
                                    value={data.price || ''}
                                    onChange={handleOnChange}
                                    className="text-sm h-12 pl-12 no-spinner"
                                    placeholder={t(
                                        'adminCatalog.product.pricePlaceholder'
                                    )}
                                    required
                                    onKeyDown={handleKeyDown}
                                />
                            </div>
                        </div>
                        <div className="grid gap-2">
                            <Label id="discount" htmlFor="discount">
                                {t('adminCatalog.product.discountLabel')}
                            </Label>
                            <Input
                                type="number"
                                className="text-sm h-12 no-spinner"
                                id="discount"
                                placeholder={t(
                                    'adminCatalog.product.discountPlaceholder'
                                )}
                                value={data.discount}
                                name="discount"
                                onChange={handleOnChange}
                                onKeyDown={handleKeyDown}
                            />
                        </div>
                        {/* Description */}
                        <div className="space-y-2">
                            <Label htmlFor="description">
                                {t('adminCatalog.product.descriptionLabel')}
                            </Label>
                            <Textarea
                                id="description"
                                name="description"
                                value={data.description}
                                onChange={handleOnChange}
                                rows={4}
                                className="text-sm"
                                placeholder={t(
                                    'adminCatalog.product.descriptionPlaceholder'
                                )}
                                spellCheck={false}
                                onKeyDown={handleKeyDown}
                            />
                        </div>

                        {/* Status - Trạng thái món */}
                        <div className="space-y-2">
                            <Label htmlFor="status">
                                {t('adminCatalog.product.statusLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <Select
                                value={data.status}
                                onValueChange={(value) =>
                                    setData((prev) => ({
                                        ...prev,
                                        status: value,
                                    }))
                                }
                            >
                                <SelectTrigger className="w-full h-12">
                                    <SelectValue
                                        placeholder={t(
                                            'adminCatalog.product.statusPlaceholder'
                                        )}
                                    />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="available">
                                        {t(
                                            'adminCatalog.product.statusAvailable'
                                        )}
                                    </SelectItem>
                                    <SelectItem value="out_of_stock">
                                        {t(
                                            'adminCatalog.product.statusOutOfStock'
                                        )}
                                    </SelectItem>
                                    <SelectItem value="seasonal">
                                        {t(
                                            'adminCatalog.product.statusSeasonal'
                                        )}
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Preparation Time */}
                        <div className="space-y-2">
                            <Label htmlFor="preparationTime">
                                {t('adminCatalog.product.prepTimeLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <Input
                                type="number"
                                id="preparationTime"
                                name="preparationTime"
                                min="0"
                                value={data.preparationTime || ''}
                                onChange={handleOnChange}
                                className="text-sm h-12 no-spinner"
                                placeholder={t(
                                    'adminCatalog.product.prepTimePlaceholder'
                                )}
                                required
                                onKeyDown={handleKeyDown}
                            />
                        </div>

                        {/* Is Featured */}
                        <div className="flex items-center space-x-2">
                            <input
                                type="checkbox"
                                id="isFeatured"
                                checked={data.isFeatured}
                                onChange={(e) =>
                                    setData((prev) => ({
                                        ...prev,
                                        isFeatured: e.target.checked,
                                    }))
                                }
                                className="w-4 h-4 text-rose-600 bg-gray-100 border-gray-300 rounded focus:ring-rose-500"
                            />
                            <Label
                                htmlFor="isFeatured"
                                className="text-sm font-medium cursor-pointer"
                            >
                                {t('adminCatalog.product.isFeaturedLabel')}
                            </Label>
                        </div>

                        {/* Additional Fields */}
                        {Object.keys(data.more_details).length > 0 && (
                            <>
                                <Divider />
                                <div className="space-y-4">
                                    <CardTitle className="text-sm text-highlight font-bold uppercase">
                                        {t(
                                            'adminCatalog.product.moreDetailsTitle'
                                        )}
                                    </CardTitle>
                                    {Object.keys(data.more_details).map(
                                        (field) => (
                                            <div
                                                key={field}
                                                className="space-y-2"
                                            >
                                                <Label
                                                    htmlFor={`field-${field}`}
                                                >
                                                    {field.replace(/_/g, ' ')}
                                                </Label>
                                                <div className="flex gap-2">
                                                    <Input
                                                        type="text"
                                                        id={`field-${field}`}
                                                        value={
                                                            data.more_details[
                                                                field
                                                            ] || ''
                                                        }
                                                        onChange={(e) => {
                                                            const value =
                                                                e.target.value;
                                                            setData((prev) => ({
                                                                ...prev,
                                                                more_details: {
                                                                    ...prev.more_details,
                                                                    [field]:
                                                                        value,
                                                                },
                                                            }));
                                                        }}
                                                        className="text-sm h-12"
                                                    />
                                                    <Button
                                                        type="button"
                                                        onClick={() => {
                                                            const newDetails = {
                                                                ...data.more_details,
                                                            };
                                                            delete newDetails[
                                                                field
                                                            ];
                                                            setData((prev) => ({
                                                                ...prev,
                                                                more_details:
                                                                    newDetails,
                                                            }));
                                                        }}
                                                        className="bg-transparent hover:bg-transparent text-red-500
                                                    hover:text-red-700 h-12"
                                                        title={t(
                                                            'adminCatalog.product.removeFieldTitle'
                                                        )}
                                                    >
                                                        <IoClose size={20} />
                                                    </Button>
                                                </div>
                                            </div>
                                        )
                                    )}
                                </div>
                            </>
                        )}

                        {/* Add Field Button */}
                        <Button
                            type="button"
                            onClick={() => setOpenAddField(true)}
                            className="flex items-center gap-2 font-semibold text-rose-600
                            hover:text-primary-700 transition-colors w-full
                            px-3 py-2 rounded-xl border border-border/80 shadow-xs hover:bg-muted/40 cursor-pointer"
                        >
                            <IoAddCircleOutline size={18} />
                            {t('adminCatalog.product.addCustomFieldButton')}
                        </Button>

                        <EnglishFieldsSection
                            enData={data.i18n?.en}
                            fields={['name', 'unit', 'description']}
                            onChange={(en) =>
                                setData((prev) => ({ ...prev, i18n: { ...prev.i18n, en } }))
                            }
                        />

                        <Divider />
                        {/* Submit & Cancel Buttons */}
                        <CardFooter className="px-0 text-sm flex items-center justify-end gap-3 pt-4">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={close}
                                disabled={loading}
                                className="h-10 px-6 font-semibold rounded-xl border-border hover:bg-muted text-foreground cursor-pointer"
                            >
                                {t('adminCatalog.common.cancel')}
                            </Button>
                            <Button
                                disabled={
                                    !data.name ||
                                    !data.image[0] ||
                                    !data.category[0] ||
                                    !data.subCategory[0] ||
                                    uncoveredCategories.length > 0 ||
                                    !data.unit ||
                                    !data.stock ||
                                    !data.price ||
                                    loading
                                }
                                type="submit"
                                className="h-10 px-6 bg-foreground text-background font-bold rounded-xl cursor-pointer hover:opacity-90 shadow-sm"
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

            {/* Image Preview Modal */}
            {imageURL && (
                <ViewImage url={imageURL} close={() => setImageURL('')} />
            )}

            {/* Add Custom Field Modal */}
            {openAddField && (
                <AddFieldComponent
                    value={fieldName}
                    onChange={(e) => setFieldName(e.target.value)}
                    onSubmit={() => {
                        if (fieldName.trim()) {
                            handleAddField();
                            setFieldName('');
                            setOpenAddField(false);
                        }
                    }}
                    close={() => {
                        setFieldName('');
                        setOpenAddField(false);
                    }}
                />
            )}
        </section>,
        document.body
    );
};

export default UploadProductModel;
