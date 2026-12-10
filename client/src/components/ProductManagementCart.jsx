import React, { useState } from 'react';
import EditProductAdmin from './EditProductModel';
import ConfirmBox from './ConfirmBox';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import AxiosToastError from '../utils/AxiosToastError';
import successAlert from '../utils/successAlert';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { pricewithDiscount } from '../utils/PriceWithDiscount';
import ViewImage from './ViewImage';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Edit3, Trash2, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const ProductManagementCart = ({ data, fetchProduct, isDeleted = false }) => {
    const { t, localize } = useLanguage();
    const [openEdit, setOpenEdit] = useState(false);
    const [openConfirmBoxDelete, setOpenConfirmBoxDelete] = useState(false);
    const [openConfirmBoxHardDelete, setOpenConfirmBoxHardDelete] =
        useState(false);
    const [imageURL, setImageURL] = useState('');

    const handleDeleteProduct = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.delete_product,
                data: {
                    _id: data._id,
                },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                if (fetchProduct) {
                    fetchProduct();
                }
                setOpenConfirmBoxDelete(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleRestoreProduct = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.restore_product,
                data: {
                    _id: data._id,
                },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                if (fetchProduct) {
                    fetchProduct();
                }
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleHardDeleteProduct = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.hard_delete_product,
                data: {
                    _id: data._id,
                },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                if (fetchProduct) {
                    fetchProduct();
                }
                setOpenConfirmBoxHardDelete(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const hasDiscount = Number(data?.discount) > 0;
    const finalPrice = hasDiscount
        ? pricewithDiscount(data?.price, data?.discount)
        : Number(data?.price) || 0;
    const hasSubCategory = (data?.subCategory || []).filter(Boolean).length > 0;
    const displayName = localize(data, 'name');
    const displayUnit = localize(data, 'unit');

    return (
        <Card
            key={data._id}
            className="group rounded-2xl border border-border/80 bg-card hover:border-primary/50 shadow-xs hover:shadow-md transition-all duration-300 overflow-hidden relative flex flex-col gap-0 p-0"
        >
            <div className="relative w-full aspect-[4/3] sm:aspect-auto sm:h-44 overflow-hidden cursor-pointer bg-muted/30">
                <img
                    src={data?.image?.[0]}
                    alt={displayName}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = '/logoPage.png';
                    }}
                    onClick={() => data?.image?.[0] && setImageURL(data.image[0])}
                />
                {!data.stock && (
                    <div className="absolute inset-0 bg-background/70 backdrop-blur-xs flex items-center justify-center">
                        <span className="bg-destructive text-destructive-foreground px-3 py-1 rounded-full text-xs font-semibold shadow-xs">
                            {t('adminCatalog.product.outOfStock')}
                        </span>
                    </div>
                )}
                {hasDiscount && (
                    <Badge className="absolute top-2 left-2 bg-destructive hover:bg-destructive text-destructive-foreground rounded-full px-2 py-0.5 text-[11px] sm:text-xs font-bold shadow-xs border-0">
                        -{data.discount}%
                    </Badge>
                )}
            </div>

            <CardContent className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2 sm:gap-2.5">
                <div className="space-y-1 sm:space-y-1.5">
                    <h3
                        title={displayName}
                        className="text-foreground font-semibold text-[13px] sm:text-base leading-snug line-clamp-1 sm:line-clamp-2 sm:min-h-[3rem]"
                    >
                        {displayName}
                    </h3>

                    <div className="flex sm:hidden flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                        <p className="text-primary font-bold text-[13px] leading-tight">
                            {DisplayPriceInVND(finalPrice)}
                        </p>
                        {hasDiscount && (
                            <p className="text-muted-foreground text-[11px] line-through leading-tight">
                                {DisplayPriceInVND(data?.price)}
                            </p>
                        )}
                    </div>

                    {!hasSubCategory && (
                        <Badge
                            variant="outline"
                            className="sm:hidden w-fit bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40 text-[10px] py-0 px-1.5"
                            title={t(
                                'adminCatalog.product.noSubCategoryTooltip'
                            )}
                        >
                            {t('adminCatalog.product.noSubCategoryShort')}
                        </Badge>
                    )}

                    <div className="hidden sm:flex flex-wrap gap-1">
                        {(data.category || []).filter(Boolean).map((cate) => (
                            <Badge
                                key={cate._id || cate.name}
                                variant="outline"
                                className="bg-muted text-foreground/80 border-border/60 text-[11px] py-0 px-2"
                            >
                                {localize(cate, 'name')}
                            </Badge>
                        ))}
                        {hasSubCategory ? (
                            data.subCategory.filter(Boolean).map((sub) => (
                                <Badge
                                    key={sub._id || sub.name}
                                    variant="outline"
                                    className="bg-primary/10 text-primary border-primary/30 text-[11px] py-0 px-2"
                                >
                                    {localize(sub, 'name')}
                                </Badge>
                            ))
                        ) : (
                            <Badge
                                variant="outline"
                                className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40 text-[11px] py-0 px-2"
                                title={t(
                                    'adminCatalog.product.noSubCategoryTooltip'
                                )}
                            >
                                {t('adminCatalog.product.noSubCategoryLong')}
                            </Badge>
                        )}
                    </div>
                </div>

                <div className="space-y-2">
                    <div className="hidden sm:flex py-1 gap-2 text-sm justify-between items-baseline pt-2 border-t border-border/50">
                        <p
                            title={displayUnit}
                            className="text-muted-foreground text-xs line-clamp-1"
                        >
                            {displayUnit}
                        </p>
                        <div className="flex flex-wrap items-baseline justify-end gap-x-1.5">
                            {hasDiscount && (
                                <p className="text-muted-foreground text-xs line-through">
                                    {DisplayPriceInVND(data?.price)}
                                </p>
                            )}
                            <p className="text-primary font-bold text-base">
                                {DisplayPriceInVND(finalPrice)}
                            </p>
                        </div>
                    </div>

                    <div
                        className={`grid w-full gap-1.5 sm:gap-2 pt-2 sm:pt-1 border-t border-border/60 sm:border-t-0 ${
                            isDeleted ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2'
                        }`}
                    >
                        {!isDeleted ? (
                            <>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                        setOpenEdit(true);
                                    }}
                                    className="w-full h-8 sm:h-9 px-2 has-[>svg]:px-2 sm:px-2.5 sm:has-[>svg]:px-2.5 gap-1 sm:gap-1.5 rounded-xl text-xs font-medium border-border/80 hover:bg-muted cursor-pointer"
                                >
                                    <Edit3 className="hidden sm:block h-3.5 w-3.5 shrink-0" />
                                    <span>{t('adminCatalog.common.edit')}</span>
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                        setOpenConfirmBoxDelete(true);
                                    }}
                                    className="w-full h-8 sm:h-9 px-2 has-[>svg]:px-2 sm:px-2.5 sm:has-[>svg]:px-2.5 gap-1 sm:gap-1.5 rounded-xl text-xs font-medium border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                >
                                    <Trash2 className="hidden sm:block h-3.5 w-3.5 shrink-0" />
                                    <span>{t('adminCatalog.common.delete')}</span>
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={handleRestoreProduct}
                                    className="w-full h-8 sm:h-9 px-2 has-[>svg]:px-2 sm:px-2.5 sm:has-[>svg]:px-2.5 gap-1 sm:gap-1.5 rounded-xl text-xs font-medium border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                                    title={t('adminCatalog.common.restore')}
                                >
                                    <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                                    <span>{t('adminCatalog.common.restore')}</span>
                                </Button>
                                <Button
                                    size="sm"
                                    variant="destructive"
                                    onClick={() => {
                                        setOpenConfirmBoxHardDelete(true);
                                    }}
                                    className="w-full h-8 sm:h-9 px-2 has-[>svg]:px-2 sm:px-2.5 sm:has-[>svg]:px-2.5 gap-1 sm:gap-1.5 rounded-xl text-xs font-medium shadow-xs cursor-pointer"
                                    title={t('adminCatalog.common.hardDeleteTitle')}
                                >
                                    <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                                    <span>{t('adminCatalog.common.hardDelete')}</span>
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            </CardContent>

            {openEdit && (
                <EditProductAdmin
                    close={() => setOpenEdit(false)}
                    fetchProduct={fetchProduct}
                    data={data}
                />
            )}

            {openConfirmBoxDelete && (
                <ConfirmBox
                    close={() => setOpenConfirmBoxDelete(false)}
                    cancel={() => setOpenConfirmBoxDelete(false)}
                    confirm={handleDeleteProduct}
                    title={t('adminCatalog.product.deleteConfirmTitle')}
                    message={t('adminCatalog.product.deleteConfirmMessage')}
                    cancelText={t('adminCatalog.common.cancelAction')}
                    confirmText={t('adminCatalog.product.softDeleteConfirm')}
                />
            )}

            {openConfirmBoxHardDelete && (
                <ConfirmBox
                    close={() => setOpenConfirmBoxHardDelete(false)}
                    cancel={() => setOpenConfirmBoxHardDelete(false)}
                    confirm={handleHardDeleteProduct}
                    title={t('adminCatalog.product.hardDeleteTitle')}
                    message={t('adminCatalog.product.hardDeleteMessage')}
                    cancelText={t('adminCatalog.common.cancelAction')}
                    confirmText={t('adminCatalog.product.hardDeleteConfirm')}
                />
            )}

            {imageURL && (
                <ViewImage url={imageURL} close={() => setImageURL('')} />
            )}
        </Card>
    );
};

export default ProductManagementCart;
