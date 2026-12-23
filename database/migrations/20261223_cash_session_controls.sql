-- Caisse : fonds USD/FC, validation des écarts de clôture.
-- Migration additive : aucune donnée existante n'est modifiée, aucune colonne supprimée.

ALTER TABLE cash_sessions
  ADD COLUMN IF NOT EXISTS opening_balance_usd NUMERIC(18,2) CHECK (opening_balance_usd IS NULL OR opening_balance_usd >= 0),
  ADD COLUMN IF NOT EXISTS opening_balance_cdf NUMERIC(18,2) CHECK (opening_balance_cdf IS NULL OR opening_balance_cdf >= 0),
  ADD COLUMN IF NOT EXISTS review_status VARCHAR(20) NOT NULL DEFAULT 'NOT_REQUIRED'
    CHECK (review_status IN ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED')),
  ADD COLUMN IF NOT EXISTS review_reason TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS review_note TEXT;

CREATE INDEX IF NOT EXISTS idx_cash_sessions_review_pending
  ON cash_sessions (tenant_id, site_id)
  WHERE review_status = 'PENDING';

-- Une seule caisse enregistrée active par nom et par site.
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_registers_site_name_active
  ON cash_registers (tenant_id, site_id, lower(register_name))
  WHERE is_active = true;

-- Le responsable (MANAGER) valide les écarts de caisse et gère les caisses de son site,
-- comme le propriétaire (ADMIN, qui a déjà ces droits).
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM roles r
JOIN permissions p ON p.permission_code IN ('cash_sessions.validate', 'cash_registers.create')
WHERE r.role_name = 'MANAGER'
ON CONFLICT DO NOTHING;
