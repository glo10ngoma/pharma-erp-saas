import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../common/types/auth-user';
import { AccountingRepository } from '../accounting/accounting.repository';
import { DatabaseService } from '../database/database.service';
import {
  SubmitPosCashExpenseOperation,
  SubmitPosCashSessionCloseOperation,
  SubmitPosCashSessionOpenOperation,
} from '../pos-sync/dto/submit-pos-operations.dto';
import { CloseCashSessionDto } from './dto/close-cash-session.dto';
import { CreateCashExpenseDto } from './dto/create-cash-expense.dto';
import { OpenCashSessionDto } from './dto/open-cash-session.dto';
import { CreateCashRegisterDto, UpdateCashRegisterDto } from './dto/cash-register.dto';
import { ReviewCashSessionDto } from './dto/review-cash-session.dto';
import { exceedsTolerance, loadCashPolicy } from './cash-policy';

type Queryable = {
  query: <T = any>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
};

type CashSessionRow = {
  cash_session_id: string;
  tenant_id: string;
  site_id: string;
  site_name: string | null;
  user_id: string;
  user_name: string | null;
  cash_register_id: string | null;
  register_name: string | null;
  register_currency_code: string | null;
  workstation_id: string | null;
  workstation_name: string | null;
  opened_at: Date;
  closed_at: Date | null;
  opening_balance: string;
  closing_balance: string | null;
  expected_closing_balance: string;
  difference_amount: string;
  opened_ip_address: string | null;
  closed_ip_address: string | null;
  device_uuid: string | null;
  counted_closing_balance_usd: string | null;
  counted_closing_balance_cdf: string | null;
  expected_closing_balance_usd: string | null;
  expected_closing_balance_cdf: string | null;
  closing_difference_usd: string | null;
  closing_difference_cdf: string | null;
  status: string;
  notes: string | null;
  opening_balance_usd: string | null;
  opening_balance_cdf: string | null;
  review_status: string;
  review_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  review_note: string | null;
};

type CashMovementRow = {
  cash_movement_id: string;
  tenant_id: string;
  cash_session_id: string;
  movement_date: Date;
  movement_type: string;
  amount: string;
  currency_id: string;
  currency_code: string | null;
  currency_symbol: string | null;
  reference_type: string | null;
  reference_id: string | null;
  description: string | null;
  created_by: string | null;
};

type OfflineCashReplaySession = {
  cashSessionId: string;
  sessionReference: string | null;
  serverVersion: number;
  serverOpenedAt?: string | null;
  serverClosedAt?: string | null;
  serverExpectedUsd?: number | null;
  serverExpectedCdf?: number | null;
  serverDeclaredUsd?: number | null;
  serverDeclaredCdf?: number | null;
  serverDifferenceUsd?: number | null;
  serverDifferenceCdf?: number | null;
};

type OfflineCashReplayMovement = {
  cashSessionId: string;
  cashMovementId: string;
  serverVersion: number;
};

@Injectable()
export class CashRepository {
  constructor(
    private readonly db: DatabaseService,
    private readonly accounting: AccountingRepository,
  ) {}

  async findSessions(user: AuthUser) {
    const result = await this.db.query<CashSessionRow>(
      `
      SELECT cs.cash_session_id, cs.tenant_id, cs.site_id, s.site_name, cs.user_id,
             u.full_name AS user_name, cs.cash_register_id, cr.register_name,
             cur.currency_code AS register_currency_code,
             cs.workstation_id, cs.workstation_name,
             cs.opened_at, cs.closed_at, cs.opening_balance, cs.closing_balance,
             cs.expected_closing_balance, cs.difference_amount,
             cs.opened_ip_address, cs.closed_ip_address, cs.device_uuid,
             cs.counted_closing_balance_usd, cs.counted_closing_balance_cdf,
             cs.expected_closing_balance_usd, cs.expected_closing_balance_cdf,
             cs.closing_difference_usd, cs.closing_difference_cdf,
             cs.status, cs.notes,
             cs.opening_balance_usd, cs.opening_balance_cdf,
             cs.review_status, cs.review_reason, cs.reviewed_by, cs.reviewed_at, cs.review_note
      FROM cash_sessions cs
      JOIN sites s ON s.site_id = cs.site_id AND s.tenant_id = cs.tenant_id
      LEFT JOIN users u ON u.user_id = cs.user_id AND u.tenant_id = cs.tenant_id
      LEFT JOIN cash_registers cr ON cr.cash_register_id = cs.cash_register_id AND cr.tenant_id = cs.tenant_id
      LEFT JOIN currencies cur ON cur.currency_id = cr.currency_id
      WHERE cs.tenant_id = $1
        AND ($2::uuid IS NULL OR cs.site_id = $2::uuid)
      ORDER BY cs.opened_at DESC
      `,
      [user.tenantId, user.siteId ?? null],
    );
    return result.rows.map(this.toSession);
  }

  async currentSession(user: AuthUser, siteId?: string, deviceUuid?: string, workstationId?: string) {
    if (siteId) await this.assertSiteAllowed(user, siteId);
    const result = await this.db.query<CashSessionRow>(
      `
      SELECT cs.cash_session_id, cs.tenant_id, cs.site_id, s.site_name, cs.user_id,
             u.full_name AS user_name, cs.cash_register_id, cr.register_name,
             cur.currency_code AS register_currency_code,
             cs.workstation_id, cs.workstation_name,
             cs.opened_at, cs.closed_at, cs.opening_balance, cs.closing_balance,
             cs.expected_closing_balance, cs.difference_amount,
             cs.opened_ip_address, cs.closed_ip_address, cs.device_uuid,
             cs.counted_closing_balance_usd, cs.counted_closing_balance_cdf,
             cs.expected_closing_balance_usd, cs.expected_closing_balance_cdf,
             cs.closing_difference_usd, cs.closing_difference_cdf,
             cs.status, cs.notes,
             cs.opening_balance_usd, cs.opening_balance_cdf,
             cs.review_status, cs.review_reason, cs.reviewed_by, cs.reviewed_at, cs.review_note
      FROM cash_sessions cs
      JOIN sites s ON s.site_id = cs.site_id AND s.tenant_id = cs.tenant_id
      LEFT JOIN users u ON u.user_id = cs.user_id AND u.tenant_id = cs.tenant_id
      LEFT JOIN cash_registers cr ON cr.cash_register_id = cs.cash_register_id AND cr.tenant_id = cs.tenant_id
      LEFT JOIN currencies cur ON cur.currency_id = cr.currency_id
      WHERE cs.tenant_id = $1
        AND cs.user_id = $2
        AND cs.status = 'OPEN'
        AND ($3::uuid IS NULL OR cs.site_id = $3::uuid)
        AND ($4::uuid IS NULL OR cs.site_id = $4::uuid)
        AND ($5::text IS NULL OR cs.device_uuid = $5::text)
        AND ($6::uuid IS NULL OR cs.workstation_id = $6::uuid)
      ORDER BY cs.opened_at DESC
      LIMIT 1
      `,
      [user.tenantId, user.userId, siteId ?? null, user.siteId ?? null, deviceUuid ?? null, workstationId ?? null],
    );
    return result.rows[0] ? this.toSession(result.rows[0]) : null;
  }

  async openSessionForUser(user: AuthUser, siteId?: string) {
    if (siteId) await this.assertSiteAllowed(user, siteId);
    const result = await this.db.query<CashSessionRow>(
      `
      SELECT cs.cash_session_id, cs.tenant_id, cs.site_id, s.site_name, cs.user_id,
             u.full_name AS user_name, cs.cash_register_id, cr.register_name,
             cur.currency_code AS register_currency_code,
             cs.workstation_id, cs.workstation_name,
             cs.opened_at, cs.closed_at, cs.opening_balance, cs.closing_balance,
             cs.expected_closing_balance, cs.difference_amount,
             cs.opened_ip_address, cs.closed_ip_address, cs.device_uuid,
             cs.counted_closing_balance_usd, cs.counted_closing_balance_cdf,
             cs.expected_closing_balance_usd, cs.expected_closing_balance_cdf,
             cs.closing_difference_usd, cs.closing_difference_cdf,
             cs.status, cs.notes,
             cs.opening_balance_usd, cs.opening_balance_cdf,
             cs.review_status, cs.review_reason, cs.reviewed_by, cs.reviewed_at, cs.review_note
      FROM cash_sessions cs
      JOIN sites s ON s.site_id = cs.site_id AND s.tenant_id = cs.tenant_id
      LEFT JOIN users u ON u.user_id = cs.user_id AND u.tenant_id = cs.tenant_id
      LEFT JOIN cash_registers cr ON cr.cash_register_id = cs.cash_register_id AND cr.tenant_id = cs.tenant_id
      LEFT JOIN currencies cur ON cur.currency_id = cr.currency_id
      WHERE cs.tenant_id = $1
        AND cs.user_id = $2
        AND cs.status = 'OPEN'
        AND ($3::uuid IS NULL OR cs.site_id = $3::uuid)
      ORDER BY cs.opened_at DESC
      LIMIT 1
      `,
      [user.tenantId, user.userId, siteId ?? null],
    );
    return result.rows[0] ? this.toSession(result.rows[0]) : null;
  }

