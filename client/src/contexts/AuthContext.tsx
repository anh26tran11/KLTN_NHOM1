import { createContext, useContext, ReactNode } from 'react';
import { useSelector } from 'react-redux';

interface User {
    _id?: string;
    role: string;
    name?: string;
    email?: string;
}

interface AuthContextType {
    user: User | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const reduxUser = useSelector((state: any) => state?.user);
    const user = reduxUser?._id ? reduxUser : null;

    return (
        <AuthContext.Provider value={{ user }}>{children}</AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
