import type { AbsenceKind, ContractType, DocumentOwner, ExpenseCategory, FuelType, Payment, Role } from "../api";

export const FUEL_LABEL: Record<FuelType, string> = {
  diesel: "Diésel",
  gasolina: "Gasolina",
  electrico: "Eléctrico",
  hibrido: "Híbrido",
  glp: "GLP",
  gnc: "Gas natural (GNC)",
  otro: "Otro",
};

/** Mismos nombres y orden que `expenses::CATEGORIES` en Rust (Excel e importación). */
export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  mantenimiento: "Mantenimiento",
  reparacion: "Reparación",
  neumaticos: "Neumáticos",
  itv: "ITV",
  tacografo: "Tacógrafo",
  adblue: "AdBlue y aditivos",
  peajes: "Peajes",
  parking: "Parking",
  lavado: "Lavado",
  multas: "Multas",
  seguros: "Seguros (otros)",
  impuestos: "Impuestos y tasas",
  alquiler_vehiculos: "Alquiler de vehículos",
  danos: "Daños y reclamaciones",
  dietas: "Dietas y comidas",
  formacion: "Formación",
  telefonia: "Teléfono",
  suministros: "Luz, agua y suministros",
  alquiler_local: "Alquiler de nave o local",
  gestoria: "Gestoría",
  bancos: "Bancos y comisiones",
  material: "Material y herramientas",
  otros: "Otros",
};

/** Categorías que normalmente van asociadas a un vehículo. */
export const VEHICLE_CATEGORIES: ExpenseCategory[] = [
  "mantenimiento", "reparacion", "neumaticos", "itv", "tacografo", "adblue", "peajes", "parking", "multas", "lavado",
];

/** Categorías que un trabajador suele pagar con el efectivo que se le entrega. */
export const CASH_CATEGORIES: ExpenseCategory[] = ["peajes", "parking", "lavado", "dietas", "adblue", "material", "otros"];

export const PAYMENT_LABEL: Record<Payment, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  otro: "Otro",
};

export const CATEGORY_OPTIONS = (Object.keys(CATEGORY_LABEL) as ExpenseCategory[]).map((value) => ({
  value,
  label: CATEGORY_LABEL[value],
}));

export const ROLE_LABEL: Record<Role, string> = {
  conductor: "Conductor",
  ayudante: "Ayudante / mozo",
  oficina: "Oficina",
  otro: "Otro",
};

export const CONTRACT_LABEL: Record<ContractType, string> = {
  indefinido: "Indefinido",
  temporal: "Temporal",
  fijo_discontinuo: "Fijo discontinuo",
  autonomo: "Autónomo",
  otro: "Otro",
};

export const ABSENCE_LABEL: Record<AbsenceKind, string> = {
  vacaciones: "Vacaciones",
  asuntos_propios: "Asuntos propios",
  permiso: "Permiso retribuido",
  baja: "Baja médica",
  nacimiento: "Nacimiento y cuidado de menor",
  no_retribuido: "Permiso sin sueldo",
  otro: "Otro",
};

/** Colores de Mantine por tipo de ausencia (siempre acompañados de su etiqueta). */
export const ABSENCE_COLOR: Record<AbsenceKind, string> = {
  vacaciones: "blue",
  asuntos_propios: "cyan",
  permiso: "grape",
  baja: "red",
  nacimiento: "pink",
  no_retribuido: "yellow",
  otro: "gray",
};

export const toOptions = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));

/** Tipos de documento que se proponen según de quién sea (en el vehículo, cada uno con su sitio). */
export const DOCUMENT_TYPES: Record<DocumentOwner, string[]> = {
  vehiculo: [
    "Permiso de circulación",
    "Ficha técnica",
    "Contrato de renting",
    "Contrato de leasing",
    "Póliza de seguro",
    "Tarjeta de transporte",
    "Informe de ITV",
    "Certificado del tacógrafo",
    "Factura de compra",
    "Contrato de financiación",
    "Parte de accidente",
    "Garantía",
    "Otro",
  ],
  trabajador: [
    "DNI / NIE",
    "Carnet de conducir",
    "CAP",
    "Tarjeta de tacógrafo",
    "Contrato de trabajo",
    "Nómina",
    "Reconocimiento médico",
    "Formación (PRL, cursos…)",
    "Entrega de EPIs y uniforme",
    "Baja / parte médico",
    "Finiquito",
    "Otro",
  ],
  empresa: [
    "Contrato con cliente",
    "Autorización de transporte",
    "Escrituras",
    "CIF / NIF",
    "Póliza de seguro",
    "Seguro de mercancías",
    "Prevención de riesgos laborales",
    "Certificado de Hacienda",
    "Certificado de la Seguridad Social",
    "Contrato de alquiler (nave, local)",
    "Licencias y permisos",
    "Otro",
  ],
};
