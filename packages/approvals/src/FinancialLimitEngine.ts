import type { FinancialLimitScope, PgClientLike, PgPoolLike } from '@ai-employee/shared';
import { safeUUID } from '@ai-employee/shared';

/**
 * Exact integer cêntimos arithmetic (100 cêntimos = 1,00 Kz) — ZERO binary float persistence.
 */
export function parseAmountToCentimos(raw: string | number | bigint): bigint {
  if (typeof raw === 'bigint') {
    if (raw < 0n) throw new Error('INVALID_AMOUNT: Negative monetary amount is forbidden.');
    return raw;
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      throw new Error('INVALID_AMOUNT: Monetary amount must be a finite non-negative number.');
    }
    const fixed = raw.toFixed(2);
    const [intPart, decPart] = fixed.split('.');
    return BigInt(intPart) * 100n + BigInt(decPart || '0');
  }
  if (typeof raw === 'string') {
    let cleaned = raw.trim().replace(/kz|aoa|\s+/gi, '');
    if (!cleaned) throw new Error('INVALID_AMOUNT: Empty monetary string.');
    if (cleaned.startsWith('-')) throw new Error('INVALID_AMOUNT: Negative monetary amount is forbidden.');
    // Support both PT/AO format "1.250.000,50" and dot-decimal "1250000.50"
    if (cleaned.includes(',') && cleaned.includes('.')) {
      if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
        cleaned = cleaned.replace(/\./g, '').replace(',', '.');
      } else {
        cleaned = cleaned.replace(/,/g, '');
      }
    } else if (cleaned.includes(',')) {
      cleaned = cleaned.replace(',', '.');
    }
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
      throw new Error(`INVALID_AMOUNT: Invalid monetary format '${raw}'.`);
    }
    const [intPart, decPart = ''] = cleaned.split('.');
    return BigInt(intPart) * 100n + BigInt(decPart.padEnd(2, '0'));
  }
  throw new Error('INVALID_AMOUNT: Unsupported monetary value type.');
}

export function parseCentimosExact(raw: string | number | bigint): bigint {
  if (typeof raw === 'bigint') {
    if (raw < 0n) throw new Error('INVALID_CENTIMOS: Negative monetary amount in cêntimos is forbidden.');
    return raw;
  }
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw) || raw < 0) {
      throw new Error(`INVALID_CENTIMOS: Expected non-negative safe integer in cêntimos, received '${raw}'.`);
    }
    return BigInt(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) {
      throw new Error(`INVALID_CENTIMOS: Expected unsigned integer digits in cêntimos, received '${raw}'.`);
    }
    return BigInt(trimmed);
  }
  throw new Error('INVALID_CENTIMOS: Unsupported cêntimos value type.');
}

