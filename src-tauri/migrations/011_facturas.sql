-- Facturas: quién factura (emisores: el jefe como autónomo, su sociedad, otra empresa…), a quién
-- (clientes), plantillas para las facturas de cada mes y las facturas.
-- Porcentajes en centésimas (2100 = 21 %). Importes en céntimos.
-- Una factura emitida no se puede cambiar ni borrar (solo marcarla como cobrada): los errores se
-- corrigen con una factura rectificativa, que va en su propia serie.

CREATE TABLE invoice_issuers (
    id                INTEGER PRIMARY KEY,
    name              TEXT    NOT NULL,
    tax_id            TEXT,
    address           TEXT,
    phone             TEXT,
    email             TEXT,
    iban              TEXT,
    -- Lo que va delante del número: «», «2026-», «A»…
    series            TEXT    NOT NULL DEFAULT '',
    next_number       INTEGER NOT NULL DEFAULT 1 CHECK (next_number >= 1),
    rect_series       TEXT    NOT NULL DEFAULT 'R',
    next_rect_number  INTEGER NOT NULL DEFAULT 1 CHECK (next_rect_number >= 1),
    vat_bp            INTEGER NOT NULL DEFAULT 2100 CHECK (vat_bp BETWEEN 0 AND 10000),
    irpf_bp           INTEGER NOT NULL DEFAULT 0 CHECK (irpf_bp BETWEEN 0 AND 10000),
    color             TEXT    NOT NULL DEFAULT 'azul'
                      CHECK (color IN ('azul', 'verde', 'granate', 'naranja', 'gris', 'morado')),
    -- Texto al pie: registro mercantil, forma de pago…
    footer            TEXT,
    active            INTEGER NOT NULL DEFAULT 1,
    created_at        TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE invoice_clients (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL,
    tax_id      TEXT,
    address     TEXT,
    email       TEXT,
    notes       TEXT,
    active      INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Las líneas van en JSON: [{"description": …, "quantityCentis": 100, "unitPriceCents": …}].
CREATE TABLE invoice_templates (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL,
    issuer_id   INTEGER NOT NULL REFERENCES invoice_issuers (id),
    client_id   INTEGER REFERENCES invoice_clients (id),
    lines       TEXT    NOT NULL DEFAULT '[]',
    vat_bp      INTEGER NOT NULL DEFAULT 2100 CHECK (vat_bp BETWEEN 0 AND 10000),
    irpf_bp     INTEGER NOT NULL DEFAULT 0 CHECK (irpf_bp BETWEEN 0 AND 10000),
    notes       TEXT,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE invoices (
    id              INTEGER PRIMARY KEY,
    issuer_id       INTEGER NOT NULL REFERENCES invoice_issuers (id),
    client_id       INTEGER NOT NULL REFERENCES invoice_clients (id),
    status          TEXT    NOT NULL DEFAULT 'borrador' CHECK (status IN ('borrador', 'emitida')),
    -- Se pone al emitirla; los borradores no tienen número.
    number          TEXT,
    issue_date      TEXT    NOT NULL,
    due_date        TEXT,
    lines           TEXT    NOT NULL DEFAULT '[]',
    vat_bp          INTEGER NOT NULL DEFAULT 2100 CHECK (vat_bp BETWEEN 0 AND 10000),
    irpf_bp         INTEGER NOT NULL DEFAULT 0 CHECK (irpf_bp BETWEEN 0 AND 10000),
    base_cents      INTEGER NOT NULL DEFAULT 0,
    vat_cents       INTEGER NOT NULL DEFAULT 0,
    irpf_cents      INTEGER NOT NULL DEFAULT 0,
    total_cents     INTEGER NOT NULL DEFAULT 0,
    notes           TEXT,
    rectifies_id    INTEGER REFERENCES invoices (id),
    rectify_reason  TEXT,
    -- Copia de los datos del emisor y del cliente al emitirla (JSON), para que la factura no cambie
    -- aunque luego cambie una dirección.
    issuer_data     TEXT,
    client_data     TEXT,
    issued_at       TEXT,
    paid_on         TEXT,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE (issuer_id, number)
);

CREATE INDEX invoices_date ON invoices (issue_date);

CREATE TRIGGER invoices_issued_are_locked BEFORE UPDATE ON invoices
WHEN OLD.status = 'emitida' AND (
    NEW.issuer_id IS NOT OLD.issuer_id OR NEW.client_id IS NOT OLD.client_id
    OR NEW.status IS NOT OLD.status OR NEW.number IS NOT OLD.number
    OR NEW.issue_date IS NOT OLD.issue_date OR NEW.due_date IS NOT OLD.due_date
    OR NEW.lines IS NOT OLD.lines OR NEW.vat_bp IS NOT OLD.vat_bp OR NEW.irpf_bp IS NOT OLD.irpf_bp
    OR NEW.base_cents IS NOT OLD.base_cents OR NEW.vat_cents IS NOT OLD.vat_cents
    OR NEW.irpf_cents IS NOT OLD.irpf_cents OR NEW.total_cents IS NOT OLD.total_cents
    OR NEW.notes IS NOT OLD.notes OR NEW.rectifies_id IS NOT OLD.rectifies_id
    OR NEW.rectify_reason IS NOT OLD.rectify_reason
    OR NEW.issuer_data IS NOT OLD.issuer_data OR NEW.client_data IS NOT OLD.client_data
    OR NEW.issued_at IS NOT OLD.issued_at)
BEGIN
    SELECT RAISE(ABORT, 'Una factura emitida no se puede cambiar: haz una factura rectificativa');
END;

CREATE TRIGGER invoices_issued_are_kept BEFORE DELETE ON invoices
WHEN OLD.status = 'emitida'
BEGIN
    SELECT RAISE(ABORT, 'Una factura emitida no se puede borrar: haz una factura rectificativa');
END;