  async openSession(user: AuthUser, dto: OpenCashSessionDto, ipAddress?: string) {
    await this.assertSiteAllowed(user, dto.siteId);
    const explicitFund = dto.openingBalanceUsd !== undefined || dto.openingBalanceCdf !== undefined;
    if (!explicitFund && dto.openingBalance === undefined) throw new BadRequestException('INVALID_OPENING_BALANCE');
    const workstation = dto.workstationId ? await this.assertWorkstation(user, dto.siteId, dto.workstationId) : null;

    return this.db.transaction(async (client) => {
      const register = await this.resolveRegisterForOpen(client, user, dto.siteId, dto.cashRegisterId);
      const registerBusy = await client.query<{ user_name: string | null }>(
        `
        SELECT u.full_name AS user_name
        FROM cash_sessions cs
        LEFT JOIN users u ON u.user_id = cs.user_id
        WHERE cs.tenant_id = $1 AND cs.cash_register_id = $2 AND cs.status = 'OPEN'
        LIMIT 1
        `,
        [user.tenantId, register.cash_register_id],
      );
      if (registerBusy.rows[0]) throw new ConflictException('CASH_REGISTER_SESSION_ALREADY_OPEN');

      if (!user.permissions.includes('sessions.multiple')) {
        const existing = await client.query<{ total: string }>(
          `
          SELECT COUNT(*)::int AS total
          FROM cash_sessions
          WHERE tenant_id = $1 AND site_id = $2 AND user_id = $3 AND status = 'OPEN'
          `,
          [user.tenantId, dto.siteId, user.userId],
        );
        if (Number(existing.rows[0]?.total ?? 0) > 0) throw new ConflictException('CASH_SESSION_ALREADY_OPEN');
      }

      if (dto.workstationId) {
        const existingWorkstation = await client.query<{ total: string }>(
          `
          SELECT COUNT(*)::int AS total
          FROM cash_sessions
          WHERE tenant_id = $1 AND site_id = $2 AND workstation_id = $3 AND status = 'OPEN'
          `,
          [user.tenantId, dto.siteId, dto.workstationId],
        );
        if (Number(existingWorkstation.rows[0]?.total ?? 0) > 0) {
          throw new ConflictException('WORKSTATION_SESSION_ALREADY_OPEN');
        }
      }

      const created = await client.query<{ cash_session_id: string }>(
        `
        INSERT INTO cash_sessions (
          tenant_id, site_id, user_id, cash_register_id, workstation_id, workstation_name,
          opening_balance, opening_balance_usd, opening_balance_cdf, status, notes, opened_ip_address, device_uuid
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'OPEN', $10, $11, $12)
        RETURNING cash_session_id
        `,
        [
          user.tenantId,
          dto.siteId,
          user.userId,
          register.cash_register_id,
          dto.workstationId ?? null,
          workstation?.workstation_name ?? null,
          explicitFund
            ? this.roundMoney(Number(register.currency_code === 'CDF' ? dto.openingBalanceCdf ?? 0 : dto.openingBalanceUsd ?? 0))
            : this.roundMoney(Number(dto.openingBalance ?? 0)),
          explicitFund ? this.roundMoney(Number(dto.openingBalanceUsd ?? 0)) : null,
          explicitFund ? this.roundMoney(Number(dto.openingBalanceCdf ?? 0)) : null,
          dto.notes ?? null,
          ipAddress ?? null,
          dto.deviceUuid ?? null,
        ],
      );

      await client.query(
        `
        INSERT INTO audit_logs (
          tenant_id, site_id, user_id, table_name, record_id, action_type, new_value, workstation_id, workstation_name, cash_session_id, ip_address
        )
        VALUES ($1, $2, $3, 'cash_sessions', $4, 'INSERT', $5::jsonb, $6, $7, $4, $8)
        `,
        [
          user.tenantId,
          dto.siteId,
          user.userId,
          created.rows[0].cash_session_id,
          JSON.stringify({
            status: 'OPEN',
            openingBalance: dto.openingBalance ?? null,
            openingBalanceUsd: dto.openingBalanceUsd ?? null,
            openingBalanceCdf: dto.openingBalanceCdf ?? null,
            cashRegisterId: register.cash_register_id,
            workstationId: dto.workstationId ?? null,
            workstationName: workstation?.workstation_name ?? null,
          }),
          dto.workstationId ?? null,
          workstation?.workstation_name ?? null,
          ipAddress ?? null,
        ],
      );

      return created.rows[0].cash_session_id;
    }).then((id) => this.findSessionById(user, id));
  }

