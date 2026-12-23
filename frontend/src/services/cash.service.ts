import { apiClient } from './apiClient';

export type CashSession = {
  cashSessionId: string;
  userId?: string;
  siteId: string;
  siteName: string | null;
  userName: string | null;
  registerName: string | null;
  registerCurrencyCode?: string | null;
  workstationId?: string | null;
  workstationName?: string | null;
  sessionLabel?: string | null;
  openedIpAddress?: string | null;
  closedIpAddress?: string | null;
  deviceUuid?: string | null;
  openedAt: string;
  closedAt: string | null;
  openingBalance: number;
  openingBalanceUsd?: number;
  openingBalanceCdf?: number;
  closingBalance: number | null;
  expectedClosingBalance: number;
  differenceAmount: number;
  countedClosingBalanceUsd?: number;
  countedClosingBalanceCdf?: number;
  expectedClosingBalanceUsd?: number;
  expectedClosingBalanceCdf?: number;
  closingDifferenceUsd?: number;
  closingDifferenceCdf?: number;
  status: string;
  notes: string | null;
  cashRegisterId?: string | null;
  reviewStatus?: 'NOT_REQUIRED' | 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewReason?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
};

export type CashRegister = {
  cashRegisterId: string;
  siteId: string;
  registerCode: string;
  registerName: string;
  currencyCode: string;
  isActive: boolean;
  openSessionId: string | null;
  openUserName: string | null;
  openSince: string | null;
};

export type CashPolicy = { toleranceUsd: number; toleranceCdf: number; maxSessionHours: number };

export type CashSuggestedFund = { openingBalanceUsd: number; openingBalanceCdf: number; fromCashSessionId: string | null };

export type CashMovement = {
  cashMovementId: string;
  cashSessionId: string;
  movementDate: string;
  movementType: string;
  amount: number;
  currencyCode: string | null;
  currencySymbol?: string | null;
  referenceType: string | null;
  referenceId?: string | null;
  description: string | null;
};

export const cashService = {
  getSessions: () => apiClient.get<CashSession[]>('/cash/sessions'),
  getCurrentSession: (siteId?: string, deviceUuid?: string, workstationId?: string) =>
    apiClient.get<CashSession | null>('/cash/sessions/current', {
      params: siteId || deviceUuid || workstationId ? { siteId, deviceUuid, workstationId } : undefined,
    }),
  getOpenSessionForUser: (siteId?: string) =>
    apiClient.get<CashSession | null>('/cash/sessions/open-for-user', {
      params: siteId ? { siteId } : undefined,
    }),
  openSession: (payload: Record<string, unknown>) => apiClient.post<CashSession>('/cash/sessions/open', payload),
  closeSession: (sessionId: string, payload: Record<string, unknown>) =>
    apiClient.post<CashSession>(`/cash/sessions/${sessionId}/close`, payload),
  getMovements: (sessionId?: string) =>
    apiClient.get<CashMovement[]>('/cash/movements', { params: sessionId ? { sessionId } : undefined }),
  createExpense: (payload: Record<string, unknown>) => apiClient.post<CashMovement>('/cash/expenses', payload),
  getPolicy: () => apiClient.get<CashPolicy>('/cash/policy'),
  getSuggestedFund: (siteId: string, cashRegisterId?: string) =>
    apiClient.get<CashSuggestedFund>('/cash/sessions/suggested-fund', { params: { siteId, cashRegisterId } }),
  getRegisters: (siteId?: string) => apiClient.get<CashRegister[]>('/cash/registers', { params: siteId ? { siteId } : undefined }),
  createRegister: (payload: { siteId: string; registerName: string; currencyCode?: 'USD' | 'CDF' }) =>
    apiClient.post<CashRegister>('/cash/registers', payload),
  updateRegister: (id: string, payload: { registerName?: string; isActive?: boolean }) =>
    apiClient.patch<CashRegister>(`/cash/registers/${id}`, payload),
  reviewSession: (id: string, payload: { decision: 'APPROVED' | 'REJECTED'; note?: string }) =>
    apiClient.post<CashSession>(`/cash/sessions/${id}/review`, payload),
};
