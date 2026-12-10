'use client';

import { useState, useEffect, useMemo } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
    ChevronDown,
    ChevronUp,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    Search,
    Filter,
    Group,
    X,
    Plus,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogTrigger,
} from '@/components/ui/dialog';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { useLanguage } from '@/context/LanguageContext';

// Tipos de datos que la tabla puede detectar
type DataType =
    | 'string'
    | 'number'
    | 'date'
    | 'boolean'
    | 'array'
    | 'object'
    | 'unknown';

// Interfaz para la configuración de columnas
interface ColumnConfig {
    key: string;
    label: string;
    type?: DataType;
    format?: (value: any, row?: Record<string, any>) => any;
    sortable?: boolean;
    width?: string;
    headerClassName?: string;
    cellClassName?: string;
}

// Propiedades del componente DynamicTable
interface DynamicTableProps {
    data: Record<string, any>[];
    columns?: ColumnConfig[];
    pageSize?: number;
    searchable?: boolean;
    searchPlaceholder?: string;
    sortable?: boolean;
    filterable?: boolean;
    groupable?: boolean;
    fixedLayout?: boolean;
    tableClassName?: string;
}

interface FilterRule {
    field: string;
    operator: string;
    value: string;
}

interface FilterState {
    logicOperator: 'AND' | 'OR';
    rules: FilterRule[];
}