  async closeSession(user: AuthUser, id: string, dto: CloseCashSessionDto, ipAddress?: string) {
    await this.db.transaction(async (client) => {
      const locked = await client.query<CashSessionRow>(
        `
        SELECT cs.cash_session_id, cs.tenant_id, cs.site_id, NULL::text AS site_name, cs.user_id,
               NULL::text AS user_name, cs.cash_register_id, NULL::text AS register_name,
               cur.currency_code AS register_currency_code,
               cs.workstation_id, cs.workstation_name,
               cs.opened_at, cs.closed_at, cs.opening_balance, cs.closing_balance,
               cs.expected_closing_balance, cs.difference_amount,
               cs.opened_ip_address, cs.closed_ip_address, cs.device_uuid,
               cs.counted_closing_balance_usd, cs.counted_closing_balance_cdf,
               cs.expected_closing_balance_usd, cs.expected_closing_balance_cdf,
               cs.closing_difference_usd, cs.closing_difference_cdf,
               cs.status, cs.notes,
             cs.opening_balance_usd, cs.opening_balance_cdf,
             cs.review_status, cs.review_reason, cs.reviewed_by, cs.reviewed_at, cs.review_note
        FROM cash_sessions cs
        LEFT JOIN cash_registers cr ON cr.cash_register_id = cs.cash_register_id AND cr.tenant_id = cs.tenant_id
        LEFT JOIN currencies cur ON cur.currency_id = cr.currency_id
        WHERE cs.tenant_id = $1 AND cs.cash_session_id = $2
          AND ($3::uuid IS NULL OR cs.site_id = $3::uuid)
        FOR UPDATE OF cs
        `,
        [user.tenantId, id, user.siteId ?? null],
      );
      const session = locked.rows[0];
      if (!session) throw new NotFoundException('CASH_SESSION_NOT_FOUND');
      if (session.status !== 'OPEN') throw new BadRequestException('CASH_SESSION_NOT_OPEN');

      const totals = await client.query<{
        total_cash_in_usd: string;
        total_cash_out_usd: string;
        total_cash_in_cdf: string;
        total_cash_out_cdf: string;
      }>(
        `
        SELECT
          COALESCE(SUM(CASE WHEN movement_type IN ('SALE_PAYMENT','RECEIVABLE_PAYMENT','PURCHASE_REFUND','CASH_IN','ADVANCE','ADJUSTMENT') AND cur.currency_code = 'USD' THEN amount ELSE 0 END),0)::numeric AS total_cash_in_usd,
          COALESCE(SUM(CASE WHEN movement_type IN ('SALE_CHANGE','PURCHASE_EXCHANGE_PAYMENT','EXPENSE','CASH_OUT','BANK_DEPOSIT') AND cur.currency_code = 'USD' THEN amount ELSE 0 END),0)::numeric AS total_cash_out_usd,
          COALESCE(SUM(CASE WHEN movement_type IN ('SALE_PAYMENT','RECEIVABLE_PAYMENT','PURCHASE_REFUND','CASH_IN','ADVANCE','ADJUSTMENT') AND cur.currency_code = 'CDF' THEN amount ELSE 0 END),0)::numeric AS total_cash_in_cdf,
          COALESCE(SUM(CASE WHEN movement_type IN ('SALE_CHANGE','PURCHASE_EXCHANGE_PAYMENT','EXPENSE','CASH_OUT','BANK_DEPOSIT') AND cur.currency_code = 'CDF' THEN amount ELSE 0 END),0)::numeric AS total_cash_out_cdf
        FROM cash_movements cm
        LEFT JOIN currencies cur ON cur.currency_id = cm.currency_id
        WHERE tenant_id = $1 AND cash_session_id = $2
        `,
        [user.tenantId, id],
      );

      const openingBalances = this.openingBalancesByCurrency(session.opening_balance, session.register_currency_code, {
        usd: session.opening_balance_usd,
        cdf: session.opening_balance_cdf,
      });
      const totalInUsd = Number(totals.rows[0]?.total_cash_in_usd ?? 0);
      const totalOutUsd = Number(totals.rows[0]?.total_cash_out_usd ?? 0);
      const totalInCdf = Number(totals.rows[0]?.total_cash_in_cdf ?? 0);
      const totalOutCdf = Number(totals.rows[0]?.total_cash_out_cdf ?? 0);
      const expectedUsd = this.roundMoney(openingBalances.usd + totalInUsd - totalOutUsd);
      const expectedCdf = this.roundMoney(openingBalances.cdf + totalInCdf - totalOutCdf);
      const countedBalances = this.countedBalancesByCurrency(dto, session.register_currency_code);
      const differenceUsd = this.roundMoney(countedBalances.usd - expectedUsd);
      const differenceCdf = this.roundMoney(countedBalances.cdf - expectedCdf);
      const primaryCurrency = session.register_currency_code === 'CDF' ? 'CDF' : 'USD';
      const legacyExpected = primaryCurrency === 'CDF' ? expectedCdf : expectedUsd;
      const legacyCounted = primaryCurrency === 'CDF' ? countedBalances.cdf : countedBalances.usd;
      const legacyDifference = primaryCurrency === 'CDF' ? differenceCdf : differenceUsd;
      const policy = await loadCashPolicy(client, user.tenantId);
      const needsReview = exceedsTolerance(differenceUsd, differenceCdf, policy);
      const discrepancyReason = dto.discrepancyReason?.trim() || null;
      if (needsReview && (!discrepancyReason || discrepancyReason.length < 3)) {
        throw new BadRequestException('CASH_DISCREPANCY_REASON_REQUIRED');
      }

      await client.query(
        `
        UPDATE cash_sessions
        SET status = 'CLOSED',
            closed_at = CURRENT_TIMESTAMP,
            closing_balance = $3,
            expected_closing_balance = $4,
            difference_amount = $5,
            counted_closing_balance_usd = $6,
            counted_closing_balance_cdf = $7,
            expected_closing_balance_usd = $8,
            expected_closing_balance_cdf = $9,
            closing_difference_usd = $10,
            closing_difference_cdf = $11,
            validated_by = $12,
            validated_at = CURRENT_TIMESTAMP,
            closed_ip_address = $13,
            notes = COALESCE($14, notes),
            review_status = $15,
            review_reason = $16
        WHERE tenant_id = $1 AND cash_session_id = $2
        `,
        [
          user.tenantId,
          id,
          legacyCounted,
          legacyExpected,
          legacyDifference,
          countedBalances.usd,
          countedBalances.cdf,
          expectedUsd,
          expectedCdf,
          differenceUsd,
          differenceCdf,
          user.userId,
          ipAddress ?? null,
          dto.notes ?? null,
          needsReview ? 'PENDING' : 'NOT_REQUIRED',
          needsReview ? discrepancyReason : null,
        ],
      );

      await client.query(
        `
        INSERT INTO audit_logs (
          tenant_id, site_id, user_id, table_name, record_id, action_type, new_value, cash_session_id, workstation_id, workstation_name, ip_address
        )
        VALUES ($1, $2, $3, 'cash_sessions', $4, 'VALIDATE', $5::jsonb, $6, $7, $8, $9)
        `,
        [user.tenantId, session.site_id, user.userId, id, JSON.stringify({
          status: 'CLOSED',
          reviewStatus: needsReview ? 'PENDING' : 'NOT_REQUIRED',
          discrepancyReason: needsReview ? discrepancyReason : null,
          expectedClosingBalance: legacyExpected,
          countedClosingBalance: legacyCounted,
          differenceAmount: legacyDifference,
          expectedClosingBalanceUsd: expectedUsd,
          expectedClosingBalanceCdf: expectedCdf,
          countedClosingBalanceUsd: countedBalances.usd,
          countedClosingBalanceCdf: countedBalances.cdf,
          closingDifferenceUsd: differenceUsd,
          closingDifferenceCdf: differenceCdf,
        }), id, session.workstation_id, session.workstation_name, ipAddress ?? null],
      );
    });

    return this.findSessionById(user, id);
  }

  async findMovements(user: AuthUser, sessionId?: string) {
    const result = await this.db.query<CashMovementRow>(
      `
      SELECT cm.cash_movement_id, cm.tenant_id, cm.cash_session_id, cm.movement_date,
             cm.movement_type, cm.amount, cm.currency_id, c.currency_code,
             CASE WHEN c.currency_code='CDF' THEN 'FC' WHEN c.currency_code='USD' THEN '$' ELSE c.currency_code END AS currency_symbol,
             cm.reference_type, cm.reference_id, cm.description, cm.created_by
      FROM cash_movements cm
      JOIN cash_sessions cs ON cs.cash_session_id = cm.cash_session_id AND cs.tenant_id = cm.tenant_id
      LEFT JOIN currencies c ON c.currency_id = cm.currency_id
      WHERE cm.tenant_id = $1
        AND ($2::uuid IS NULL OR cs.site_id = $2::uuid)
        AND ($3::uuid IS NULL OR cm.cash_session_id = $3::uuid)
      ORDER BY cm.movement_date DESC
      `,
      [user.tenantId, user.siteId ?? null, sessionId ?? null],
    );
    return result.rows.map(this.toMovement);
  }

  async createExpense(user: AuthUser, dto: CreateCashExpenseDto) {
    await this.db.transaction(async (client) => {
      const session = await client.query<{ cash_session_id: string; site_id: string; cash_register_id: string | null; currency_id: string | null }>(
        `
        SELECT cs.cash_session_id, cs.site_id, cs.cash_register_id, cr.currency_id
        FROM cash_sessions cs
        LEFT JOIN cash_registers cr ON cr.cash_register_id = cs.cash_register_id AND cr.tenant_id = cs.tenant_id
        WHERE cs.tenant_id = $1 AND cs.cash_session_id = $2 AND cs.status = 'OPEN'
          AND ($3::uuid IS NULL OR cs.site_id = $3::uuid)
        FOR UPDATE OF cs
        `,
        [user.tenantId, dto.cashSessionId, user.siteId ?? null],
      );
      const current = session.rows[0];
      if (!current) throw new BadRequestException('CASH_SESSION_NOT_OPEN');
      const currencyId = dto.currencyId ?? current.currency_id ?? (await this.defaultCurrencyId(client));
      const expenseNumber = `EXP-${Date.now()}`;

      const expense = await client.query<{ cash_expense_id: string }>(
        `
        INSERT INTO cash_expenses (
          tenant_id, cash_session_id, expense_number, expense_category, description,
          amount, currency_id, status, created_by, validated_by, validated_at
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,'VALIDATED',$8,$8,CURRENT_TIMESTAMP)
        RETURNING cash_expense_id
        `,
        [user.tenantId, dto.cashSessionId, expenseNumber, dto.expenseCategory, dto.description, dto.amount, currencyId, user.userId],
      );

      await client.query(
        `
        INSERT INTO cash_movements (
          tenant_id, cash_session_id, movement_type, amount, currency_id,
          reference_type, reference_id, description, created_by
        )
        VALUES ($1,$2,'CASH_OUT',$3,$4,'CASH_EXPENSE',$5,$6,$7)
        `,
        [user.tenantId, dto.cashSessionId, dto.amount, currencyId, expense.rows[0].cash_expense_id, dto.description, user.userId],
      );

      await client.query(
        `
        INSERT INTO audit_logs (tenant_id, user_id, table_name, record_id, action_type, new_value)
        VALUES ($1, $2, 'cash_expenses', $3, 'INSERT', $4::jsonb)
        `,
        [user.tenantId, user.userId, expense.rows[0].cash_expense_id, JSON.stringify({ expenseNumber, amount: dto.amount, status: 'VALIDATED' })],
      );

      await this.accounting.createAutomaticEntry(client, user, {
        journalCode: 'CAI',
        referenceType: 'CASH_EXPENSE',
        referenceId: expense.rows[0].cash_expense_id,
        description: `Depense caisse ${expenseNumber}`,
        lines: [
          { accountCode: '60', debit: dto.amount, description: dto.description },
          { accountCode: '57', credit: dto.amount, description: dto.description },
        ],
      });
    });

    const movements = await this.findMovements(user, dto.cashSessionId);
    return movements[0];
  }

