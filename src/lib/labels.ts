import type { AbsenceKind, ContractType, ExpenseCategory, FuelType, Role } from "../api";

export const FUEL_LABEL: Record<FuelType, string> = {
  diesel: "Diésel",
  gasolina: "Gasolina",
  electrico: "Eléctrico",
  hibrido: "Híbrido",
  glp: "GLP",
  gnc: "Gas natural (GNC)",
  otro: "Otro",
};

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  mantenimiento: "Mantenimiento",
  reparacion: "Reparación",
  neumaticos: "Neumáticos",
  itv: "ITV",
  peajes: "Peajes",
  parking: "Parking",
  multas: "Multas",
  seguros: "Seguros (otros)",
  impuestos: "Impuestos y tasas",
  lavado: "Lavado",
  telefonia: "Teléfono",
  gestoria: "Gestoría",
  material: "Material y herramientas",
  otros: "Otros",
};

/** Categorías que normalmente van asociadas a un vehículo. */
export const VEHICLE_CATEGORIES: ExpenseCategory[] = [
  "mantenimiento", "reparacion", "neumaticos", "itv", "peajes", "parking", "multas", "lavado",
];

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
  baja: "Baja médica",
  permiso: "Permiso",
  otro: "Otro",
};

/** Colores de Mantine por tipo de ausencia (siempre acompañados de su etiqueta). */
export const ABSENCE_COLOR: Record<AbsenceKind, string> = {
  vacaciones: "blue",
  baja: "red",
  permiso: "grape",
  otro: "gray",
};

export const toOptions = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
