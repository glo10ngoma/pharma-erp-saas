-- Fournisseurs et clients : le code doit être unique PAR ORGANISATION (les codes
-- FRN-000001 / CLI-000001 sont générés séparément pour chaque organisation).
-- Migration additive : on élargit l'unicité, aucune donnée n'est modifiée.
ALTER TABLE suppliers DROP CONSTRAINT IF EXISTS suppliers_supplier_code_key;
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_customer_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_suppliers_tenant_code ON suppliers (tenant_id, supplier_code);
CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_tenant_code ON customers (tenant_id, customer_code);