export function formatCentimosKz(centimos: bigint | number | string): string {
  const val = typeof centimos === 'bigint' ? centimos : BigInt(String(centimos || '0'));
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const intStr = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const decStr = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${intStr},${decStr} Kz`;
}

/**
 * Computes financial period keys (day, ISO week, month) strictly in Africa/Luanda (UTC+1, no DST).
 */
export function getLuandaPeriodKeys(date: Date = new Date()): { day: string; week: string; month: string; timezone: 'Africa/Luanda' } {
  const luandaMs = date.getTime() + 60 * 60 * 1000; // Africa/Luanda is permanent UTC+1
  const d = new Date(luandaMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dayNum = String(d.getUTCDate()).padStart(2, '0');

  // ISO week calculation on UTC-shifted date
  const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const isoDay = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - isoDay);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);

  return {
    day: `${y}-${m}-${dayNum}`,
    week: `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`,
    month: `${y}-${m}`,
    timezone: 'Africa/Luanda'
  };
}

export interface UpsertLimitInput {
  id?: string;
  tenantId: string;
  scopeType: FinancialLimitScope;
  scopeId: string;
  operationType?: string | null;
  currency?: string;
  unitLimitCentimos?: string | number | bigint | null;
  dailyLimitCentimos?: string | number | bigint | null;
  weeklyLimitCentimos?: string | number | bigint | null;
  monthlyLimitCentimos?: string | number | bigint | null;
  requireApprovalAboveCentimos?: string | number | bigint | null;
  validFrom?: string | null;
  validUntil?: string | null;
  ownerId?: string | null;
  updatedBy: string;
}

export interface ReserveLimitInput {
  tenantId: string;
  amountCentimos: string | number | bigint;
  currency?: string;
  roleKey?: string;
  department?: string;
  userId?: string;
  operationType?: string;
  beneficiary?: string;
  approvalId?: string;
  taskId?: string;
  idempotencyKey?: string;
  payloadHash?: string;
  referenceDate?: Date;
}

export class FinancialLimitEngine {
  private pool: PgPoolLike;

  constructor(pool: PgPoolLike) {
    if (!pool) {
      throw new Error('POSTGRES_REQUIRED: FinancialLimitEngine strictly requires a real PostgreSQL pool.');
    }
    this.pool = pool;
  }

  private async withTx<T>(fn: (client: PgClientLike) => Promise<T>): Promise<T> {
    if (typeof this.pool.connect !== 'function') {
      throw new Error('POSTGRES_TX_REQUIRED: Pool does not support transactional clients.');
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  private toOptCentimos(val: string | number | bigint | null | undefined): string | null {
    if (val === undefined || val === null || val === '') return null;
    return parseCentimosExact(val).toString();
  }

  public async upsertPolicy(input: UpsertLimitInput): Promise<Record<string, any>> {
    const currency = (input.currency || 'AOA').toUpperCase();
    if (currency !== 'AOA' && currency !== 'USD' && currency !== 'EUR') {
      throw new Error(`UNSUPPORTED_CURRENCY: ${currency}`);
    }

    const unit = this.toOptCentimos(input.unitLimitCentimos);
    const daily = this.toOptCentimos(input.dailyLimitCentimos);
    const weekly = this.toOptCentimos(input.weeklyLimitCentimos);
    const monthly = this.toOptCentimos(input.monthlyLimitCentimos);
    const apprAbove = this.toOptCentimos(input.requireApprovalAboveCentimos);

    return this.withTx(async client => {
      if (input.id) {
        const cur = await client.query(
          `SELECT * FROM financial_limit_policies WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [input.id, input.tenantId]
        );
        if (!cur.rows.length) throw new Error('LIMIT_POLICY_NOT_FOUND');
        const prev = cur.rows[0];
        const upd = await client.query(
          `UPDATE financial_limit_policies
           SET unit_limit_centimos = $1, daily_limit_centimos = $2, weekly_limit_centimos = $3,
               monthly_limit_centimos = $4, require_approval_above_centimos = $5,
               valid_from = $6, valid_until = $7, owner_id = $8, updated_by = $9,
               version = version + 1, previous_values_json = $10::jsonb, updated_at = NOW()
           WHERE id = $11 AND tenant_id = $12
           RETURNING *`,
          [
            unit, daily, weekly, monthly, apprAbove,
            input.validFrom ?? null, input.validUntil ?? null, input.ownerId ?? prev.owner_id,
            input.updatedBy, JSON.stringify(prev), input.id, input.tenantId
          ]
        );
        return upd.rows[0];
      }

      const id = `flim_${safeUUID()}`;
      const ins = await client.query(
        `INSERT INTO financial_limit_policies (
          id, tenant_id, scope_type, scope_id, operation_type, currency,
          unit_limit_centimos, daily_limit_centimos, weekly_limit_centimos, monthly_limit_centimos,
          timezone, require_approval_above_centimos, status, valid_from, valid_until, owner_id, updated_by, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Africa/Luanda',$11,'ACTIVE',$12,$13,$14,$15,1)
        RETURNING *`,
        [
          id, input.tenantId, input.scopeType, input.scopeId, input.operationType ?? null, currency,
          unit, daily, weekly, monthly, apprAbove, input.validFrom ?? null, input.validUntil ?? null,
          input.ownerId ?? input.updatedBy, input.updatedBy
        ]
      );
      return ins.rows[0];
    });
  }

  public async suspendPolicy(limitId: string, tenantId: string, actorId: string): Promise<Record<string, any>> {
    const res = await this.pool.query(
      `UPDATE financial_limit_policies
       SET status = 'SUSPENDED', updated_by = $1, version = version + 1, updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3
       RETURNING *`,
      [actorId, limitId, tenantId]
    );
    if (!res.rows.length) throw new Error('LIMIT_POLICY_NOT_FOUND');
    return res.rows[0];
  }

  public async upsertFxPolicy(params: {
    tenantId: string;
    fromCurrency: string;
    toCurrency?: string;
    rate: number | string;
    source: string;
    effectiveAt?: string;
    expiresAt?: string | null;
    createdBy: string;
  }): Promise<Record<string, any>> {
    const numericRate = Number(params.rate);
    if (!Number.isFinite(numericRate) || numericRate <= 0) {
      throw new Error('INVALID_FX_RATE: Rate must be positive.');
    }
    const res = await this.pool.query(
      `INSERT INTO fx_conversion_policies (
        id, tenant_id, from_currency, to_currency, rate, source, effective_at, expires_at, status, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ACTIVE',$9)
      RETURNING *`,
      [
        `fx_${safeUUID()}`, params.tenantId, params.fromCurrency.toUpperCase(),
        (params.toCurrency || 'AOA').toUpperCase(), numericRate.toFixed(6),
        params.source, params.effectiveAt || new Date().toISOString(),
        params.expiresAt ?? null, params.createdBy
      ]
    );
    return res.rows[0];
  }

  public async resolveAmountInAoa(
    tenantId: string,
    amountCentimos: bigint,
    currency: string
  ): Promise<{ aoaCentimos: bigint; fxAuthorized: boolean; fxRateUsed?: string }> {
    const cur = currency.toUpperCase();
    if (cur === 'AOA') {
      return { aoaCentimos: amountCentimos, fxAuthorized: true };
    }
    const fxRes = await this.pool.query(
      `SELECT rate FROM fx_conversion_policies
       WHERE tenant_id = $1 AND from_currency = $2 AND to_currency = 'AOA' AND status = 'ACTIVE'
         AND effective_at <= NOW() AND (expires_at IS NULL OR expires_at >= NOW())
       ORDER BY effective_at DESC LIMIT 1`,
      [tenantId, cur]
    );
    if (!fxRes.rows.length) {
      return { aoaCentimos: 0n, fxAuthorized: false };
    }
    const rateStr = String(fxRes.rows[0].rate);
    const rateScaled = BigInt(Math.round(Number(rateStr) * 1_000_000));
    // Half-up rounding to integer cêntimos
    const converted = (amountCentimos * rateScaled + 500_000n) / 1_000_000n;
    return { aoaCentimos: converted, fxAuthorized: true, fxRateUsed: rateStr };
  }

  /**
   * Atomically validates ALL matching limits (tenant, dept, employee, user, op, beneficiary)
   * using SELECT ... FOR UPDATE on financial_limit_policies so concurrent requests can NEVER overspend.
   */
  public async reserveLimitAtomic(input: ReserveLimitInput): Promise<{
    reserved: boolean;
    replayed?: boolean;
    reservations: Array<Record<string, any>>;
    limitExceeded?: { scopeType: string; scopeId: string; period: string; limitCentimos: string; usedCentimos: string; requestedCentimos: string; reason: string };
  }> {
    const rawCentimos = parseCentimosExact(input.amountCentimos);
    if (rawCentimos <= 0n) {
      throw new Error('INVALID_AMOUNT: Reservation amount must be greater than 0,00 Kz.');
    }
    const currency = (input.currency || 'AOA').toUpperCase();
    const fx = await this.resolveAmountInAoa(input.tenantId, rawCentimos, currency);
    if (!fx.fxAuthorized) {
      return {
        reserved: false,
        reservations: [],
        limitExceeded: {
          scopeType: 'FX_POLICY',
          scopeId: currency,
          period: 'FX',
          limitCentimos: '0',
          usedCentimos: '0',
          requestedCentimos: rawCentimos.toString(),
          reason: `Operação em ${currency} bloqueada: sem política de conversão autorizada para AOA.`
        }
      };
    }
    const amountAoaCentimos = fx.aoaCentimos;
    const periods = getLuandaPeriodKeys(input.referenceDate || new Date());

    return this.withTx(async client => {
      if (input.idempotencyKey) {
        const prevRes = await client.query(
          `SELECT * FROM financial_limit_reservations WHERE tenant_id = $1 AND idempotency_key LIKE $2`,
          [input.tenantId, `${input.idempotencyKey}%`]
        );
        if (prevRes.rows.length > 0) {
          return { reserved: true, replayed: true, reservations: prevRes.rows };
        }
      }

      // Lock ALL active policies for this tenant deterministically ordered by id to avoid deadlocks
      const polRes = await client.query(
        `SELECT * FROM financial_limit_policies
         WHERE tenant_id = $1 AND status = 'ACTIVE' AND currency = 'AOA'
           AND (valid_from IS NULL OR valid_from <= NOW())
           AND (valid_until IS NULL OR valid_until >= NOW())
         ORDER BY id ASC
         FOR UPDATE`,
        [input.tenantId]
      );

      const matching = polRes.rows.filter(p => {
        if (p.operation_type && input.operationType && p.operation_type !== input.operationType && p.operation_type !== '*') {
          return false;
        }
        switch (p.scope_type) {
          case 'TENANT': return true;
          case 'DEPARTMENT': return Boolean(input.department && p.scope_id === input.department);
          case 'EMPLOYEE': return Boolean(input.roleKey && p.scope_id === input.roleKey);
          case 'USER': return Boolean(input.userId && p.scope_id === input.userId);
          case 'OPERATION': return Boolean(input.operationType && p.scope_id === input.operationType);
          case 'BENEFICIARY': return Boolean(input.beneficiary && p.scope_id === input.beneficiary);
          default: return false;
        }
      });

      if (matching.length === 0) {
        return {
          reserved: false,
          reservations: [],
          limitExceeded: {
            scopeType: 'TENANT',
            scopeId: input.tenantId,
            period: 'MISSING',
            limitCentimos: '0',
            usedCentimos: '0',
            requestedCentimos: amountAoaCentimos.toString(),
            reason: 'Nenhum limite financeiro em AOA configurado para esta empresa/operação.'
          }
        };
      }

      // Check every matching policy (unit, daily, weekly, monthly)
      for (const p of matching) {
        if (p.unit_limit_centimos !== null && p.unit_limit_centimos !== undefined) {
          const unitLimit = BigInt(String(p.unit_limit_centimos));
          if (amountAoaCentimos > unitLimit) {
            return {
              reserved: false,
              reservations: [],
              limitExceeded: {
                scopeType: p.scope_type,
                scopeId: p.scope_id,
                period: 'UNIT',
                limitCentimos: unitLimit.toString(),
                usedCentimos: '0',
                requestedCentimos: amountAoaCentimos.toString(),
                reason: `Valor ${formatCentimosKz(amountAoaCentimos)} excede limite unitário ${formatCentimosKz(unitLimit)} (${p.scope_type}:${p.scope_id}).`
              }
            };
          }
        }

        const checks: Array<{ field: string; col: string; key: string; label: string }> = [
          { field: 'daily_limit_centimos', col: 'period_day', key: periods.day, label: 'DAILY' },
          { field: 'weekly_limit_centimos', col: 'period_week', key: periods.week, label: 'WEEKLY' },
          { field: 'monthly_limit_centimos', col: 'period_month', key: periods.month, label: 'MONTHLY' }
        ];

        for (const ck of checks) {
          if (p[ck.field] === null || p[ck.field] === undefined) continue;
          const cap = BigInt(String(p[ck.field]));
          const sumRes = await client.query(
            `SELECT COALESCE(SUM(amount_centimos), 0)::text AS total
             FROM financial_limit_reservations
             WHERE tenant_id = $1 AND limit_id = $2 AND ${ck.col} = $3
               AND status IN ('RESERVED','CONSUMED','RECONCILIATION_REQUIRED')`,
            [input.tenantId, p.id, ck.key]
          );
          const used = BigInt(String(sumRes.rows[0]?.total || '0'));
          if (used + amountAoaCentimos > cap) {
            return {
              reserved: false,
              reservations: [],
              limitExceeded: {
                scopeType: p.scope_type,
                scopeId: p.scope_id,
                period: ck.label,
                limitCentimos: cap.toString(),
                usedCentimos: used.toString(),
                requestedCentimos: amountAoaCentimos.toString(),
                reason: `Limite ${ck.label} ultrapassado (${p.scope_type}:${p.scope_id}): utilizado/reservado ${formatCentimosKz(used)} + pedido ${formatCentimosKz(amountAoaCentimos)} > limite ${formatCentimosKz(cap)}.`
              }
            };
          }
        }
      }

      // All checks passed atomically — insert reservation for every matching limit
      const inserted: Array<Record<string, any>> = [];
      for (const p of matching) {
        const resId = `fres_${safeUUID()}`;
        const idemKey = input.idempotencyKey ? `${input.idempotencyKey}::${p.id}` : null;
        const ins = await client.query(
          `INSERT INTO financial_limit_reservations (
            id, limit_id, tenant_id, approval_id, task_id, role_key, department, user_id,
            operation_type, beneficiary, amount_centimos, currency, period_day, period_week,
            period_month, status, idempotency_key, payload_hash
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'AOA',$12,$13,$14,'RESERVED',$15,$16)
          RETURNING *`,
          [
            resId, p.id, input.tenantId, input.approvalId ?? null, input.taskId ?? null,
            input.roleKey ?? null, input.department ?? null, input.userId ?? null,
            input.operationType ?? null, input.beneficiary ?? null, amountAoaCentimos.toString(),
            periods.day, periods.week, periods.month, idemKey, input.payloadHash ?? null
          ]
        );
        inserted.push(ins.rows[0]);
      }

      return { reserved: true, reservations: inserted };
    });
  }

  public async linkReservationToApproval(
    tenantId: string,
    reservationId: string,
    approvalId: string
  ): Promise<Record<string, any> | null> {
    const res = await this.pool.query(
      `UPDATE financial_limit_reservations
       SET approval_id = $1, updated_at = NOW()
       WHERE tenant_id = $2 AND id = $3
       RETURNING *`,
      [approvalId, tenantId, reservationId]
    );
    return res.rows[0] ?? null;
  }

  public async transitionReservationByApproval(
    tenantId: string,
    approvalId: string,
    status: 'CONSUMED' | 'RELEASED' | 'RECONCILIATION_REQUIRED'
  ): Promise<number> {
    const res = await this.pool.query(
      `UPDATE financial_limit_reservations
       SET status = $1, updated_at = NOW()
       WHERE tenant_id = $2 AND approval_id = $3 AND status IN ('RESERVED','RECONCILIATION_REQUIRED')`,
      [status, tenantId, approvalId]
    );
    return Number(res.rowCount || 0);
  }

  public async transitionReservationById(
    tenantId: string,
    reservationId: string,
    status: 'CONSUMED' | 'RELEASED' | 'RECONCILIATION_REQUIRED'
  ): Promise<Record<string, any> | null> {
    const res = await this.pool.query(
      `UPDATE financial_limit_reservations
       SET status = $1, updated_at = NOW()
       WHERE tenant_id = $2 AND id = $3
       RETURNING *`,
      [status, tenantId, reservationId]
    );
    return res.rows[0] ?? null;
  }

  public async listPoliciesWithUsage(tenantId: string, referenceDate: Date = new Date()): Promise<Array<Record<string, any>>> {
    const periods = getLuandaPeriodKeys(referenceDate);
    const res = await this.pool.query(
      `SELECT p.*,
        COALESCE((SELECT SUM(r.amount_centimos) FROM financial_limit_reservations r
          WHERE r.limit_id = p.id AND r.period_day = $2 AND r.status = 'CONSUMED'), 0)::text AS used_day_centimos,
        COALESCE((SELECT SUM(r.amount_centimos) FROM financial_limit_reservations r
          WHERE r.limit_id = p.id AND r.period_day = $2 AND r.status IN ('RESERVED','RECONCILIATION_REQUIRED')), 0)::text AS reserved_day_centimos,
        COALESCE((SELECT SUM(r.amount_centimos) FROM financial_limit_reservations r
          WHERE r.limit_id = p.id AND r.period_week = $3 AND r.status IN ('CONSUMED','RESERVED','RECONCILIATION_REQUIRED')), 0)::text AS committed_week_centimos,
        COALESCE((SELECT SUM(r.amount_centimos) FROM financial_limit_reservations r
          WHERE r.limit_id = p.id AND r.period_month = $4 AND r.status IN ('CONSUMED','RESERVED','RECONCILIATION_REQUIRED')), 0)::text AS committed_month_centimos
       FROM financial_limit_policies p
       WHERE p.tenant_id = $1
       ORDER BY p.created_at DESC`,
      [tenantId, periods.day, periods.week, periods.month]
    );
    return res.rows.map(row => {
      const dailyCap = row.daily_limit_centimos !== null ? BigInt(String(row.daily_limit_centimos)) : null;
      const usedDay = BigInt(String(row.used_day_centimos || '0'));
      const reservedDay = BigInt(String(row.reserved_day_centimos || '0'));
      const remDay = dailyCap !== null ? dailyCap - usedDay - reservedDay : null;
      return {
        ...row,
        periodDay: periods.day,
        periodWeek: periods.week,
        periodMonth: periods.month,
        remaining_day_centimos: remDay !== null ? remDay.toString() : null
      };
    });
  }
}