  async replayOfflineOpenSession(user: AuthUser, operation: SubmitPosCashSessionOpenOperation): Promise<OfflineCashReplaySession> {
    await this.assertSiteAllowed(user, operation.siteId);
    const workstation = await this.assertWorkstation(user, operation.siteId, operation.workstationId);

    return this.db.transaction(async (client) => {
      const existing = await client.query<{ cash_session_id: string; opened_at: Date }>(
        `
        SELECT cash_session_id
        FROM cash_sessions
        WHERE tenant_id = $1
          AND site_id = $2
          AND user_id = $3
          AND workstation_id = $4
          AND status = 'OPEN'
        ORDER BY opened_at DESC
        LIMIT 1
        `,
        [user.tenantId, operation.siteId, operation.userId, operation.workstationId],
      );

      const activeRegisters = await client.query<{ cash_register_id: string }>(
        `SELECT cash_register_id FROM cash_registers WHERE tenant_id = $1 AND site_id = $2 AND is_active = true LIMIT 2`,
        [user.tenantId, operation.siteId],
      );
      // Rattachement automatique seulement s'il n'y a pas d'ambiguïté (une seule caisse active sur le site).
      const offlineRegisterId = activeRegisters.rows.length === 1 ? activeRegisters.rows[0].cash_register_id : null;

      let cashSessionId = existing.rows[0]?.cash_session_id ?? null;
      let serverOpenedAt = existing.rows[0]?.opened_at?.toISOString?.() ?? null;
      if (!cashSessionId) {
        const created = await client.query<{ cash_session_id: string; opened_at: Date }>(
          `
          INSERT INTO cash_sessions (
            tenant_id, site_id, user_id, cash_register_id, workstation_id, workstation_name,
            opening_balance, status, notes, opened_ip_address, device_uuid
          )
          VALUES ($1, $2, $3, $4, $5, $6, 0, 'OPEN', $7, NULL, $8)
          RETURNING cash_session_id, opened_at
          `,
          [
            user.tenantId,
            operation.siteId,
            operation.userId,
            offlineRegisterId,
            operation.workstationId,
            workstation.workstation_name,
            `OFFLINE_OPEN:${operation.offlineCashReference}${operation.note ? ` | ${operation.note}` : ''}`,
            operation.deviceId,
          ],
        );
        cashSessionId = created.rows[0]?.cash_session_id ?? null;
        serverOpenedAt = created.rows[0]?.opened_at?.toISOString?.() ?? null;
      }

      if (!cashSessionId) throw new BadRequestException('CASH_SESSION_OPEN_FAILED');

      await this.insertOfflineOpeningMovement(client, user, cashSessionId, operation, 'USD', operation.openingBalanceUsd);
      await this.insertOfflineOpeningMovement(client, user, cashSessionId, operation, 'CDF', operation.openingBalanceCdf);

      return {
        cashSessionId,
        sessionReference: operation.offlineCashReference,
        serverVersion: 1,
        serverOpenedAt,
      };
    });
  }

  async replayOfflineExpense(user: AuthUser, operation: SubmitPosCashExpenseOperation): Promise<OfflineCashReplayMovement> {
    await this.assertSiteAllowed(user, operation.siteId);
    return this.db.transaction(async (client) => {
      const cashSessionId = await this.resolveReplayCashSessionId(client, user, operation.siteId, operation.workstationId, operation.serverCashSessionId);
      if (!cashSessionId) throw new BadRequestException('CASH_SESSION_NOT_FOUND');

      const current = await client.query<{ cash_session_id: string }>(
        `SELECT cash_session_id FROM cash_sessions WHERE tenant_id = $1 AND cash_session_id = $2 AND status = 'OPEN' FOR UPDATE`,
        [user.tenantId, cashSessionId],
      );
      if (!current.rows[0]) throw new BadRequestException('CASH_SESSION_NOT_OPEN');

      const currencyId = await this.currencyIdByCode(client, operation.currency);
      const expenseNumber = `OFF-EXP-${Date.now()}`;
      const expense = await client.query<{ cash_expense_id: string }>(
        `
        INSERT INTO cash_expenses (
          tenant_id, cash_session_id, expense_number, expense_category, description,
          amount, currency_id, status, created_by, validated_by, validated_at
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,'VALIDATED',$8,$8,CURRENT_TIMESTAMP)
        RETURNING cash_expense_id
        `,
        [user.tenantId, cashSessionId, expenseNumber, operation.expenseCategory, operation.description, operation.amount, currencyId, user.userId],
      );

      const movement = await client.query<{ cash_movement_id: string }>(
        `
        INSERT INTO cash_movements (
          tenant_id, cash_session_id, movement_type, amount, currency_id,
          reference_type, reference_id, description, created_by
        )
        VALUES ($1,$2,'CASH_OUT',$3,$4,'CASH_EXPENSE',$5,$6,$7)
        RETURNING cash_movement_id
        `,
        [user.tenantId, cashSessionId, operation.amount, currencyId, expense.rows[0].cash_expense_id, operation.description, user.userId],
      );

      await client.query(
        `
        INSERT INTO audit_logs (tenant_id, user_id, table_name, record_id, action_type, new_value)
        VALUES ($1, $2, 'cash_expenses', $3, 'INSERT', $4::jsonb)
        `,
        [user.tenantId, user.userId, expense.rows[0].cash_expense_id, JSON.stringify({ expenseNumber, amount: operation.amount, status: 'VALIDATED', offline: true })],
      );

      await this.accounting.createAutomaticEntry(client, user, {
        journalCode: 'CAI',
        referenceType: 'CASH_EXPENSE',
        referenceId: expense.rows[0].cash_expense_id,
        description: `Depense caisse offline ${expenseNumber}`,
        lines: [
          { accountCode: '60', debit: operation.amount, description: operation.description },
          { accountCode: '57', credit: operation.amount, description: operation.description },
        ],
      });

      return {
        cashSessionId,
        cashMovementId: movement.rows[0].cash_movement_id,
        serverVersion: 1,
      };
    });
  }

