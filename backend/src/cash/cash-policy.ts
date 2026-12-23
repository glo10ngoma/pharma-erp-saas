export type CashPolicy = {
  toleranceUsd: number;
  toleranceCdf: number;
  maxSessionHours: number;
};

export const DEFAULT_CASH_POLICY: CashPolicy = {
  toleranceUsd: 1,
  toleranceCdf: 2300,
  maxSessionHours: 24,
};

type Queryable = {
  query: <T = any>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
};

const KEYS = {
  toleranceUsd: 'CASH_TOLERANCE_USD',
  toleranceCdf: 'CASH_TOLERANCE_CDF',
  maxSessionHours: 'CASH_MAX_SESSION_HOURS',
} as const;

function positiveOrDefault(raw: string | undefined, fallback: number) {
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/**
 * Règles de caisse d'un tenant : tolérance d'écart à la clôture et durée maximale d'une session.
 * Valeurs par défaut : 1 USD, 2 300 FC, 24 h. Elles peuvent être surchargées dans tenant_settings
 * (CASH_TOLERANCE_USD, CASH_TOLERANCE_CDF, CASH_MAX_SESSION_HOURS).
 */
export async function loadCashPolicy(client: Queryable, tenantId: string): Promise<CashPolicy> {
  const result = await client.query<{ setting_key: string; setting_value: string }>(
    `SELECT setting_key, setting_value FROM tenant_settings WHERE tenant_id = $1 AND setting_key = ANY($2::text[])`,
    [tenantId, Object.values(KEYS)],
  );
  const byKey = new Map(result.rows.map((row) => [row.setting_key, row.setting_value]));
  const maxHours = positiveOrDefault(byKey.get(KEYS.maxSessionHours), DEFAULT_CASH_POLICY.maxSessionHours);
  return {
    toleranceUsd: positiveOrDefault(byKey.get(KEYS.toleranceUsd), DEFAULT_CASH_POLICY.toleranceUsd),
    toleranceCdf: positiveOrDefault(byKey.get(KEYS.toleranceCdf), DEFAULT_CASH_POLICY.toleranceCdf),
    maxSessionHours: maxHours > 0 ? maxHours : DEFAULT_CASH_POLICY.maxSessionHours,
  };
}

export function exceedsTolerance(differenceUsd: number, differenceCdf: number, policy: CashPolicy) {
  return Math.abs(differenceUsd) > policy.toleranceUsd + 1e-9 || Math.abs(differenceCdf) > policy.toleranceCdf + 1e-9;
}
