-- Más datos del vehículo.
ALTER TABLE vehicles ADD COLUMN fuel_type TEXT NOT NULL DEFAULT 'diesel'
    CHECK (fuel_type IN ('diesel', 'gasolina', 'electrico', 'hibrido', 'glp', 'gnc', 'otro'));
-- Número de bastidor (VIN).
ALTER TABLE vehicles ADD COLUMN vin TEXT;
-- Masa máxima autorizada: por encima de 3.500 kg hace falta carnet C.
ALTER TABLE vehicles ADD COLUMN mma_kg INTEGER CHECK (mma_kg > 0);
-- Compra (vehículos propios).
ALTER TABLE vehicles ADD COLUMN purchase_date TEXT;
ALTER TABLE vehicles ADD COLUMN purchase_price_cents INTEGER CHECK (purchase_price_cents >= 0);

-- En los vehículos propios financiados, monthly_cost_cents es la letra y
-- contract_start / contract_end son el inicio y el último pago de la financiación.
-- Así el coste fijo deja de contarse solo cuando se termina de pagar.
