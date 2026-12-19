import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);
export const canWrite = (user) => user && user.role !== 'viewer';
export const isOwner = (user) => user?.role === 'owner';
