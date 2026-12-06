import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSelector } from 'react-redux';
import {
    Users,
    UserPlus,
    IdCard,
    Search,
    RefreshCw,
    Mail,
    Phone,
    Calendar,
    Edit3,
    UserMinus,
    UserX,
    CheckCircle,
    Clock,
    PauseCircle,
    KeyRound,
    Sparkles,
    Copy,
    ShieldCheck,
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import AxiosToastError from '../utils/AxiosToastError';
import toast from 'react-hot-toast';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { format } from 'date-fns';
import defaultAvatar from '@/assets/defaultAvatar.png';

const STAFF_ROLES = [
    {
        value: 'WAITER',
        label: 'Nhân viên phục vụ',
        shortLabel: 'Phục vụ',
        defaultPosition: 'Phục vụ bàn',
        positions: [
            'Tổ trưởng phục vụ',
            'Phục vụ bàn',
            'Lễ tân đón khách',
            'Nhân viên chạy bàn',
        ],
        badgeClass:
            'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
        icon: '💁',
    },
    {
        value: 'CHEF',
        label: 'Đầu bếp',
        shortLabel: 'Đầu bếp',
        defaultPosition: 'Đầu bếp chính',
        positions: [
            'Bếp trưởng',
            'Bếp phó',
            'Đầu bếp chính',
            'Phụ bếp',
            'Nhân viên sơ chế',
        ],
        badgeClass:
            'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
        icon: '👨‍🍳',
    },
    {
        value: 'CASHIER',
        label: 'Thu ngân',
        shortLabel: 'Thu ngân',
        defaultPosition: 'Thu ngân',
        positions: [
            'Thu ngân chính',
            'Thu ngân',
            'Thu ngân ca sáng',
            'Thu ngân ca tối',
        ],
        badgeClass:
            'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
        icon: '💳',
    },
];

const getPositionsForRole = (roleValue, currentPosition = '') => {
    const roleMeta = STAFF_ROLES.find((r) => r.value === roleValue);
    const baseList = roleMeta ? [...roleMeta.positions] : ['Nhân viên'];
    if (
        currentPosition &&
        currentPosition.trim() !== '' &&
        !baseList.includes(currentPosition.trim())
    ) {
        baseList.unshift(currentPosition.trim());
    }
    return baseList;
};

const INITIAL_FORM = {
    name: '',
    email: '',
    mobile: '',
    password: '',
    role: 'WAITER',
    position: 'Phục vụ bàn',
    hireDate: new Date().toISOString().split('T')[0],
    address: '',
    employeeStatus: 'active',
};

const EmployeeManagementPage = () => {
    const user = useSelector((state) => state.user);
    const [employees, setEmployees] = useState([]);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    // Tabs & Filters
    const [activeTab, setActiveTab] = useState('all'); // 'all' | 'working' | 'inactive_group'
    const [filterRole, setFilterRole] = useState('ALL');
    const [filterStatus, setFilterStatus] = useState('ALL');
    const [searchTerm, setSearchTerm] = useState('');

    // Modals
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [selectedEmployee, setSelectedEmployee] = useState(null);
    const [formData, setFormData] = useState(INITIAL_FORM);

    // Created Credentials Confirmation Modal
    const [createdCredentials, setCreatedCredentials] = useState(null);

    // Mobile Quick Status Toggle Confirmation & Avatar Fallback
    const [statusToggleTarget, setStatusToggleTarget] = useState(null);
    const [togglingStatus, setTogglingStatus] = useState(false);
    const [failedAvatars, setFailedAvatars] = useState({});

    const getInitials = (name = '') => {
        const parts = String(name).trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return 'NV';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    };

    const validateEmail = (email) => {
        if (!email || typeof email !== 'string') return false;
        const trimmed = email.trim();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
        if (!emailRegex.test(trimmed)) return false;
        if (
            trimmed.includes('..') ||
            trimmed.startsWith('.') ||
            trimmed.endsWith('.') ||
            trimmed.split('@')[0].endsWith('.')
        ) {
            return false;
        }
        return true;
    };

    const validateMobile = (mobile) => {
        if (!mobile) return false;
        return /^0[1-9][0-9]{8}$/.test(String(mobile).trim());
    };

    const generateRandomPassword = () => {
        const randomNum = Math.floor(100000 + Math.random() * 900000);
        setFormData((prev) => ({
            ...prev,
            password: `Resto@${randomNum}`,
        }));
    };

    const fetchEmployees = useCallback(async () => {
        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.get_all_employees,
            });

            if (response.data.success) {
                setEmployees(response.data.data || []);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchEmployees();
    }, [fetchEmployees]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));
    };

    // When changing Role, automatically switch Position dropdown to valid default for that Role
    const handleRoleChange = (roleValue) => {
        const roleMeta = STAFF_ROLES.find((r) => r.value === roleValue);
        setFormData((prev) => {
            const nextPositions = roleMeta?.positions || [];
            const nextPosition = nextPositions.includes(prev.position)
                ? prev.position
                : roleMeta?.defaultPosition || nextPositions[0] || '';
            return {
                ...prev,
                role: roleValue,
                position: nextPosition,
            };
        });
    };

    const openAddModal = () => {
        setFormData({
            ...INITIAL_FORM,
            hireDate: new Date().toISOString().split('T')[0],
        });
        setIsAddModalOpen(true);
    };

    const handleCreateEmployee = async (e) => {
        e.preventDefault();

        if (!formData.name.trim()) {
            toast.error('Vui lòng nhập họ và tên nhân viên');
            return;
        }
        if (!validateEmail(formData.email)) {
            toast.error('Định dạng Email không hợp lệ');
            return;
        }
        if (!validateMobile(formData.mobile)) {
            toast.error(
                'Số điện thoại không hợp lệ (gồm 10 chữ số, bắt đầu bằng số 0)'
            );
            return;
        }
        if (formData.password && formData.password.trim().length < 6) {
            toast.error('Mật khẩu khởi tạo phải có ít nhất 6 ký tự');
            return;
        }

        try {
            setSubmitting(true);
            const response = await Axios({
                ...SummaryApi.create_employee,
                data: {
                    name: formData.name.trim(),
                    email: formData.email.trim(),
                    mobile: formData.mobile.trim(),
                    password: formData.password.trim(),
                    role: formData.role,
                    position: formData.position.trim(),
                    hireDate: formData.hireDate,
                    address: formData.address.trim(),
                },
            });

            if (response.data.success) {
                toast.success(response.data.message);
                setIsAddModalOpen(false);
                const createdData = response.data.data;
                setFormData((prev) => ({ ...prev, password: '' }));
                if (createdData?.initialCredentials) {
                    const { initialPassword, emailSent, email, ...restCreds } =
                        createdData.initialCredentials;
                    const isEmailSent = Boolean(emailSent);
                    setCreatedCredentials({
                        name: createdData.name,
                        employeeId: createdData.employeeId,
                        role: createdData.role,
                        email: email || createdData.email,
                        emailSent: isEmailSent,
                        ...restCreds,
                        // Never keep temporary password in state once emailed successfully
                        ...(!isEmailSent && initialPassword ? { initialPassword } : {}),
                    });
                }
                fetchEmployees();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setSubmitting(false);
        }
    };

    const openEditModal = (employee) => {
        const resolvedRole = STAFF_ROLES.some((r) => r.value === employee.role)
            ? employee.role
            : 'WAITER';
        const roleMeta = STAFF_ROLES.find((r) => r.value === resolvedRole);
        const resolvedPosition =
            employee.position && employee.position.trim() !== ''
                ? employee.position.trim()
                : roleMeta?.defaultPosition || 'Phục vụ bàn';

        setSelectedEmployee(employee);
        setFormData({
            name: employee.name || '',
            email: employee.email || '',
            mobile: employee.mobile || '',
            password: '',
            role: resolvedRole,
            position: resolvedPosition,
            hireDate: employee.hireDate
                ? new Date(employee.hireDate).toISOString().split('T')[0]
                : new Date().toISOString().split('T')[0],
            address: employee.address || '',
            employeeStatus: employee.employeeStatus || 'active',
        });
        setIsEditModalOpen(true);
    };

    const handleUpdateEmployee = async (e) => {
        e.preventDefault();
        if (!selectedEmployee) return;

        if (!formData.name.trim()) {
            toast.error('Họ tên nhân viên không được để trống');
            return;
        }
        if (!validateEmail(formData.email)) {
            toast.error('Định dạng Email không hợp lệ');
            return;
        }
        if (!validateMobile(formData.mobile)) {
            toast.error(
                'Vui lòng nhập số điện thoại hợp lệ (10 chữ số, bắt đầu bằng 0)'
            );
            return;
        }

        try {
            setSubmitting(true);
            const response = await Axios({
                ...SummaryApi.update_employee,
                url: SummaryApi.update_employee.url.replace(
                    ':id',
                    selectedEmployee._id
                ),
                data: {
                    name: formData.name.trim(),
                    email: formData.email.trim(),
                    mobile: formData.mobile.trim(),
                    role: formData.role,
                    position: formData.position.trim(),
                    hireDate: formData.hireDate,
                    address: formData.address.trim(),
                    employeeStatus: formData.employeeStatus,
                },
            });

            if (response.data.success) {
                toast.success(response.data.message);
                setIsEditModalOpen(false);
                setSelectedEmployee(null);
                fetchEmployees();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setSubmitting(false);
        }
    };

    const handleConfirmQuickStatusToggle = async () => {
        if (!statusToggleTarget) return;
        const isInactiveOrSuspended = ['inactive', 'suspended'].includes(
            statusToggleTarget.employeeStatus
        );
        const nextEmployeeStatus = isInactiveOrSuspended
            ? 'active'
            : 'suspended';
        const nextAccountStatus = isInactiveOrSuspended
            ? 'Active'
            : 'Suspended';

        try {
            setTogglingStatus(true);
            const response = await Axios({
                ...SummaryApi.update_employee,
                url: SummaryApi.update_employee.url.replace(
                    ':id',
                    statusToggleTarget._id
                ),
                data: {
                    employeeStatus: nextEmployeeStatus,
                    status: nextAccountStatus,
                },
            });

            if (response.data.success) {
                toast.success(
                    isInactiveOrSuspended
                        ? `Đã kích hoạt lại hồ sơ nhân viên ${statusToggleTarget.name}`
                        : `Đã chuyển nhân viên ${statusToggleTarget.name} sang trạng thái tạm ngưng`
                );
                setStatusToggleTarget(null);
                fetchEmployees();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setTogglingStatus(false);
        }
    };

    const stats = useMemo(() => {
        const total = employees.length;
        const active = employees.filter(
            (e) => !e.employeeStatus || e.employeeStatus === 'active'
        ).length;
        const paused = employees.filter((e) =>
            ['suspended', 'on_leave'].includes(e.employeeStatus)
        ).length;
        const resigned = employees.filter(
            (e) => e.employeeStatus === 'inactive'
        ).length;
        return { total, active, paused, resigned };
    }, [employees]);

    const filteredEmployees = useMemo(() => {
        let list = employees;

        if (activeTab === 'working') {
            list = list.filter(
                (emp) => !['inactive', 'suspended'].includes(emp.employeeStatus)
            );
        } else if (activeTab === 'inactive_group') {
            list = list.filter((emp) =>
                ['inactive', 'suspended'].includes(emp.employeeStatus)
            );
        }

        if (filterRole !== 'ALL') {
            list = list.filter((emp) => emp.role === filterRole);
        }

        if (filterStatus !== 'ALL') {
            list = list.filter(
                (emp) => (emp.employeeStatus || 'active') === filterStatus
            );
        }

        if (searchTerm.trim()) {
            const q = searchTerm.trim().toLowerCase();
            list = list.filter(
                (emp) =>
                    emp.name?.toLowerCase().includes(q) ||
                    emp.email?.toLowerCase().includes(q) ||
                    emp.mobile?.toLowerCase().includes(q) ||
                    emp.employeeId?.toLowerCase().includes(q) ||
                    emp.position?.toLowerCase().includes(q)
            );
        }

        return list;
    }, [employees, activeTab, filterRole, filterStatus, searchTerm]);

    const getRoleBadge = (role) => {
        const found = STAFF_ROLES.find((r) => r.value === role);
        if (!found) {
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                    🛡️ Quản lý
                </span>
            );
        }
        return (
            <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${found.badgeClass}`}
            >
                {found.icon} {found.shortLabel}
            </span>
        );
    };

    const getWorkStatusBadge = (statusValue) => {
        switch (statusValue) {
            case 'suspended':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                        <PauseCircle size={12} /> Tạm ngưng
                    </span>
                );
            case 'on_leave':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                        <Clock size={12} /> Nghỉ phép
                    </span>
                );
            case 'inactive':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                        <UserMinus size={12} /> Nghỉ việc
                    </span>
                );
            case 'active':
            default:
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        <CheckCircle size={12} /> Đang làm việc
                    </span>
                );
        }
    };

    const getMobileRolePill = (role) => {
        switch (role) {
            case 'WAITER':
                return (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary">
                        Phục vụ
                    </span>
                );
            case 'CHEF':
                return (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                        Đầu bếp
                    </span>
                );
            case 'CASHIER':
                return (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-orange-500/15 text-orange-700 dark:text-orange-300">
                        Thu ngân
                    </span>
                );
            default:
                return (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300">
                        Quản lý
                    </span>
                );
        }
    };

    const getMobileStatusPill = (statusValue) => {
        switch (statusValue) {
            case 'suspended':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/10 text-rose-700 dark:text-rose-300">
                        Tạm nghỉ
                    </span>
                );
            case 'on_leave':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/15 text-blue-700 dark:text-blue-300">
                        Nghỉ phép
                    </span>
                );
            case 'inactive':
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300">
                        Nghỉ việc
                    </span>
                );
            case 'active':
            default:
                return (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        Đang làm
                    </span>
                );
        }
    };

    const resetFilters = () => {
        setFilterRole('ALL');
        setFilterStatus('ALL');
        setSearchTerm('');
    };

    if (user?.role !== 'MANAGER') {
        return (
            <div className="w-full py-4">
                <Card>
                    <CardContent className="py-8 text-center">
                        <p className="text-destructive font-semibold">
                            Bạn không có quyền truy cập trang Quản lý hồ sơ nhân
                            viên
                        </p>
                    </CardContent>
                </Card>
            </div>
        );
    }

    const availablePositions = getPositionsForRole(
        formData.role,
        formData.position
    );

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header */}
            <Card className="p-4 sm:p-6 flex flex-row sm:flex-col lg:flex-row justify-between items-center sm:items-start lg:items-center gap-3 sm:gap-4 bg-card rounded-2xl sm:rounded-xl border border-border/80 shadow-xs">
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <IdCard className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground leading-tight">
                            <span className="sm:hidden">Quản lý nhân viên</span>
                            <span className="hidden sm:inline">
                                Quản lý hồ sơ nhân viên
                            </span>
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            <span className="sm:hidden">
                                Phân quyền phục vụ, đầu bếp và thu ngân.
                            </span>
                            <span className="hidden sm:inline">
                                Nắm bắt hồ sơ nhân sự nhà hàng, phân công vai
                                trò nhiệm vụ (Phục vụ, Đầu bếp, Thu ngân) và
                                quản lý trạng thái làm việc
                            </span>
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 sm:w-full lg:w-auto">
                    <Button
                        variant="outline"
                        onClick={fetchEmployees}
                        disabled={loading}
                        className="hidden sm:inline-flex h-10 px-3.5 items-center gap-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 ${
                                loading ? 'animate-spin text-primary' : ''
                            }`}
                        />
                        Làm mới
                    </Button>
                    <Button
                        onClick={openAddModal}
                        className="h-10 px-3.5 sm:px-4 has-[>svg]:px-3.5 sm:has-[>svg]:px-4 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 sm:gap-2 shrink-0 cursor-pointer"
                    >
                        <UserPlus className="w-4 h-4" />
                        <span className="sm:hidden">Thêm</span>
                        <span className="hidden sm:inline">Thêm nhân viên</span>
                    </Button>
                </div>
            </Card>

            {/* Quick Stats (Desktop / Tablet) */}
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                        <Users className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-foreground leading-tight">
                            {stats.total}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Tổng hồ sơ nhân viên
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 leading-tight">
                            {stats.active}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Đang làm việc
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                        <PauseCircle className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-amber-600 dark:text-amber-400 leading-tight">
                            {stats.paused}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Tạm ngưng / Nghỉ phép
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 shrink-0">
                        <UserMinus className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-rose-600 dark:text-rose-400 leading-tight">
                            {stats.resigned}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Đã nghỉ việc
                        </div>
                    </div>
                </div>
            </div>

            {/* Non-overflowing Tabs */}
            <Tabs
                value={activeTab}
                onValueChange={(val) => {
                    setActiveTab(val);
                    setFilterStatus('ALL');
                }}
                className="w-full"
            >
                <TabsList className="w-full sm:w-fit grid grid-cols-3 sm:inline-flex h-auto gap-1 p-1 rounded-2xl sm:rounded-xl bg-primary/5 dark:bg-muted border border-border/80">
                    <TabsTrigger
                        value="all"
                        className="px-1.5 sm:px-3 py-2 sm:py-1.5 h-auto rounded-xl sm:rounded-lg text-[11px] sm:text-sm data-[state=active]:text-primary dark:data-[state=active]:text-foreground cursor-pointer whitespace-nowrap justify-center"
                    >
                        Tất cả ({stats.total})
                    </TabsTrigger>
                    <TabsTrigger
                        value="working"
                        className="px-1.5 sm:px-3 py-2 sm:py-1.5 h-auto rounded-xl sm:rounded-lg text-[11px] sm:text-sm data-[state=active]:text-primary dark:data-[state=active]:text-foreground cursor-pointer whitespace-nowrap justify-center"
                    >
                        <span className="sm:hidden">
                            Đang làm ({stats.active})
                        </span>
                        <span className="hidden sm:inline">
                            Đang làm việc ({stats.active})
                        </span>
                    </TabsTrigger>
                    <TabsTrigger
                        value="inactive_group"
                        className="px-1.5 sm:px-3 py-2 sm:py-1.5 h-auto rounded-xl sm:rounded-lg text-[11px] sm:text-sm data-[state=active]:text-primary dark:data-[state=active]:text-foreground cursor-pointer whitespace-nowrap justify-center"
                    >
                        <span className="sm:hidden">
                            Nghỉ việc ({stats.resigned + stats.paused})
                        </span>
                        <span className="hidden sm:inline">
                            Nghỉ việc / Tạm ngưng ({stats.resigned + stats.paused})
                        </span>
                    </TabsTrigger>
                </TabsList>
            </Tabs>

            {/* Search & Filters */}
            <div className="flex flex-col md:flex-row gap-2 md:gap-3 md:p-4 md:bg-card md:rounded-xl md:border md:border-border/80 md:shadow-xs md:items-center md:justify-between">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                        <Input
                            type="text"
                            placeholder="Tìm tên, SĐT, chức vụ..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="pl-9 sm:pl-10 h-10 text-xs sm:text-sm bg-card md:bg-background border-border/80 rounded-xl shadow-xs md:shadow-none"
                        />
                    </div>

                    <div className="w-[125px] sm:w-44 shrink-0">
                        <Select
                            value={filterRole}
                            onValueChange={setFilterRole}
                        >
                            <SelectTrigger
                                aria-label="Lọc theo vai trò"
                                className="w-full data-[size=default]:h-10 px-2.5 sm:px-3 gap-1 sm:gap-2 text-xs sm:text-sm rounded-xl bg-card md:bg-background border-border/80 shadow-xs md:shadow-none"
                            >
                                <SelectValue placeholder="Tất cả vai trò" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">
                                    Tất cả vai trò
                                </SelectItem>
                                {STAFF_ROLES.map((r) => (
                                    <SelectItem key={r.value} value={r.value}>
                                        {r.shortLabel}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <div className="hidden md:flex items-center gap-3 shrink-0">
                    <div className="w-48">
                        <Select
                            value={filterStatus}
                            onValueChange={setFilterStatus}
                        >
                            <SelectTrigger className="w-full data-[size=default]:h-10 text-xs sm:text-sm rounded-xl bg-background">
                                <SelectValue placeholder="Trạng thái làm việc" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">
                                    Tất cả trạng thái
                                </SelectItem>
                                <SelectItem value="active">
                                    Đang làm việc
                                </SelectItem>
                                <SelectItem value="suspended">
                                    Tạm ngưng
                                </SelectItem>
                                <SelectItem value="on_leave">
                                    Nghỉ phép
                                </SelectItem>
                                <SelectItem value="inactive">
                                    Nghỉ việc
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {(searchTerm ||
                        filterRole !== 'ALL' ||
                        filterStatus !== 'ALL') && (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={resetFilters}
                            className="h-10 px-3.5 text-xs rounded-xl shrink-0 cursor-pointer"
                        >
                            Đặt lại lọc
                        </Button>
                    )}
                </div>

                {(searchTerm ||
                    filterRole !== 'ALL' ||
                    filterStatus !== 'ALL') && (
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={resetFilters}
                        className="md:hidden h-9 px-3 text-xs rounded-xl self-end cursor-pointer"
                    >
                        Đặt lại lọc
                    </Button>
                )}
            </div>

            {/* Mobile Employee Cards */}
            <div className="md:hidden space-y-3">
                {loading ? (
                    <div className="bg-card rounded-2xl border border-border/80 shadow-xs px-4 py-10 text-center text-muted-foreground">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2" />
                        <span className="text-xs">
                            Đang tải danh sách hồ sơ nhân viên...
                        </span>
                    </div>
                ) : filteredEmployees.length === 0 ? (
                    <div className="bg-card rounded-2xl border border-border/80 shadow-xs px-4 py-10 text-center text-muted-foreground">
                        <Users className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                        <p className="text-sm font-semibold text-foreground">
                            Không tìm thấy hồ sơ nhân viên nào
                        </p>
                        <p className="text-xs mt-1">
                            Thử thay đổi bộ lọc hoặc bấm &ldquo;Thêm&rdquo; để
                            tạo hồ sơ mới
                        </p>
                    </div>
                ) : (
                    filteredEmployees.map((emp) => {
                        const showImage =
                            Boolean(emp.avatar) && !failedAvatars[emp._id];
                        const isInactiveOrSuspended = [
                            'inactive',
                            'suspended',
                        ].includes(emp.employeeStatus);
                        const isSelf =
                            Boolean(user?._id) &&
                            String(user._id) === String(emp._id);

                        return (
                            <div
                                key={emp._id}
                                className="bg-card rounded-2xl border border-border/80 shadow-xs p-3.5"
                            >
                                {/* Top row */}
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-start gap-3 min-w-0 flex-1">
                                        {showImage ? (
                                            <img
                                                src={emp.avatar}
                                                alt={emp.name}
                                                className="w-10 h-10 rounded-full object-cover border border-border/80 shrink-0 mt-0.5"
                                                onError={() =>
                                                    setFailedAvatars(
                                                        (prev) => ({
                                                            ...prev,
                                                            [emp._id]: true,
                                                        })
                                                    )
                                                }
                                            />
                                        ) : (
                                            <div className="w-10 h-10 rounded-full bg-primary/10 text-primary border border-primary/20 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                                                {getInitials(emp.name)}
                                            </div>
                                        )}

                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                                <span className="font-bold text-sm text-foreground leading-snug">
                                                    {emp.name}
                                                </span>
                                                {getMobileRolePill(emp.role)}
                                            </div>
                                            <div className="text-xs text-muted-foreground truncate mt-0.5">
                                                {emp.position ||
                                                    emp.employeeId ||
                                                    'Nhân viên'}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="shrink-0">
                                        {getMobileStatusPill(
                                            emp.employeeStatus
                                        )}
                                    </div>
                                </div>

                                {/* Info row: Phone & Hire date */}
                                <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground mt-3">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <Phone className="w-3.5 h-3.5 shrink-0 text-muted-foreground/80" />
                                        <span
                                            className={`truncate ${
                                                emp.mobile
                                                    ? 'font-medium text-foreground/80'
                                                    : 'italic text-amber-600 dark:text-amber-400'
                                            }`}
                                        >
                                            {emp.mobile || 'Chưa có SĐT'}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <Calendar className="w-3.5 h-3.5 shrink-0 text-muted-foreground/80" />
                                        <span className="truncate">
                                            {emp.hireDate
                                                ? format(
                                                      new Date(emp.hireDate),
                                                      'dd/MM/yyyy'
                                                  )
                                                : '—'}
                                        </span>
                                    </div>
                                </div>

                                {/* Divider + bottom row */}
                                <div className="border-t border-border/60 pt-2.5 mt-2.5 flex items-center justify-between gap-2">
                                    <span
                                        className="text-xs text-muted-foreground truncate min-w-0 flex-1"
                                        title={emp.email}
                                    >
                                        {emp.email}
                                    </span>

                                    <div className="flex items-center gap-2 shrink-0">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => openEditModal(emp)}
                                            className="h-9 px-3 has-[>svg]:px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                        >
                                            <Edit3 className="w-3.5 h-3.5" />
                                            <span>Sửa</span>
                                        </Button>

                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={isSelf}
                                            onClick={() =>
                                                setStatusToggleTarget(emp)
                                            }
                                            aria-label={
                                                isInactiveOrSuspended
                                                    ? `Kích hoạt lại nhân viên ${emp.name}`
                                                    : `Tạm ngưng nhân viên ${emp.name}`
                                            }
                                            title={
                                                isSelf
                                                    ? 'Không thể tự thay đổi trạng thái của chính mình'
                                                    : isInactiveOrSuspended
                                                    ? 'Kích hoạt lại'
                                                    : 'Tạm ngưng'
                                            }
                                            className={`w-9 h-9 p-0 has-[>svg]:px-0 rounded-xl flex items-center justify-center shrink-0 cursor-pointer ${
                                                isInactiveOrSuspended
                                                    ? 'border-emerald-500/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-300'
                                                    : 'border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300'
                                            }`}
                                        >
                                            {isInactiveOrSuspended ? (
                                                <CheckCircle className="w-4 h-4" />
                                            ) : (
                                                <UserX className="w-4 h-4" />
                                            )}
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Employee Profiles Table (Desktop) */}
            <div className="hidden md:block bg-card rounded-xl border border-border/80 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[11px] font-bold">
                            <tr>
                                <th className="px-3 py-3">
                                    Hồ sơ nhân viên
                                </th>
                                <th className="px-3 py-3">
                                    Email
                                </th>
                                <th className="px-3 py-3 whitespace-nowrap">
                                    Số điện thoại
                                </th>
                                <th className="px-3 py-3 whitespace-nowrap">
                                    Vai trò
                                </th>
                                <th className="px-3 py-3">
                                    Vị trí & Ngày vào
                                </th>
                                <th className="px-3 py-3 whitespace-nowrap">
                                    Trạng thái
                                </th>
                                <th className="px-3 py-3 text-right whitespace-nowrap">
                                    Thao tác
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                            {loading ? (
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="px-4 py-12 text-center text-muted-foreground"
                                    >
                                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2" />
                                        <span>
                                            Đang tải danh sách hồ sơ nhân
                                            viên...
                                        </span>
                                    </td>
                                </tr>
                            ) : filteredEmployees.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="px-4 py-12 text-center text-muted-foreground"
                                    >
                                        <Users className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                                        <p className="font-semibold text-foreground">
                                            Không tìm thấy hồ sơ nhân viên nào
                                        </p>
                                        <p className="text-xs mt-1">
                                            Thử thay đổi bộ lọc hoặc bấm
                                            &ldquo;Thêm nhân viên mới&rdquo; để
                                            tạo hồ sơ
                                        </p>
                                    </td>
                                </tr>
                            ) : (
                                filteredEmployees.map((emp) => (
                                    <tr
                                        key={emp._id}
                                        className="hover:bg-muted/30 transition-colors"
                                    >
                                        {/* Name & Employee ID */}
                                        <td className="px-3 py-3">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <img
                                                    src={
                                                        emp.avatar ||
                                                        defaultAvatar
                                                    }
                                                    alt={emp.name}
                                                    className="w-8 h-8 rounded-full object-cover border border-border shrink-0"
                                                    onError={(e) => {
                                                        e.target.src =
                                                            defaultAvatar;
                                                    }}
                                                />
                                                <div className="min-w-0">
                                                    <div
                                                        className="font-bold text-foreground truncate max-w-[155px]"
                                                        title={emp.name}
                                                    >
                                                        {emp.name}
                                                    </div>
                                                    <div className="text-xs font-mono text-primary/90 whitespace-nowrap">
                                                        {emp.employeeId ||
                                                            'Chưa cấp mã'}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>

                                        {/* Email */}
                                        <td className="px-3 py-3">
                                            <div className="flex items-center gap-1.5 text-xs sm:text-sm text-foreground/90">
                                                <Mail
                                                    size={13}
                                                    className="text-muted-foreground shrink-0"
                                                />
                                                <span
                                                    className="truncate max-w-[165px]"
                                                    title={emp.email}
                                                >
                                                    {emp.email}
                                                </span>
                                            </div>
                                        </td>

                                        {/* Mobile */}
                                        <td className="px-3 py-3 whitespace-nowrap">
                                            <div className="flex items-center gap-1.5 text-xs sm:text-sm">
                                                <Phone
                                                    size={13}
                                                    className="text-muted-foreground shrink-0"
                                                />
                                                {emp.mobile ? (
                                                    <span className="font-medium text-foreground">
                                                        {emp.mobile}
                                                    </span>
                                                ) : (
                                                    <span className="italic text-amber-600 dark:text-amber-400">
                                                        Cần bổ sung SĐT
                                                    </span>
                                                )}
                                            </div>
                                        </td>

                                        {/* Role */}
                                        <td className="px-3 py-3 whitespace-nowrap">
                                            {getRoleBadge(emp.role)}
                                        </td>

                                        {/* Position & Hire Date */}
                                        <td className="px-3 py-3 max-w-[150px]">
                                            <div
                                                className="text-xs sm:text-sm font-medium text-foreground truncate"
                                                title={emp.position || '—'}
                                            >
                                                {emp.position || '—'}
                                            </div>
                                            <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5 whitespace-nowrap">
                                                <Calendar size={11} />
                                                {emp.hireDate
                                                    ? format(
                                                          new Date(
                                                              emp.hireDate
                                                          ),
                                                          'dd/MM/yyyy'
                                                      )
                                                    : '—'}
                                            </div>
                                        </td>

                                        {/* Working Status */}
                                        <td className="px-3 py-3 whitespace-nowrap">
                                            {getWorkStatusBadge(
                                                emp.employeeStatus
                                            )}
                                        </td>

                                        {/* Actions: Clean Edit Profile Button */}
                                        <td className="px-3 py-3 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center justify-end">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() =>
                                                        openEditModal(emp)
                                                    }
                                                    className="h-8 px-2.5 text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
                                                >
                                                    <Edit3 size={13} />
                                                    <span>Sửa</span>
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Add Employee Modal */}
            <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
                <DialogContent className="w-full sm:max-w-2xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
                    <DialogHeader>
                        <DialogTitle className="text-lg sm:text-xl font-bold text-foreground">
                            Thêm hồ sơ nhân viên mới
                        </DialogTitle>
                        <DialogDescription>
                            Hệ thống sẽ tự động khởi tạo tài khoản truy cập theo
                            vai trò và gửi thông tin đăng nhập ban đầu tới Email
                            của nhân viên.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleCreateEmployee}
                        className="space-y-5 pt-1"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4 text-sm">
                            <div className="space-y-2">
                                <Label htmlFor="add-name">
                                    Họ và tên{' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    id="add-name"
                                    name="name"
                                    placeholder="Nguyễn Văn A"
                                    value={formData.name}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="add-role">
                                    Vai trò công việc{' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Select
                                    value={formData.role}
                                    onValueChange={handleRoleChange}
                                >
                                    <SelectTrigger
                                        id="add-role"
                                        className="w-full data-[size=default]:h-11 rounded-xl"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {STAFF_ROLES.map((r) => (
                                            <SelectItem
                                                key={r.value}
                                                value={r.value}
                                            >
                                                {r.icon} {r.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="add-email">
                                    Email nhân viên (duy nhất){' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    type="email"
                                    id="add-email"
                                    name="email"
                                    placeholder="nhanvien@restaurant.com"
                                    value={formData.email}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="add-mobile">
                                    Số điện thoại (duy nhất){' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    type="tel"
                                    id="add-mobile"
                                    name="mobile"
                                    placeholder="0912345678"
                                    value={formData.mobile}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                    required
                                />
                            </div>

                            {/* Position / Job Title Dropdown */}
                            <div className="space-y-2">
                                <Label htmlFor="add-position">
                                    Vị trí / Chức danh{' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Select
                                    value={formData.position}
                                    onValueChange={(val) =>
                                        setFormData((prev) => ({
                                            ...prev,
                                            position: val,
                                        }))
                                    }
                                >
                                    <SelectTrigger
                                        id="add-position"
                                        className="w-full data-[size=default]:h-11 rounded-xl"
                                    >
                                        <SelectValue placeholder="Chọn vị trí / chức danh" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {availablePositions.map((pos) => (
                                            <SelectItem key={pos} value={pos}>
                                                {pos}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="add-hireDate">
                                    Ngày vào làm
                                </Label>
                                <Input
                                    type="date"
                                    id="add-hireDate"
                                    name="hireDate"
                                    value={formData.hireDate}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                />
                            </div>

                            <div className="space-y-2 sm:col-span-2">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <Label htmlFor="add-password" className="whitespace-nowrap">
                                        Mật khẩu ban đầu (tùy chọn)
                                    </Label>
                                    <button
                                        type="button"
                                        onClick={generateRandomPassword}
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer whitespace-nowrap"
                                    >
                                        <Sparkles size={12} className="shrink-0" /> Tạo mật khẩu ngẫu
                                        nhiên
                                    </button>
                                </div>
                                <Input
                                    type="text"
                                    id="add-password"
                                    name="password"
                                    placeholder="Để trống để hệ thống tự động sinh mật khẩu & gửi qua Email"
                                    value={formData.password}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                />
                            </div>

                            <div className="space-y-2 sm:col-span-2">
                                <Label htmlFor="add-address">
                                    Địa chỉ liên hệ
                                </Label>
                                <Input
                                    id="add-address"
                                    name="address"
                                    placeholder="Nhập địa chỉ nơi ở (không bắt buộc)"
                                    value={formData.address}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                />
                            </div>
                        </div>

                        <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 text-xs text-muted-foreground flex items-start gap-2.5 leading-relaxed">
                            <KeyRound className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                            <span>
                                Sau khi lưu, hệ thống sẽ tự động cấp{' '}
                                <strong className="text-foreground">
                                    Mã nhân viên
                                </strong>
                                , kích hoạt tài khoản đúng phân quyền vai trò và
                                gửi email chứa thông tin đăng nhập ban đầu cho
                                nhân viên.
                            </span>
                        </div>

                        <DialogFooter className="gap-2.5 pt-2 sm:gap-3">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setIsAddModalOpen(false)}
                                disabled={submitting}
                                className="h-10 px-5 w-full sm:w-auto rounded-xl cursor-pointer"
                            >
                                Hủy bỏ
                            </Button>
                            <Button
                                type="submit"
                                disabled={submitting}
                                className="h-10 px-5 w-full sm:w-auto rounded-xl bg-primary text-primary-foreground font-semibold cursor-pointer"
                            >
                                {submitting
                                    ? 'Đang khởi tạo...'
                                    : 'Tạo hồ sơ & Gửi tài khoản'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Edit Employee Profile Modal */}
            <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
                <DialogContent className="w-full sm:max-w-2xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
                    <DialogHeader>
                        <DialogTitle className="text-lg sm:text-xl font-bold text-foreground">
                            Chỉnh sửa hồ sơ nhân viên
                        </DialogTitle>
                        <DialogDescription>
                            Cập nhật thông tin hồ sơ cá nhân, vai trò công việc,
                            chức danh và trạng thái làm việc của{' '}
                            <span className="font-semibold text-foreground">
                                {selectedEmployee?.name}
                            </span>{' '}
                            ({selectedEmployee?.employeeId || 'Nhân sự'}).
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleUpdateEmployee}
                        className="space-y-5 pt-1"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4 text-sm">
                            <div className="space-y-2">
                                <Label htmlFor="edit-name">
                                    Họ và tên{' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    id="edit-name"
                                    name="name"
                                    value={formData.name}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="edit-role">
                                    Vai trò công việc{' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Select
                                    value={formData.role}
                                    onValueChange={handleRoleChange}
                                >
                                    <SelectTrigger
                                        id="edit-role"
                                        className="w-full data-[size=default]:h-11 rounded-xl"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {STAFF_ROLES.map((r) => (
                                            <SelectItem
                                                key={r.value}
                                                value={r.value}
                                            >
                                                {r.icon} {r.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="edit-email">
                                    Email (duy nhất){' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    type="email"
                                    id="edit-email"
                                    name="email"
                                    value={formData.email}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="edit-mobile">
                                    Số điện thoại (duy nhất){' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    type="tel"
                                    id="edit-mobile"
                                    name="mobile"
                                    placeholder="0912345678"
                                    value={formData.mobile}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                    required
                                />
                            </div>

                            {/* Position / Job Title Dropdown */}
                            <div className="space-y-2">
                                <Label htmlFor="edit-position">
                                    Vị trí / Chức danh{' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Select
                                    value={formData.position}
                                    onValueChange={(val) =>
                                        setFormData((prev) => ({
                                            ...prev,
                                            position: val,
                                        }))
                                    }
                                >
                                    <SelectTrigger
                                        id="edit-position"
                                        className="w-full data-[size=default]:h-11 rounded-xl"
                                    >
                                        <SelectValue placeholder="Chọn vị trí / chức danh" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {availablePositions.map((pos) => (
                                            <SelectItem key={pos} value={pos}>
                                                {pos}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="edit-hireDate">
                                    Ngày vào làm
                                </Label>
                                <Input
                                    type="date"
                                    id="edit-hireDate"
                                    name="hireDate"
                                    value={formData.hireDate}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="edit-status">
                                    Trạng thái làm việc{' '}
                                    <span className="text-red-500">*</span>
                                </Label>
                                <Select
                                    value={formData.employeeStatus}
                                    onValueChange={(val) =>
                                        setFormData((prev) => ({
                                            ...prev,
                                            employeeStatus: val,
                                        }))
                                    }
                                >
                                    <SelectTrigger
                                        id="edit-status"
                                        className="w-full data-[size=default]:h-11 rounded-xl"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="active">
                                            Đang làm việc
                                        </SelectItem>
                                        <SelectItem value="on_leave">
                                            Nghỉ phép
                                        </SelectItem>
                                        <SelectItem value="suspended">
                                            Tạm ngưng
                                        </SelectItem>
                                        <SelectItem value="inactive">
                                            Nghỉ việc
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="edit-address">
                                    Địa chỉ liên hệ
                                </Label>
                                <Input
                                    id="edit-address"
                                    name="address"
                                    placeholder="Nhập địa chỉ liên hệ"
                                    value={formData.address}
                                    onChange={handleChange}
                                    className="h-11 rounded-xl"
                                />
                            </div>
                        </div>

                        {['suspended', 'inactive'].includes(
                            formData.employeeStatus
                        ) && (
                            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 space-y-1 leading-relaxed">
                                <p className="font-bold flex items-center gap-1.5">
                                    <ShieldCheck size={14} /> Lưu ý bảo toàn dữ
                                    liệu & thu hồi phiên:
                                </p>
                                <p>
                                    Khi chuyển sang{' '}
                                    <strong>
                                        {formData.employeeStatus === 'suspended'
                                            ? 'Tạm ngưng'
                                            : 'Nghỉ việc'}
                                    </strong>
                                    , hệ thống vẫn bảo toàn toàn bộ lịch sử hóa
                                    đơn và hoạt động của nhân sự (không xóa
                                    cứng), đồng thời lập tức thu hồi phiên đăng
                                    nhập hiện tại của nhân viên.
                                </p>
                            </div>
                        )}

                        <DialogFooter className="gap-2.5 pt-2 sm:gap-3">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setIsEditModalOpen(false)}
                                disabled={submitting}
                                className="h-10 px-5 w-full sm:w-auto rounded-xl cursor-pointer"
                            >
                                Hủy bỏ
                            </Button>
                            <Button
                                type="submit"
                                disabled={submitting}
                                className="h-10 px-5 w-full sm:w-auto rounded-xl bg-primary text-primary-foreground font-semibold cursor-pointer"
                            >
                                {submitting
                                    ? 'Đang lưu...'
                                    : 'Lưu thay đổi hồ sơ'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Quick Status Toggle Confirmation Dialog */}
            <Dialog
                open={Boolean(statusToggleTarget)}
                onOpenChange={(open) => {
                    if (!open && !togglingStatus) setStatusToggleTarget(null);
                }}
            >
                <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
                    {(() => {
                        const isInactiveOrSuspended = [
                            'inactive',
                            'suspended',
                        ].includes(statusToggleTarget?.employeeStatus);
                        return (
                            <>
                                <DialogHeader>
                                    <DialogTitle>
                                        {isInactiveOrSuspended
                                            ? 'Kích hoạt lại hồ sơ nhân viên'
                                            : 'Tạm ngưng hồ sơ nhân viên'}
                                    </DialogTitle>
                                    <DialogDescription>
                                        {isInactiveOrSuspended ? (
                                            <>
                                                Khôi phục trạng thái{' '}
                                                <span className="font-semibold text-foreground">
                                                    Đang làm việc
                                                </span>{' '}
                                                cho nhân viên{' '}
                                                <span className="font-bold text-foreground">
                                                    {statusToggleTarget?.name}
                                                </span>{' '}
                                                ({statusToggleTarget?.email})?
                                            </>
                                        ) : (
                                            <>
                                                Chuyển nhân viên{' '}
                                                <span className="font-bold text-foreground">
                                                    {statusToggleTarget?.name}
                                                </span>{' '}
                                                ({statusToggleTarget?.email})
                                                sang trạng thái{' '}
                                                <span className="font-semibold text-foreground">
                                                    Tạm ngưng
                                                </span>
                                                ?
                                                <span className="block mt-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium">
                                                    Hệ thống vẫn bảo toàn toàn
                                                    bộ lịch sử hóa đơn và hoạt
                                                    động, đồng thời thu hồi
                                                    phiên đăng nhập hiện tại của
                                                    nhân viên.
                                                </span>
                                            </>
                                        )}
                                    </DialogDescription>
                                </DialogHeader>

                                <DialogFooter className="gap-2.5 pt-2 sm:gap-3">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() =>
                                            setStatusToggleTarget(null)
                                        }
                                        disabled={togglingStatus}
                                        className="h-10 px-5 w-full sm:w-auto rounded-xl cursor-pointer"
                                    >
                                        Hủy bỏ
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={
                                            isInactiveOrSuspended
                                                ? 'default'
                                                : 'destructive'
                                        }
                                        onClick={handleConfirmQuickStatusToggle}
                                        disabled={togglingStatus}
                                        className={
                                            isInactiveOrSuspended
                                                ? 'h-10 px-5 w-full sm:w-auto rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer'
                                                : 'h-10 px-5 w-full sm:w-auto rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer'
                                        }
                                    >
                                        {togglingStatus
                                            ? 'Đang xử lý...'
                                            : isInactiveOrSuspended
                                            ? 'Kích hoạt lại'
                                            : 'Xác nhận tạm ngưng'}
                                    </Button>
                                </DialogFooter>
                            </>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            {/* Initial Credentials Summary Dialog after Adding Employee */}
            <Dialog
                open={Boolean(createdCredentials)}
                onOpenChange={(open) => {
                    if (!open) setCreatedCredentials(null);
                }}
            >
                <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle className="w-5 h-5" />
                            Khởi tạo tài khoản nhân viên thành công
                        </DialogTitle>
                        <DialogDescription>
                            {createdCredentials?.emailSent
                                ? 'Thông tin đăng nhập ban đầu đã được gửi an toàn tới hộp thư Email của nhân viên. Mật khẩu tạm thời đã được ẩn để bảo mật.'
                                : 'Tài khoản đã được khởi tạo nhưng không thể gửi Email tự động. Vui lòng sao chép và gửi mật khẩu tạm thời dưới đây cho nhân viên (chỉ hiển thị một lần).'}
                        </DialogDescription>
                    </DialogHeader>

                    {createdCredentials && (
                        <div className="p-4 rounded-xl bg-muted/60 border border-border space-y-2.5 text-xs sm:text-sm">
                            <div className="flex justify-between gap-2">
                                <span className="text-muted-foreground">
                                    Mã nhân viên:
                                </span>
                                <span className="font-mono font-bold text-primary">
                                    {createdCredentials.employeeId}
                                </span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-muted-foreground">
                                    Họ và tên:
                                </span>
                                <span className="font-semibold text-foreground">
                                    {createdCredentials.name}
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-muted-foreground">
                                    Email đăng nhập:
                                </span>
                                <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-foreground">
                                        {createdCredentials.email}
                                    </span>
                                    {createdCredentials.emailSent && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 px-2 cursor-pointer"
                                            title="Sao chép email"
                                            onClick={() => {
                                                navigator.clipboard?.writeText(
                                                    createdCredentials.email
                                                );
                                                toast.success(
                                                    'Đã sao chép email đăng nhập'
                                                );
                                            }}
                                        >
                                            <Copy size={13} />
                                        </Button>
                                    )}
                                </div>
                            </div>
                            {createdCredentials.emailSent ? (
                                <div className="pt-2 border-t border-border/70">
                                    <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                                        ✓ Mật khẩu tạm thời đã được gửi qua Email tới{' '}
                                        <strong>{createdCredentials.email}</strong> và đã bị ẩn khỏi giao diện. Nhân viên nên đổi mật khẩu sau lần đăng nhập đầu tiên.
                                    </div>
                                </div>
                            ) : createdCredentials.initialPassword ? (
                                <div className="pt-2 border-t border-border/70 space-y-2">
                                    <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-700 dark:text-amber-300 font-medium">
                                        ⚠ Gửi email thất bại. Hãy lưu lại mật khẩu tạm thời này ngay trước khi đóng hộp thoại — hệ thống sẽ không hiển thị lại.
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-muted-foreground">
                                            Mật khẩu tạm thời:
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                            <code className="px-2 py-0.5 rounded bg-orange-500/15 text-orange-600 dark:text-amber-400 font-bold">
                                                {createdCredentials.initialPassword}
                                            </code>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 px-2 cursor-pointer"
                                                title="Sao chép thông tin đăng nhập"
                                                onClick={() => {
                                                    navigator.clipboard?.writeText(
                                                        `Email: ${createdCredentials.email}\nMật khẩu: ${createdCredentials.initialPassword}`
                                                    );
                                                    toast.success(
                                                        'Đã sao chép thông tin đăng nhập'
                                                    );
                                                }}
                                            >
                                                <Copy size={13} />
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="pt-2 border-t border-border/70">
                                    <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-700 dark:text-amber-300 font-medium">
                                        ⚠ Gửi email thất bại và không có mật khẩu tạm trả về. Vui lòng sử dụng chức năng đặt lại mật khẩu cho nhân viên.
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    <DialogFooter className="pt-2">
                        <Button
                            onClick={() => setCreatedCredentials(null)}
                            className="h-10 px-5 rounded-xl bg-primary text-primary-foreground font-semibold cursor-pointer"
                        >
                            Hoàn tất
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
};

export default EmployeeManagementPage;