export default function DynamicTable({
    data = [],
    columns,
    pageSize = 10,
    searchable = true,
    searchPlaceholder,
    sortable = true,
    filterable = true,
    groupable = true,
    fixedLayout = false,
    tableClassName = '',
}: DynamicTableProps) {
    const { t, language } = useLanguage();
    const resolvedSearchPlaceholder = searchPlaceholder || t('dynamicTable.searchPlaceholder');
    // Estado para la tabla
    const [currentPage, setCurrentPage] = useState(1);
    const [searchQuery, setSearchQuery] = useState('');
    const [sortConfig, setSortConfig] = useState<{
        key: string;
        direction: 'asc' | 'desc';
    } | null>(null);
    const [filterState, setFilterState] = useState<FilterState>({
        logicOperator: 'AND',
        rules: [],
    });
    const [activeFilters, setActiveFilters] = useState<FilterState>({
        logicOperator: 'AND',
        rules: [],
    });
    const [groupByField, setGroupByField] = useState<string | null>(null);
    const [appliedTags, setAppliedTags] = useState<string[]>([]);
    const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
    const [pageSizeOptions] = useState([5, 10, 20, 50, 100]);
    const [currentPageSize, setCurrentPageSize] = useState(pageSize);

    // Detectar automáticamente las columnas si no se proporcionan
    const autoDetectedColumns = useMemo(() => {
        if (columns) return columns;

        if (data.length === 0) return [];

        // Extraer todas las claves únicas de los datos
        const keys = Array.from(
            new Set(data.flatMap((item) => Object.keys(item)))
        );

        return keys.map((key) => {
            // Detectar el tipo de datos para esta columna
            const type = detectDataType(
                data.find((item) => item[key] !== undefined)?.[key]
            );

            return {
                key,
                label:
                    key.charAt(0).toUpperCase() +
                    key.replace(/([A-Z])/g, ' $1').slice(1),
                type,
                sortable: type !== 'object' && type !== 'unknown',
            };
        });
    }, [data, columns]);

    // Función para detectar el tipo de datos
    function detectDataType(value: any): DataType {
        if (value === null || value === undefined) return 'unknown';

        if (Array.isArray(value)) return 'array';

        if (value instanceof Date) return 'date';

        const type = typeof value;

        if (type === 'string') {
            // Intentar detectar si es una fecha
            const datePattern =
                /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?)?$/;
            if (datePattern.test(value) && !isNaN(Date.parse(value))) {
                return 'date';
            }
            return 'string';
        }

        if (type === 'number') return 'number';
        if (type === 'boolean') return 'boolean';
        if (type === 'object') return 'object';

        return 'unknown';
    }

    // Función para aplicar filtros
    const applyFilter = () => {
        setActiveFilters(filterState);

        // Extraer tags para mostrar los filtros aplicados
        const tags = filterState.rules.map(
            (rule) => `${rule.field} ${rule.operator} ${rule.value}`
        );
        setAppliedTags(tags);
    };

    // Función para eliminar un filtro específico
    const removeFilter = (index: number) => {
        const newRules = [...filterState.rules];
        newRules.splice(index, 1);
        const newFilterState = { ...filterState, rules: newRules };
        setFilterState(newFilterState);
        setActiveFilters(newFilterState);

        const newTags = [...appliedTags];
        newTags.splice(index, 1);
        setAppliedTags(newTags);
    };

    // Función para añadir una nueva regla de filtro
    const addFilterRule = () => {
        if (autoDetectedColumns.length === 0) return;

        setFilterState((prev) => ({
            ...prev,
            rules: [
                ...prev.rules,
                {
                    field: autoDetectedColumns[0].key,
                    operator: '=',
                    value: '',
                },
            ],
        }));
    };

    // Función para actualizar una regla de filtro
    const updateFilterRule = (index: number, field: string, value: any) => {
        const newRules = [...filterState.rules];
        newRules[index] = { ...newRules[index], [field]: value };
        setFilterState({ ...filterState, rules: newRules });
    };

    // Función para obtener operadores según el tipo de dato
    const getOperatorsForType = (type: DataType) => {
        switch (type) {
            case 'number':
            case 'date':
                return [
                    { value: '=', label: '=' },
                    { value: '!=', label: '!=' },
                    { value: '>', label: '>' },
                    { value: '<', label: '<' },
                    { value: '>=', label: '>=' },
                    { value: '<=', label: '<=' },
                ];
            case 'string':
                return [
                    { value: '=', label: '=' },
                    { value: '!=', label: '!=' },
                    { value: 'contains', label: t('dynamicTable.opContains') },
                    { value: 'startsWith', label: t('dynamicTable.opStartsWith') },
                    { value: 'endsWith', label: t('dynamicTable.opEndsWith') },
                ];
            case 'boolean':
                return [
                    { value: '=', label: '=' },
                    { value: '!=', label: '!=' },
                ];
            default:
                return [
                    { value: '=', label: '=' },
                    { value: '!=', label: '!=' },
                ];
        }
    };

    // Función para evaluar si un valor cumple con una regla de filtro
    const evaluateFilterRule = (
        value: any,
        rule: FilterRule,
        type: DataType
    ) => {
        if (value === null || value === undefined) return false;

        const strValue = String(value).toLowerCase();
        const filterValue = rule.value.toLowerCase();

        switch (rule.operator) {
            case '=':
                if (type === 'boolean') {
                    return (
                        (value === true && filterValue === 'true') ||
                        (value === false && filterValue === 'false')
                    );
                }
                return type === 'string'
                    ? strValue === filterValue
                    : value == rule.value;
            case '!=':
                if (type === 'boolean') {
                    return (
                        (value === true && filterValue !== 'true') ||
                        (value === false && filterValue !== 'false')
                    );
                }
                return type === 'string'
                    ? strValue !== filterValue
                    : value != rule.value;
            case '>':
                return type === 'date'
                    ? new Date(value) > new Date(rule.value)
                    : Number(value) > Number(rule.value);
            case '<':
                return type === 'date'
                    ? new Date(value) < new Date(rule.value)
                    : Number(value) < Number(rule.value);
            case '>=':
                return type === 'date'
                    ? new Date(value) >= new Date(rule.value)
                    : Number(value) >= Number(rule.value);
            case '<=':
                return type === 'date'
                    ? new Date(value) <= new Date(rule.value)
                    : Number(value) <= Number(rule.value);
            case 'contains':
                return strValue.includes(filterValue);
            case 'startsWith':
                return strValue.startsWith(filterValue);
            case 'endsWith':
                return strValue.endsWith(filterValue);
            default:
                return false;
        }
    };

    // Formatear el valor según su tipo
    function formatValue(value: any, type: DataType): string {
        if (value === null || value === undefined) return '';

        switch (type) {
            case 'date':
                const date = value instanceof Date ? value : new Date(value);
                return isNaN(date.getTime())
                    ? String(value)
                    : date.toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN');
            case 'array':
                return Array.isArray(value) ? value.join(', ') : String(value);
            case 'object':
                return JSON.stringify(value);
            default:
                return String(value);
        }
    }

    // Filtrar datos según la búsqueda y filtros avanzados
    const filteredData = useMemo(() => {
        let result = data;

        // Aplicar búsqueda global trên tất cả các cột hiển thị
        if (searchQuery.trim()) {
            const query = searchQuery.trim().toLowerCase();
            result = result.filter((row) =>
                autoDetectedColumns.some((col) => {
                    const value = row[col.key];
                    if (value !== null && value !== undefined && typeof value !== 'object') {
                        return String(value).toLowerCase().includes(query);
                    }
                    return false;
                })
            );
        }

        // Aplicar filtros avanzados
        if (activeFilters.rules.length > 0) {
            result = result.filter((row) => {
                const results = activeFilters.rules.map((rule) => {
                    const column = autoDetectedColumns.find(
                        (col) => col.key === rule.field
                    );
                    if (!column) return false;

                    const value = row[rule.field];
                    const type = column.type || detectDataType(value);

                    return evaluateFilterRule(value, rule, type);
                });

                return activeFilters.logicOperator === 'AND'
                    ? results.every(Boolean)
                    : results.some(Boolean);
            });
        }

        return result;
    }, [data, searchQuery, activeFilters, autoDetectedColumns]);

    // Ordenar datos y aplicar agrupación
    const sortedAndGroupedData = useMemo(() => {
        let result = [...filteredData];

        // Aplicar ordenamiento
        if (sortConfig) {
            result.sort((a, b) => {
                const aValue = a[sortConfig.key];
                const bValue = b[sortConfig.key];

                // Manejar valores nulos o indefinidos
                if (aValue === undefined || aValue === null)
                    return sortConfig.direction === 'asc' ? -1 : 1;
                if (bValue === undefined || bValue === null)
                    return sortConfig.direction === 'asc' ? 1 : -1;

                // Ordenar según el tipo de datos
                const columnType =
                    autoDetectedColumns.find(
                        (col) => col.key === sortConfig.key
                    )?.type || 'string';

                if (columnType === 'date') {
                    const dateA =
                        aValue instanceof Date ? aValue : new Date(aValue);
                    const dateB =
                        bValue instanceof Date ? bValue : new Date(bValue);
                    return sortConfig.direction === 'asc'
                        ? dateA.getTime() - dateB.getTime()
                        : dateB.getTime() - dateA.getTime();
                }

                if (columnType === 'number') {
                    return sortConfig.direction === 'asc'
                        ? Number(aValue) - Number(bValue)
                        : Number(bValue) - Number(aValue);
                }

                // Ordenamiento por defecto (string)
                const strA = String(aValue).toLowerCase();
                const strB = String(bValue).toLowerCase();

                if (sortConfig.direction === 'asc') {
                    return strA.localeCompare(strB);
                } else {
                    return strB.localeCompare(strA);
                }
            });
        }

        // Aplicar agrupación si está activa
        if (groupByField) {
            const groups: Record<string, any[]> = {};
            result.forEach((item) => {
                const groupValue = item[groupByField];
                const groupKey =
                    groupValue === null || groupValue === undefined
                        ? t('dynamicTable.noValue')
                        : String(groupValue);
                if (!groups[groupKey]) {
                    groups[groupKey] = [];
                }
                groups[groupKey].push(item);
            });
            result = Object.entries(groups).map(([groupKey, items]) => ({
                __isGroupRow: true,
                __groupKey: groupKey,
                __groupField: groupByField,
                __itemCount: items.length,
                __items: items,
            }));
        }

        return result;
    }, [filteredData, sortConfig, groupByField, autoDetectedColumns]);

    // Paginación
    const totalPages = Math.ceil(sortedAndGroupedData.length / currentPageSize);
    const paginatedData = useMemo(() => {
        const startIndex = (currentPage - 1) * currentPageSize;
        return sortedAndGroupedData.slice(
            startIndex,
            startIndex + currentPageSize
        );
    }, [sortedAndGroupedData, currentPage, currentPageSize]);

    // Manejar el cambio de página
    const handlePageChange = (page: number) => {
        setCurrentPage(Math.max(1, Math.min(page, totalPages)));
    };

    // Manejar el ordenamiento
    const handleSort = (key: string) => {
        if (!sortable) return;

        const column = autoDetectedColumns.find((col) => col.key === key);
        if (!column?.sortable) return;

        setSortConfig((current) => {
            if (current?.key === key) {
                return current.direction === 'asc'
                    ? { key, direction: 'desc' }
                    : null;
            }
            return { key, direction: 'asc' };
        });
    };

    // Renderizar el valor de la celda según su tipo
    const renderCellValue = (row: any, columnKey: string, type: DataType) => {
        // Si es una fila de grupo y es la columna agrupada
        if (row.__isGroupRow && columnKey === row.__groupField) {
            return (
                <div className="font-medium">
                    {t('dynamicTable.groupRowLabel', { key: row.__groupKey, count: row.__itemCount })}
                </div>
            );
        }

        // Si es una fila de grupo pero no es la columna agrupada
        if (row.__isGroupRow) {
            return null;
        }

        const value = row[columnKey];
        if (value === null || value === undefined) return null;

        switch (type) {
            case 'boolean':
                return (
                    <Badge variant={value ? 'default' : 'outline'}>
                        {value ? t('dynamicTable.boolYes') : t('dynamicTable.boolNo')}
                    </Badge>
                );
            case 'array':
                if (!Array.isArray(value)) return formatValue(value, type);
                return (
                    <div className="flex flex-wrap gap-1">
                        {value.slice(0, 3).map((item, i) => (
                            <Badge
                                key={i}
                                variant="outline"
                                className="text-xs"
                            >
                                {String(item)}
                            </Badge>
                        ))}
                        {value.length > 3 && (
                            <Badge variant="outline" className="text-xs">
                                +{value.length - 3}
                            </Badge>
                        )}
                    </div>
                );
            case 'date':
                const date = value instanceof Date ? value : new Date(value);
                return isNaN(date.getTime())
                    ? String(value)
                    : date.toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN');
            default:
                return formatValue(value, type);
        }
    };

    // Actualizar la página actual si cambia el total de páginas
    useEffect(() => {
        const newTotalPages = Math.ceil(
            sortedAndGroupedData.length / currentPageSize
        );
        if (currentPage > newTotalPages) {
            setCurrentPage(Math.max(1, newTotalPages));
        }
    }, [sortedAndGroupedData, currentPageSize, currentPage]);

    return (
        <div className="w-full min-w-0 space-y-3">
            {/* Thanh công cụ tìm kiếm và bộ lọc */}
            {(searchable || filterable || groupable) && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                    {/* Barra de búsqueda */}
                    {searchable && (
                        <div className="relative w-full sm:max-w-md group">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground transition-colors group-focus-within:text-primary pointer-events-none" />
                            <Input
                                type="text"
                                placeholder={resolvedSearchPlaceholder}
                                className="pl-10 pr-9 h-10 w-full rounded-xl bg-card border-border/80 hover:border-border focus:border-primary/50 focus:ring-2 focus:ring-primary/20 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/60 shadow-xs transition-all"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                                    title={t('dynamicTable.clearSearch')}
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>
                    )}

                    {/* Botones de filtro và nhóm */}
                    {(filterable || groupable) && (
                        <div className="flex flex-wrap items-center gap-2">
                            {filterable && (
                    <Dialog>
                        <DialogTrigger asChild>
                            <Button variant="outline" size="sm">
                                <Filter className="h-4 w-4 mr-2" />
                                {t('dynamicTable.filterBtn')}
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-[600px]">
                            <DialogHeader>
                                <DialogTitle>{t('dynamicTable.advancedFilterTitle')}</DialogTitle>
                            </DialogHeader>

                            <div className="py-4 space-y-4">
                                {/* Selector de operador lógico */}
                                <div className="flex gap-2">
                                    <Button
                                        variant={
                                            filterState.logicOperator === 'AND'
                                                ? 'default'
                                                : 'outline'
                                        }
                                        size="sm"
                                        onClick={() =>
                                            setFilterState({
                                                ...filterState,
                                                logicOperator: 'AND',
                                            })
                                        }
                                    >
                                        {t('dynamicTable.andOperator')}
                                    </Button>
                                    <Button
                                        variant={
                                            filterState.logicOperator === 'OR'
                                                ? 'default'
                                                : 'outline'
                                        }
                                        size="sm"
                                        onClick={() =>
                                            setFilterState({
                                                ...filterState,
                                                logicOperator: 'OR',
                                            })
                                        }
                                    >
                                        {t('dynamicTable.orOperator')}
                                    </Button>

                                    <div className="ml-auto">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={addFilterRule}
                                        >
                                            <Plus className="h-4 w-4 mr-1" />{' '}
                                            {t('dynamicTable.addCondition')}
                                        </Button>
                                    </div>
                                </div>

                                {/* Reglas de filtro */}
                                <div className="space-y-3">
                                    {filterState.rules.map((rule, index) => {
                                        const column = autoDetectedColumns.find(
                                            (col) => col.key === rule.field
                                        );
                                        const dataType =
                                            column?.type || 'string';
                                        const operators =
                                            getOperatorsForType(dataType);

                                        return (
                                            <div
                                                key={index}
                                                className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                                            >
                                                {/* Selector de campo */}
                                                <Select
                                                    value={rule.field}
                                                    onValueChange={(value) =>
                                                        updateFilterRule(
                                                            index,
                                                            'field',
                                                            value
                                                        )
                                                    }
                                                >
                                                    <SelectTrigger className="w-full sm:w-[180px]">
                                                        <SelectValue placeholder={t('dynamicTable.selectField')} />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {autoDetectedColumns.map(
                                                            (column) => (
                                                                <SelectItem
                                                                    key={
                                                                        column.key
                                                                    }
                                                                    value={
                                                                        column.key
                                                                    }
                                                                >
                                                                    {
                                                                        column.label
                                                                    }
                                                                </SelectItem>
                                                            )
                                                        )}
                                                    </SelectContent>
                                                </Select>

                                                {/* Selector de operador */}
                                                <Select
                                                    value={rule.operator}
                                                    onValueChange={(value) =>
                                                        updateFilterRule(
                                                            index,
                                                            'operator',
                                                            value
                                                        )
                                                    }
                                                >
                                                    <SelectTrigger className="w-[130px] sm:w-[150px] shrink-0">
                                                        <SelectValue placeholder={t('dynamicTable.operatorPlaceholder')} />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {operators.map((op) => (
                                                            <SelectItem
                                                                key={op.value}
                                                                value={op.value}
                                                            >
                                                                {op.label}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>

                                                {/* Input de valor */}
                                                <Input
                                                    value={rule.value}
                                                    onChange={(e) =>
                                                        updateFilterRule(
                                                            index,
                                                            'value',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="flex-1 min-w-[110px]"
                                                    placeholder={t('dynamicTable.valuePlaceholder')}
                                                />

                                                {/* Botón para eliminar regla */}
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="hover:opacity-70 cursor-pointer"
                                                    onClick={() => {
                                                        const newRules = [
                                                            ...filterState.rules,
                                                        ];
                                                        newRules.splice(
                                                            index,
                                                            1
                                                        );
                                                        setFilterState({
                                                            ...filterState,
                                                            rules: newRules,
                                                        });
                                                    }}
                                                >
                                                    <X className="h-4 w-4 hover:opacity-70 cursor-pointer" />
                                                </Button>
                                            </div>
                                        );
                                    })}

                                    {filterState.rules.length === 0 && (
                                        <div className="text-center text-muted-foreground py-4">
                                            {t('dynamicTable.noConditions')}
                                        </div>
                                    )}
                                </div>
                            </div>

                            <DialogFooter>
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setFilterState({
                                            logicOperator: 'AND',
                                            rules: [],
                                        });
                                        setActiveFilters({
                                            logicOperator: 'AND',
                                            rules: [],
                                        });
                                        setAppliedTags([]);
                                    }}
                                >
                                    {t('dynamicTable.clearFilter')}
                                </Button>
                                <Button onClick={applyFilter}>{t('dynamicTable.applyFilter')}</Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                )}

                {groupable && (
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button variant="outline" size="sm">
                                <Group className="h-4 w-4 mr-2" />
                                {t('dynamicTable.groupByBtn')}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[200px] p-0" align="start">
                            <div className="p-2">
                                <div className="space-y-2">
                                    {autoDetectedColumns.map((column) => (
                                        <Button
                                            key={column.key}
                                            variant={
                                                groupByField === column.key
                                                    ? 'default'
                                                    : 'ghost'
                                            }
                                            size="sm"
                                            className="w-full justify-start"
                                            onClick={() =>
                                                setGroupByField(
                                                    groupByField === column.key
                                                        ? null
                                                        : column.key
                                                )
                                            }
                                        >
                                            {column.label}
                                        </Button>
                                    ))}

                                    {groupByField && (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="w-full mt-2"
                                            onClick={() =>
                                                setGroupByField(null)
                                            }
                                        >
                                            {t('dynamicTable.clearGroup')}
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </PopoverContent>
                    </Popover>
                )}
                        </div>
                    )}
                </div>
            )}

            {/* Active filter and group tags */}
            {(appliedTags.length > 0 || groupByField) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {appliedTags.map((tag, index) => (
                        <Badge
                            key={index}
                            variant="secondary"
                            className="flex items-center gap-1 text-xs py-1 px-2.5 bg-muted/80 hover:bg-muted"
                        >
                            <Filter className="h-3 w-3 text-muted-foreground" />
                            <span>{tag}</span>
                            <X
                                className="h-3 w-3 cursor-pointer text-muted-foreground hover:text-foreground transition-colors ml-0.5"
                                onClick={() => removeFilter(index)}
                            />
                        </Badge>
                    ))}
                    {groupByField && (
                        <Badge
                            variant="secondary"
                            className="flex items-center gap-1 text-xs py-1 px-2.5 bg-primary/10 text-primary border-primary/20"
                        >
                            <Group className="h-3 w-3" />
                            <span>
                                {t('dynamicTable.groupByPrefix')}{' '}
                                {autoDetectedColumns.find((c) => c.key === groupByField)?.label || groupByField}
                            </span>
                            <X
                                className="h-3 w-3 cursor-pointer text-primary hover:opacity-75 transition-opacity ml-0.5"
                                onClick={() => setGroupByField(null)}
                            />
                        </Badge>
                    )}
                </div>
            )}

            {/* Table */}
            <div className="rounded-xl border border-border/80 overflow-x-auto w-full min-w-0 shadow-xs">
                <Table
                    className={`bg-background/50 min-w-full ${
                        fixedLayout ? 'table-fixed' : ''
                    } ${tableClassName}`.trim()}
                >
                    {autoDetectedColumns.some((col) => Boolean(col.width)) && (
                        <colgroup>
                            {autoDetectedColumns.map((column) => (
                                <col
                                    key={column.key}
                                    style={
                                        column.width
                                            ? { width: column.width }
                                            : undefined
                                    }
                                />
                            ))}
                        </colgroup>
                    )}
                    <TableHeader>
                        <TableRow>
                            {autoDetectedColumns.map((column) => (
                                <TableHead
                                    key={column.key}
                                    className={`${
                                        column.sortable && sortable
                                            ? 'cursor-pointer select-none'
                                            : ''
                                    } ${column.headerClassName || ''}`.trim()}
                                    onClick={() =>
                                        column.sortable &&
                                        sortable &&
                                        handleSort(column.key)
                                    }
                                >
                                    <div className="flex items-center space-x-1">
                                        <span>{column.label}</span>
                                        {sortable &&
                                            column.sortable &&
                                            sortConfig?.key === column.key &&
                                            (sortConfig.direction === 'asc' ? (
                                                <ChevronUp className="h-4 w-4" />
                                            ) : (
                                                <ChevronDown className="h-4 w-4" />
                                            ))}
                                        {groupByField === column.key && (
                                            <Badge
                                                variant="outline"
                                                className="ml-2 h-5 px-1.5"
                                            >
                                                {t('dynamicTable.groupBadge')}
                                            </Badge>
                                        )}
                                    </div>
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {paginatedData.length === 0 ? (
                            <TableRow>
                                <TableCell
                                    colSpan={Math.max(autoDetectedColumns.length, 1)}
                                    className="h-24 text-center text-muted-foreground text-sm"
                                >
                                    {t('dynamicTable.noMatchingData')}
                                </TableCell>
                            </TableRow>
                        ) : paginatedData.map((row, rowIndex) =>
                            row.__isGroupRow ? (
                                <TableRow
                                    key={`group-${rowIndex}`}
                                    className="bg-muted"
                                >
                                    <TableCell
                                        colSpan={autoDetectedColumns.length}
                                    >
                                        <Collapsible
                                            open={expandedGroups.includes(
                                                row.__groupKey
                                            )}
                                            onOpenChange={(isOpen) => {
                                                setExpandedGroups((prev) =>
                                                    isOpen
                                                        ? [
                                                              ...prev,
                                                              row.__groupKey,
                                                          ]
                                                        : prev.filter(
                                                              (key) =>
                                                                  key !==
                                                                  row.__groupKey
                                                          )
                                                );
                                            }}
                                        >
                                            <CollapsibleTrigger className="flex items-center w-full">
                                                <ChevronRight
                                                    className={`h-4 w-4 mr-2 transition-transform ${
                                                        expandedGroups.includes(
                                                            row.__groupKey
                                                        )
                                                            ? 'transform rotate-90'
                                                            : ''
                                                    }`}
                                                />
                                                <span className="font-medium">
                                                    {t('dynamicTable.groupItemsLabel', {
                                                        field: row.__groupField,
                                                        key: row.__groupKey,
                                                        count: row.__itemCount,
                                                    })}
                                                </span>
                                            </CollapsibleTrigger>
                                            <CollapsibleContent>
                                                <div className="mt-2">
                                                    <Table>
                                                        <TableBody>
                                                            {row.__items.map(
                                                                (
                                                                    item,
                                                                    itemIndex
                                                                ) => (
                                                                    <TableRow
                                                                        key={`${rowIndex}-${itemIndex}`}
                                                                    >
                                                                        {autoDetectedColumns.map(
                                                                            (
                                                                                column
                                                                            ) => {
                                                                                const type =
                                                                                    column.type ||
                                                                                    detectDataType(
                                                                                        item[
                                                                                            column
                                                                                                .key
                                                                                        ]
                                                                                    );
                                                                                return (
                                                                                    <TableCell
                                                                                        key={`${rowIndex}-${itemIndex}-${column.key}`}
                                                                                    >
                                                                                        {column.format
                                                                                            ? column.format(
                                                                                                  item[
                                                                                                      column
                                                                                                          .key
                                                                                                  ],
                                                                                                  row
                                                                                              )
                                                                                            : renderCellValue(
                                                                                                  item,
                                                                                                  column.key,
                                                                                                  type
                                                                                              )}
                                                                                    </TableCell>
                                                                                );
                                                                            }
                                                                        )}
                                                                    </TableRow>
                                                                )
                                                            )}
                                                        </TableBody>
                                                    </Table>
                                                </div>
                                            </CollapsibleContent>
                                        </Collapsible>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                <TableRow key={rowIndex}>
                                    {autoDetectedColumns.map((column) => {
                                        const type =
                                            column.type ||
                                            detectDataType(row[column.key]);
                                        return (
                                            <TableCell
                                                key={`${rowIndex}-${column.key}`}
                                                className={column.cellClassName || ''}
                                            >
                                                {column.format
                                                    ? column.format(
                                                          row[column.key],
                                                          row
                                                      )
                                                    : renderCellValue(
                                                          row,
                                                          column.key,
                                                          type
                                                      )}
                                            </TableCell>
                                        );
                                    })}
                                </TableRow>
                            )
                        )}
                    </TableBody>
                </Table>
            </div>

            {/* Paginación */}
            {totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 liquid-glass p-3 rounded-xl border border-border/60">
                    <div className="flex flex-wrap items-center justify-between w-full sm:w-auto gap-2 text-xs sm:text-sm">
                        <div className="flex items-center space-x-2">
                            <span className="text-muted-foreground">{t('dynamicTable.showPrefix')}</span>
                            <Select
                                value={currentPageSize.toString()}
                                onValueChange={(value) => {
                                    const newPageSize = Number.parseInt(value);
                                    setCurrentPageSize(newPageSize);
                                    setCurrentPage(1);
                                }}
                            >
                                <SelectTrigger className="w-auto min-w-[72px] h-8 px-2.5 gap-1.5 text-xs font-semibold tabular-nums bg-background">
                                    <SelectValue placeholder={currentPageSize} />
                                </SelectTrigger>
                                <SelectContent>
                                    {pageSizeOptions.map((size) => (
                                        <SelectItem
                                            key={size}
                                            value={size.toString()}
                                        >
                                            {size}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <span className="text-muted-foreground">{t('dynamicTable.perPage')}</span>
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums ml-auto sm:ml-2">
                            {(currentPage - 1) * currentPageSize + 1} -{' '}
                            {Math.min(
                                currentPage * currentPageSize,
                                sortedAndGroupedData.length
                            )}{' '}
                            / {sortedAndGroupedData.length} {t('dynamicTable.resultsSuffix')}
                        </div>
                    </div>
                    <div className="flex items-center justify-center space-x-1.5 w-full sm:w-auto">
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 cursor-pointer"
                            onClick={() => handlePageChange(1)}
                            disabled={currentPage === 1}
                            title={t('dynamicTable.firstPage')}
                        >
                            <ChevronsLeft className="h-4 w-4" />
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 cursor-pointer"
                            onClick={() => handlePageChange(currentPage - 1)}
                            disabled={currentPage === 1}
                            title={t('dynamicTable.prevPage')}
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </Button>

                        <div className="flex items-center gap-1">
                            <Select
                                value={currentPage.toString()}
                                onValueChange={(value) =>
                                    handlePageChange(Number.parseInt(value))
                                }
                            >
                                <SelectTrigger className="w-auto min-w-[60px] h-8 px-2.5 gap-1.5 text-xs font-semibold tabular-nums bg-background">
                                    <SelectValue placeholder={currentPage} />
                                </SelectTrigger>
                                <SelectContent>
                                    {Array.from({ length: totalPages }, (_, i) => (
                                        <SelectItem
                                            key={i + 1}
                                            value={(i + 1).toString()}
                                        >
                                            {i + 1}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <span className="text-xs text-muted-foreground px-1 tabular-nums whitespace-nowrap">
                                / {totalPages}
                            </span>
                        </div>

                        <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 cursor-pointer"
                            onClick={() => handlePageChange(currentPage + 1)}
                            disabled={currentPage === totalPages}
                            title={t('dynamicTable.nextPage')}
                        >
                            <ChevronRight className="h-4 w-4" />
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 cursor-pointer"
                            onClick={() => handlePageChange(totalPages)}
                            disabled={currentPage === totalPages}
                            title={t('dynamicTable.lastPage')}
                        >
                            <ChevronsRight className="h-4 w-4" />
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