  async replayOfflineCloseSession(user: AuthUser, operation: SubmitPosCashSessionCloseOperation): Promise<OfflineCashReplaySession> {
    await this.assertSiteAllowed(user, operation.siteId);
    return this.db.transaction(async (client) => {
      const cashSessionId = await this.resolveReplayCashSessionId(client, user, operation.siteId, operation.workstationId, operation.serverCashSessionId);
      if (!cashSessionId) throw new BadRequestException('CASH_SESSION_NOT_FOUND');

      const locked = await client.query<CashSessionRow>(
        `
        SELECT cs.cash_session_id, cs.tenant_id, cs.site_id, NULL::text AS site_name, cs.user_id,
               NULL::text AS user_name, cs.cash_register_id, NULL::text AS register_name,
               NULL::text AS register_currency_code, cs.workstation_id, cs.workstation_name,
               cs.opened_at, cs.closed_at, cs.opening_balance, cs.closing_balance,
               cs.expected_closing_balance, cs.difference_amount, cs.opened_ip_address, cs.closed_ip_address, cs.device_uuid,
               cs.counted_closing_balance_usd, cs.counted_closing_balance_cdf,
               cs.expected_closing_balance_usd, cs.expected_closing_balance_cdf,
               cs.closing_difference_usd, cs.closing_difference_cdf,
               cs.status, cs.notes,
             cs.opening_balance_usd, cs.opening_balance_cdf,
             cs.review_status, cs.review_reason, cs.reviewed_by, cs.reviewed_at, cs.review_note
        FROM cash_sessions cs
        WHERE cs.tenant_id = $1 AND cs.cash_session_id = $2
        FOR UPDATE OF cs
        `,
        [user.tenantId, cashSessionId],
      );
      const session = locked.rows[0];
      if (!session) throw new BadRequestException('CASH_SESSION_NOT_FOUND');
      if (session.status !== 'OPEN') throw new BadRequestException('CASH_SESSION_CLOSED_BEFORE_REPLAY');

      const expected = await this.calculateOfflineReplayExpected(client, user.tenantId, cashSessionId);
      const mismatchUsd = this.roundMoney(expected.usd - operation.expectedClosingUsd);
      const mismatchCdf = this.roundMoney(expected.cdf - operation.expectedClosingCdf);
      if (Math.abs(mismatchUsd) > 0.01 || Math.abs(mismatchCdf) > 0.01) {
        throw new BadRequestException('CASH_EXPECTED_BALANCE_MISMATCH');
      }

      const offlinePolicy = await loadCashPolicy(client, user.tenantId);
      const offlineNeedsReview = exceedsTolerance(operation.differenceUsd, operation.differenceCdf, offlinePolicy);

      await this.insertClosingDeclarationMovement(client, user, cashSessionId, operation, 'USD', operation.declaredClosingUsd);
      await this.insertClosingDeclarationMovement(client, user, cashSessionId, operation, 'CDF', operation.declaredClosingCdf);

      const closed = await client.query<{
        closed_at: Date | null;
        expected_closing_balance_usd: string | null;
        expected_closing_balance_cdf: string | null;
        counted_closing_balance_usd: string | null;
        counted_closing_balance_cdf: string | null;
        closing_difference_usd: string | null;
        closing_difference_cdf: string | null;
      }>(
        `
        UPDATE cash_sessions
        SET status = 'CLOSED',
            closed_at = CURRENT_TIMESTAMP,
            closing_balance = $3,
            expected_closing_balance = $4,
            difference_amount = $5,
            counted_closing_balance_usd = $6,
            counted_closing_balance_cdf = $7,
            expected_closing_balance_usd = $8,
            expected_closing_balance_cdf = $9,
            closing_difference_usd = $10,
            closing_difference_cdf = $11,
            validated_by = $12,
            validated_at = CURRENT_TIMESTAMP,
            notes = COALESCE($13, notes),
            review_status = $14,
            review_reason = $15
        WHERE tenant_id = $1 AND cash_session_id = $2
        RETURNING closed_at,
                  expected_closing_balance_usd,
                  expected_closing_balance_cdf,
                  counted_closing_balance_usd,
                  counted_closing_balance_cdf,
                  closing_difference_usd,
                  closing_difference_cdf
        `,
        [
          user.tenantId,
          cashSessionId,
          operation.declaredClosingUsd,
          expected.usd,
          operation.differenceUsd,
          operation.declaredClosingUsd,
          operation.declaredClosingCdf,
          expected.usd,
          expected.cdf,
          operation.differenceUsd,
          operation.differenceCdf,
          user.userId,
          operation.note ?? null,
          offlineNeedsReview ? 'PENDING' : 'NOT_REQUIRED',
          offlineNeedsReview ? (operation.note?.trim() || 'Écart déclaré hors ligne') : null,
        ],
      );

      await client.query(
        `
        INSERT INTO audit_logs (tenant_id, site_id, user_id, table_name, record_id, action_type, new_value, cash_session_id, workstation_id, workstation_name)
        VALUES ($1, $2, $3, 'cash_sessions', $4, 'VALIDATE', $5::jsonb, $4, $6, $7)
        `,
        [
          user.tenantId,
          operation.siteId,
          user.userId,
          cashSessionId,
          JSON.stringify({
            offlineCashReference: operation.offlineCashReference,
            declaredClosingUsd: operation.declaredClosingUsd,
            declaredClosingCdf: operation.declaredClosingCdf,
            expectedClosingUsd: expected.usd,
            expectedClosingCdf: expected.cdf,
            differenceUsd: operation.differenceUsd,
            differenceCdf: operation.differenceCdf,
          }),
          session.workstation_id,
          session.workstation_name,
        ],
      );

      return {
        cashSessionId,
        sessionReference: operation.offlineCashReference,
        serverVersion: 2,
        serverClosedAt: closed.rows[0]?.closed_at?.toISOString?.() ?? null,
        serverExpectedUsd: closed.rows[0]?.expected_closing_balance_usd ? Number(closed.rows[0].expected_closing_balance_usd) : expected.usd,
        serverExpectedCdf: closed.rows[0]?.expected_closing_balance_cdf ? Number(closed.rows[0].expected_closing_balance_cdf) : expected.cdf,
        serverDeclaredUsd: closed.rows[0]?.counted_closing_balance_usd ? Number(closed.rows[0].counted_closing_balance_usd) : operation.declaredClosingUsd,
        serverDeclaredCdf: closed.rows[0]?.counted_closing_balance_cdf ? Number(closed.rows[0].counted_closing_balance_cdf) : operation.declaredClosingCdf,
        serverDifferenceUsd: closed.rows[0]?.closing_difference_usd ? Number(closed.rows[0].closing_difference_usd) : operation.differenceUsd,
        serverDifferenceCdf: closed.rows[0]?.closing_difference_cdf ? Number(closed.rows[0].closing_difference_cdf) : operation.differenceCdf,
      };
    });
  }

  async getPolicy(user: AuthUser) {
    return loadCashPolicy(this.db as unknown as Parameters<typeof loadCashPolicy>[0], user.tenantId);
  }

  async suggestedFund(user: AuthUser, siteId: string, cashRegisterId?: string) {
    await this.assertSiteAllowed(user, siteId);
    const result = await this.db.query<{ cash_session_id: string; counted_usd: string | null; counted_cdf: string | null }>(
      `
      SELECT cash_session_id,
             counted_closing_balance_usd AS counted_usd,
             counted_closing_balance_cdf AS counted_cdf
      FROM cash_sessions
      WHERE tenant_id = $1 AND site_id = $2 AND status = 'CLOSED'
        AND counted_closing_balance_usd IS NOT NULL
        AND ($3::uuid IS NULL OR cash_register_id = $3::uuid)
      ORDER BY closed_at DESC NULLS LAST
      LIMIT 1
      `,
      [user.tenantId, siteId, cashRegisterId ?? null],
    );
    const row = result.rows[0];
    return {
      openingBalanceUsd: row ? Number(row.counted_usd ?? 0) : 0,
      openingBalanceCdf: row ? Number(row.counted_cdf ?? 0) : 0,
      fromCashSessionId: row?.cash_session_id ?? null,
    };
  }

  async findRegisters(user: AuthUser, siteId?: string) {
    const effectiveSiteId = user.siteId ?? siteId ?? null;
    const result = await this.db.query<{
      cash_register_id: string;
      site_id: string;
      register_code: string;
      register_name: string;
      currency_code: string | null;
      is_active: boolean;
      open_session_id: string | null;
      open_user_name: string | null;
      open_since: Date | null;
    }>(
      `
      SELECT cr.cash_register_id, cr.site_id, cr.register_code, cr.register_name, cur.currency_code, cr.is_active,
             os.cash_session_id AS open_session_id, u.full_name AS open_user_name, os.opened_at AS open_since
      FROM cash_registers cr
      LEFT JOIN currencies cur ON cur.currency_id = cr.currency_id
      LEFT JOIN cash_sessions os ON os.cash_register_id = cr.cash_register_id AND os.tenant_id = cr.tenant_id AND os.status = 'OPEN'
      LEFT JOIN users u ON u.user_id = os.user_id
      WHERE cr.tenant_id = $1 AND ($2::uuid IS NULL OR cr.site_id = $2::uuid)
      ORDER BY cr.site_id, cr.register_code
      `,
      [user.tenantId, effectiveSiteId],
    );
    return result.rows.map((row) => ({
      cashRegisterId: row.cash_register_id,
      siteId: row.site_id,
      registerCode: row.register_code,
      registerName: row.register_name,
      currencyCode: row.currency_code ?? 'USD',
      isActive: row.is_active,
      openSessionId: row.open_session_id,
      openUserName: row.open_user_name,
      openSince: row.open_since,
    }));
  }

  async createRegister(user: AuthUser, dto: CreateCashRegisterDto) {
    await this.assertSiteAllowed(user, dto.siteId);
    const created = await this.db.transaction(async (client) => {
      const id = await this.insertRegister(client, user, dto.siteId, dto.registerName.trim(), dto.currencyCode ?? 'USD');
      await client.query(
        `
        INSERT INTO audit_logs (tenant_id, site_id, user_id, table_name, record_id, action_type, new_value)
        VALUES ($1, $2, $3, 'cash_registers', $4, 'INSERT', $5::jsonb)
        `,
        [user.tenantId, dto.siteId, user.userId, id, JSON.stringify({ registerName: dto.registerName.trim(), currencyCode: dto.currencyCode ?? 'USD' })],
      );
      return id;
    });
    const all = await this.findRegisters(user, dto.siteId);
    return all.find((register) => register.cashRegisterId === created) ?? null;
  }

  async updateRegister(user: AuthUser, id: string, dto: UpdateCashRegisterDto) {
    await this.db.transaction(async (client) => {
      const current = await client.query<{ site_id: string; register_name: string; is_active: boolean }>(
        `SELECT site_id, register_name, is_active FROM cash_registers WHERE tenant_id = $1 AND cash_register_id = $2 FOR UPDATE`,
        [user.tenantId, id],
      );
      const register = current.rows[0];
      if (!register) throw new NotFoundException('CASH_REGISTER_NOT_FOUND');
      if (user.siteId && user.siteId !== register.site_id) throw new BadRequestException('SITE_NOT_ALLOWED');

      if (dto.isActive === false && register.is_active) {
        const open = await client.query<{ total: string }>(
          `SELECT COUNT(*)::int AS total FROM cash_sessions WHERE tenant_id = $1 AND cash_register_id = $2 AND status = 'OPEN'`,
          [user.tenantId, id],
        );
        if (Number(open.rows[0]?.total ?? 0) > 0) throw new ConflictException('CASH_REGISTER_IN_USE');
      }
      try {
        await client.query(
          `
          UPDATE cash_registers
          SET register_name = COALESCE($3, register_name),
              is_active = COALESCE($4, is_active)
          WHERE tenant_id = $1 AND cash_register_id = $2
          `,
          [user.tenantId, id, dto.registerName?.trim() ?? null, dto.isActive ?? null],
        );
      } catch (error) {
        if ((error as { code?: string }).code === '23505') throw new ConflictException('CASH_REGISTER_NAME_ALREADY_EXISTS');
        throw error;
      }
      await client.query(
        `
        INSERT INTO audit_logs (tenant_id, site_id, user_id, table_name, record_id, action_type, old_value, new_value)
        VALUES ($1, $2, $3, 'cash_registers', $4, 'UPDATE', $5::jsonb, $6::jsonb)
        `,
        [
          user.tenantId,
          register.site_id,
          user.userId,
          id,
          JSON.stringify({ registerName: register.register_name, isActive: register.is_active }),
          JSON.stringify({ registerName: dto.registerName?.trim() ?? register.register_name, isActive: dto.isActive ?? register.is_active }),
        ],
      );
    });
    const rows = await this.findRegisters(user);
    return rows.find((register) => register.cashRegisterId === id) ?? null;
  }

  async reviewSession(user: AuthUser, id: string, dto: ReviewCashSessionDto, ipAddress?: string) {
    const note = dto.note?.trim() || null;
    if (dto.decision === 'REJECTED' && (!note || note.length < 3)) throw new BadRequestException('CASH_REVIEW_NOTE_REQUIRED');
    await this.db.transaction(async (client) => {
      const locked = await client.query<{
        site_id: string;
        user_id: string;
        status: string;
        review_status: string;
        closed_by_user: string | null;
        workstation_id: string | null;
        workstation_name: string | null;
      }>(
        `
        SELECT site_id, user_id, status, review_status, validated_by AS closed_by_user, workstation_id, workstation_name
        FROM cash_sessions
        WHERE tenant_id = $1 AND cash_session_id = $2 AND ($3::uuid IS NULL OR site_id = $3::uuid)
        FOR UPDATE
        `,
        [user.tenantId, id, user.siteId ?? null],
      );
      const session = locked.rows[0];
      if (!session) throw new NotFoundException('CASH_SESSION_NOT_FOUND');
      if (session.status !== 'CLOSED') throw new BadRequestException('CASH_SESSION_NOT_CLOSED');
      if (session.review_status !== 'PENDING') throw new BadRequestException('CASH_REVIEW_NOT_PENDING');
      // Contrôle à deux personnes : ni le caissier de la session, ni celui qui l'a clôturée ne peuvent valider l'écart.
      if (session.user_id === user.userId || session.closed_by_user === user.userId) {
        throw new BadRequestException('CASH_REVIEW_SAME_USER');
      }
      await client.query(
        `
        UPDATE cash_sessions
        SET review_status = $3, reviewed_by = $4, reviewed_at = CURRENT_TIMESTAMP, review_note = $5
        WHERE tenant_id = $1 AND cash_session_id = $2
        `,
        [user.tenantId, id, dto.decision, user.userId, note],
      );
      await client.query(
        `
        INSERT INTO audit_logs (
          tenant_id, site_id, user_id, table_name, record_id, action_type, new_value, cash_session_id, workstation_id, workstation_name, ip_address
        )
        VALUES ($1, $2, $3, 'cash_sessions', $4, 'VALIDATE', $5::jsonb, $4, $6, $7, $8)
        `,
        [
          user.tenantId,
          session.site_id,
          user.userId,
          id,
          JSON.stringify({ review: dto.decision, note }),
          session.workstation_id,
          session.workstation_name,
          ipAddress ?? null,
        ],
      );
    });
    return this.findSessionById(user, id);
  }

  private async insertRegister(client: Queryable, user: AuthUser, siteId: string, name: string, currencyCode: 'USD' | 'CDF') {
    const currencyId = await this.currencyIdByCode(client, currencyCode);
    const next = await client.query<{ next: number }>(
      `
      SELECT COALESCE(MAX(NULLIF(regexp_replace(register_code, '\\D', '', 'g'), '')::int), 0) + 1 AS next
      FROM cash_registers
      WHERE tenant_id = $1 AND site_id = $2
      `,
      [user.tenantId, siteId],
    );
    try {
      const created = await client.query<{ cash_register_id: string }>(
        `
        INSERT INTO cash_registers (tenant_id, site_id, register_code, register_name, currency_id, is_active)
        VALUES ($1, $2, $3, $4, $5, true)
        RETURNING cash_register_id
        `,
        [user.tenantId, siteId, `CAISSE-${next.rows[0]?.next ?? 1}`, name, currencyId],
      );
      return created.rows[0].cash_register_id;
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new ConflictException('CASH_REGISTER_NAME_ALREADY_EXISTS');
      throw error;
    }
  }

  /**
   * Une session est toujours rattachée à une caisse. Si le site n'a qu'une caisse active, elle est choisie ;
   * si le site n'en a aucune, « Caisse principale » est créée ; s'il y en a plusieurs, le choix est obligatoire.
   */
  private async resolveRegisterForOpen(client: Queryable, user: AuthUser, siteId: string, requestedId?: string) {
    if (requestedId) {
      const found = await client.query<{ cash_register_id: string; currency_code: string | null }>(
        `
        SELECT cr.cash_register_id, cur.currency_code
        FROM cash_registers cr
        LEFT JOIN currencies cur ON cur.currency_id = cr.currency_id
        WHERE cr.tenant_id = $1 AND cr.site_id = $2 AND cr.cash_register_id = $3 AND cr.is_active = true
        `,
        [user.tenantId, siteId, requestedId],
      );
      if (!found.rows[0]) throw new BadRequestException('CASH_REGISTER_NOT_IN_TENANT');
      return found.rows[0];
    }
    const active = await client.query<{ cash_register_id: string; currency_code: string | null }>(
      `
      SELECT cr.cash_register_id, cur.currency_code
      FROM cash_registers cr
      LEFT JOIN currencies cur ON cur.currency_id = cr.currency_id
      WHERE cr.tenant_id = $1 AND cr.site_id = $2 AND cr.is_active = true
      ORDER BY cr.register_code
      `,
      [user.tenantId, siteId],
    );
    if (active.rows.length === 1) return active.rows[0];
    if (active.rows.length > 1) throw new BadRequestException('CASH_REGISTER_REQUIRED');
    const id = await this.insertRegister(client, user, siteId, 'Caisse principale', 'USD');
    return { cash_register_id: id, currency_code: 'USD' as string | null };
  }

  private async findSessionById(user: AuthUser, id: string) {
    const result = await this.db.query<CashSessionRow>(
      `
      SELECT cs.cash_session_id, cs.tenant_id, cs.site_id, s.site_name, cs.user_id,
             u.full_name AS user_name, cs.cash_register_id, cr.register_name,
             cur.currency_code AS register_currency_code,
             cs.workstation_id, cs.workstation_name,
             cs.opened_at, cs.closed_at, cs.opening_balance, cs.closing_balance,
             cs.expected_closing_balance, cs.difference_amount,
             cs.opened_ip_address, cs.closed_ip_address, cs.device_uuid,
             cs.counted_closing_balance_usd, cs.counted_closing_balance_cdf,
             cs.expected_closing_balance_usd, cs.expected_closing_balance_cdf,
             cs.closing_difference_usd, cs.closing_difference_cdf,
             cs.status, cs.notes,
             cs.opening_balance_usd, cs.opening_balance_cdf,
             cs.review_status, cs.review_reason, cs.reviewed_by, cs.reviewed_at, cs.review_note
      FROM cash_sessions cs
      JOIN sites s ON s.site_id = cs.site_id AND s.tenant_id = cs.tenant_id
      LEFT JOIN users u ON u.user_id = cs.user_id AND u.tenant_id = cs.tenant_id
      LEFT JOIN cash_registers cr ON cr.cash_register_id = cs.cash_register_id AND cr.tenant_id = cs.tenant_id
      LEFT JOIN currencies cur ON cur.currency_id = cr.currency_id
      WHERE cs.tenant_id = $1 AND cs.cash_session_id = $2
        AND ($3::uuid IS NULL OR cs.site_id = $3::uuid)
      LIMIT 1
      `,
      [user.tenantId, id, user.siteId ?? null],
    );
    return result.rows[0] ? this.toSession(result.rows[0]) : null;
  }

  private async assertSiteAllowed(user: AuthUser, siteId: string) {
    if (user.siteId && user.siteId !== siteId) throw new BadRequestException('SITE_NOT_ALLOWED');
    const result = await this.db.query<{ total: string }>(
      `SELECT COUNT(*)::int AS total FROM sites WHERE tenant_id = $1 AND site_id = $2 AND is_active = true`,
      [user.tenantId, siteId],
    );
    if (Number(result.rows[0]?.total ?? 0) !== 1) throw new BadRequestException('SITE_NOT_IN_TENANT');
  }

  private async assertCashRegister(user: AuthUser, siteId: string, cashRegisterId: string) {
    const result = await this.db.query<{ total: string }>(
      `
      SELECT COUNT(*)::int AS total
      FROM cash_registers
      WHERE tenant_id = $1 AND site_id = $2 AND cash_register_id = $3 AND is_active = true
      `,
      [user.tenantId, siteId, cashRegisterId],
    );
    if (Number(result.rows[0]?.total ?? 0) !== 1) throw new BadRequestException('CASH_REGISTER_NOT_IN_TENANT');
  }

  private async assertWorkstation(user: AuthUser, siteId: string, workstationId: string) {
    const result = await this.db.query<{ workstation_id: string; workstation_name: string }>(
      `
      SELECT workstation_id, workstation_name
      FROM pos_workstations
      WHERE tenant_id = $1 AND site_id = $2 AND workstation_id = $3 AND is_active = true
      `,
      [user.tenantId, siteId, workstationId],
    );
    if (!result.rows[0]) throw new BadRequestException('WORKSTATION_NOT_IN_TENANT');
    return result.rows[0];
  }

  private async defaultCurrencyId(client: Queryable) {
    const result = await client.query<{ currency_id: string }>(
      `SELECT currency_id FROM currencies WHERE currency_code = 'USD' OR is_default = true ORDER BY is_default DESC LIMIT 1`,
    );
    if (!result.rows[0]) throw new BadRequestException('CURRENCY_NOT_FOUND');
    return result.rows[0].currency_id;
  }

  private async currencyIdByCode(client: Queryable, currencyCode: 'USD' | 'CDF') {
    const result = await client.query<{ currency_id: string }>(
      `SELECT currency_id FROM currencies WHERE currency_code = $1 LIMIT 1`,
      [currencyCode],
    );
    if (!result.rows[0]) throw new BadRequestException('CURRENCY_NOT_FOUND');
    return result.rows[0].currency_id;
  }

  private async resolveReplayCashSessionId(
    client: Queryable,
    user: AuthUser,
    siteId: string,
    workstationId: string,
    explicitCashSessionId?: string | null,
  ) {
    if (explicitCashSessionId) {
      const result = await client.query<{ cash_session_id: string }>(
        `SELECT cash_session_id FROM cash_sessions WHERE tenant_id = $1 AND cash_session_id = $2 LIMIT 1`,
        [user.tenantId, explicitCashSessionId],
      );
      return result.rows[0]?.cash_session_id ?? null;
    }
    const result = await client.query<{ cash_session_id: string }>(
      `
      SELECT cash_session_id
      FROM cash_sessions
      WHERE tenant_id = $1
        AND site_id = $2
        AND user_id = $3
        AND workstation_id = $4
        AND status = 'OPEN'
      ORDER BY opened_at DESC
      LIMIT 1
      `,
      [user.tenantId, siteId, user.userId, workstationId],
    );
    return result.rows[0]?.cash_session_id ?? null;
  }

  private async insertOfflineOpeningMovement(
    client: Queryable,
    user: AuthUser,
    cashSessionId: string,
    operation: SubmitPosCashSessionOpenOperation,
    currencyCode: 'USD' | 'CDF',
    amount: number,
  ) {
    if (!(amount > 0)) return;
    const currencyId = await this.currencyIdByCode(client, currencyCode);
    await client.query(
      `
      INSERT INTO cash_movements (
        tenant_id, cash_session_id, movement_type, amount, currency_id,
        reference_type, reference_id, description, created_by
      )
      VALUES ($1, $2, 'CASH_IN', $3, $4, 'POS_SYNC_OPERATION', $5, $6, $7)
      `,
      [
        user.tenantId,
        cashSessionId,
        amount,
        currencyId,
        operation.operationId,
        `Ouverture offline ${operation.offlineCashReference} ${currencyCode}`,
        user.userId,
      ],
    );
  }

  private async insertClosingDeclarationMovement(
    client: Queryable,
    user: AuthUser,
    cashSessionId: string,
    operation: SubmitPosCashSessionCloseOperation,
    currencyCode: 'USD' | 'CDF',
    amount: number,
  ) {
    void client;
    void user;
    void cashSessionId;
    void operation;
    void currencyCode;
    void amount;
  }

  private async calculateOfflineReplayExpected(client: Queryable, tenantId: string, cashSessionId: string) {
    const result = await client.query<{
      opening_usd: string;
      opening_cdf: string;
      sales_usd: string;
      sales_cdf: string;
      expenses_usd: string;
      expenses_cdf: string;
      refunds_usd: string;
      refunds_cdf: string;
    }>(
      `
      SELECT
        COALESCE(SUM(CASE
          WHEN cm.movement_type = 'CASH_IN'
           AND cm.reference_type = 'POS_SYNC_OPERATION'
           AND cm.description ILIKE 'Ouverture offline %'
           AND cur.currency_code = 'USD'
          THEN cm.amount ELSE 0 END), 0)::numeric AS opening_usd,
        COALESCE(SUM(CASE
          WHEN cm.movement_type = 'CASH_IN'
           AND cm.reference_type = 'POS_SYNC_OPERATION'
           AND cm.description ILIKE 'Ouverture offline %'
           AND cur.currency_code = 'CDF'
          THEN cm.amount ELSE 0 END), 0)::numeric AS opening_cdf,
        COALESCE(SUM(CASE WHEN cm.movement_type IN ('SALE_PAYMENT', 'SALE_CASH_IN') AND cur.currency_code = 'USD' THEN cm.amount ELSE 0 END), 0)::numeric AS sales_usd,
        COALESCE(SUM(CASE WHEN cm.movement_type IN ('SALE_PAYMENT', 'SALE_CASH_IN') AND cur.currency_code = 'CDF' THEN cm.amount ELSE 0 END), 0)::numeric AS sales_cdf,
        COALESCE(SUM(CASE WHEN cm.movement_type IN ('EXPENSE', 'EXPENSE_OUT', 'CASH_OUT') AND cur.currency_code = 'USD' THEN cm.amount ELSE 0 END), 0)::numeric AS expenses_usd,
        COALESCE(SUM(CASE WHEN cm.movement_type IN ('EXPENSE', 'EXPENSE_OUT', 'CASH_OUT') AND cur.currency_code = 'CDF' THEN cm.amount ELSE 0 END), 0)::numeric AS expenses_cdf,
        COALESCE(SUM(CASE WHEN cm.movement_type = 'REFUND_OUT' AND cur.currency_code = 'USD' THEN cm.amount ELSE 0 END), 0)::numeric AS refunds_usd,
        COALESCE(SUM(CASE WHEN cm.movement_type = 'REFUND_OUT' AND cur.currency_code = 'CDF' THEN cm.amount ELSE 0 END), 0)::numeric AS refunds_cdf
      FROM cash_movements cm
      LEFT JOIN currencies cur ON cur.currency_id = cm.currency_id
      WHERE cm.tenant_id = $1 AND cm.cash_session_id = $2
      `,
      [tenantId, cashSessionId],
    );
    const row = result.rows[0];
    return {
      usd: this.roundMoney(Number(row?.opening_usd ?? 0) + Number(row?.sales_usd ?? 0) - Number(row?.expenses_usd ?? 0) - Number(row?.refunds_usd ?? 0)),
      cdf: this.roundMoney(Number(row?.opening_cdf ?? 0) + Number(row?.sales_cdf ?? 0) - Number(row?.expenses_cdf ?? 0) - Number(row?.refunds_cdf ?? 0)),
    };
  }

  private toSession(row: CashSessionRow) {
    const registerCurrencyCode = row.register_currency_code ?? 'USD';
    const openingBalance = Number(row.opening_balance);
    const openingBalanceUsd = row.opening_balance_usd !== null && row.opening_balance_usd !== undefined
      ? Number(row.opening_balance_usd)
      : (registerCurrencyCode === 'CDF' ? 0 : openingBalance);
    const openingBalanceCdf = row.opening_balance_cdf !== null && row.opening_balance_cdf !== undefined
      ? Number(row.opening_balance_cdf)
      : (registerCurrencyCode === 'CDF' ? openingBalance : 0);
    const expectedClosingBalanceUsd = row.expected_closing_balance_usd === null
      ? (registerCurrencyCode === 'CDF' ? 0 : Number(row.expected_closing_balance))
      : Number(row.expected_closing_balance_usd);
    const expectedClosingBalanceCdf = row.expected_closing_balance_cdf === null
      ? (registerCurrencyCode === 'CDF' ? Number(row.expected_closing_balance) : 0)
      : Number(row.expected_closing_balance_cdf);
    const countedClosingBalanceUsd = row.counted_closing_balance_usd === null
      ? (registerCurrencyCode === 'CDF' ? 0 : Number(row.closing_balance ?? 0))
      : Number(row.counted_closing_balance_usd);
    const countedClosingBalanceCdf = row.counted_closing_balance_cdf === null
      ? (registerCurrencyCode === 'CDF' ? Number(row.closing_balance ?? 0) : 0)
      : Number(row.counted_closing_balance_cdf);
    const closingDifferenceUsd = row.closing_difference_usd === null
      ? (registerCurrencyCode === 'CDF' ? 0 : Number(row.difference_amount))
      : Number(row.closing_difference_usd);
    const closingDifferenceCdf = row.closing_difference_cdf === null
      ? (registerCurrencyCode === 'CDF' ? Number(row.difference_amount) : 0)
      : Number(row.closing_difference_cdf);
    return {
      cashSessionId: row.cash_session_id,
      tenantId: row.tenant_id,
      siteId: row.site_id,
      siteName: row.site_name,
      userId: row.user_id,
      userName: row.user_name,
      cashRegisterId: row.cash_register_id,
      registerName: row.register_name,
      registerCurrencyCode,
      workstationId: row.workstation_id,
      workstationName: row.workstation_name,
      sessionLabel: `${row.user_name ?? 'Utilisateur'} • ${row.workstation_name ?? 'Poste non renseigne'} • ${row.status === 'OPEN' ? 'Ouverte' : 'Fermee'}`,
      openedAt: row.opened_at,
      closedAt: row.closed_at,
      openedIpAddress: row.opened_ip_address,
      closedIpAddress: row.closed_ip_address,
      deviceUuid: row.device_uuid,
      openingBalance,
      openingBalanceUsd,
      openingBalanceCdf,
      closingBalance: row.closing_balance === null ? null : Number(row.closing_balance),
      expectedClosingBalance: Number(row.expected_closing_balance),
      differenceAmount: Number(row.difference_amount),
      countedClosingBalanceUsd,
      countedClosingBalanceCdf,
      expectedClosingBalanceUsd,
      expectedClosingBalanceCdf,
      closingDifferenceUsd,
      closingDifferenceCdf,
      status: row.status,
      notes: row.notes,
      reviewStatus: row.review_status ?? 'NOT_REQUIRED',
      reviewReason: row.review_reason ?? null,
      reviewedBy: row.reviewed_by ?? null,
      reviewedAt: row.reviewed_at ?? null,
      reviewNote: row.review_note ?? null,
    };
  }

  private countedBalancesByCurrency(dto: CloseCashSessionDto, registerCurrencyCode: string | null) {
    if (
      dto.countedClosingBalance === undefined
      && dto.countedClosingBalanceUsd === undefined
      && dto.countedClosingBalanceCdf === undefined
    ) {
      throw new BadRequestException('COUNTED_CLOSING_BALANCE_REQUIRED');
    }
    const primaryCurrency = registerCurrencyCode === 'CDF' ? 'CDF' : 'USD';
    const legacyValue = Number(dto.countedClosingBalance ?? 0);
    return {
      usd: this.roundMoney(Number(dto.countedClosingBalanceUsd ?? (primaryCurrency === 'USD' ? legacyValue : 0))),
      cdf: this.roundMoney(Number(dto.countedClosingBalanceCdf ?? (primaryCurrency === 'CDF' ? legacyValue : 0))),
    };
  }

  private openingBalancesByCurrency(
    openingBalance: string,
    registerCurrencyCode: string | null,
    explicit?: { usd: string | null; cdf: string | null },
  ) {
    if (explicit && (explicit.usd !== null || explicit.cdf !== null)) {
      return { usd: Number(explicit.usd ?? 0), cdf: Number(explicit.cdf ?? 0) };
    }
    const opening = Number(openingBalance);
    return {
      usd: registerCurrencyCode === 'CDF' ? 0 : opening,
      cdf: registerCurrencyCode === 'CDF' ? opening : 0,
    };
  }

  private roundMoney(value: number) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private toMovement(row: CashMovementRow) {
    return {
      cashMovementId: row.cash_movement_id,
      cashSessionId: row.cash_session_id,
      movementDate: row.movement_date,
      movementType: row.movement_type,
      amount: Number(row.amount),
      currencyId: row.currency_id,
      currencyCode: row.currency_code,
      currencySymbol: row.currency_symbol,
      referenceType: row.reference_type,
      referenceId: row.reference_id,
      description: row.description,
      createdBy: row.created_by,
    };
  }
}
