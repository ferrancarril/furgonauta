import type { AbsenceKind } from "../api";

/**
 * Motivos habituales de cada tipo de ausencia, con lo que da la ley como mínimo
 * (Estatuto de los Trabajadores, art. 37, tras las reformas de 2023 y 2024). El convenio
 * puede mejorarlo. `days` permite proponer la fecha de fin; `working` dice si se cuentan
 * días laborables (saltando días libres y festivos) o naturales.
 */
export interface LeaveReason {
  reason: string;
  note: string;
  days?: number;
  working?: boolean;
}

export const LEAVE_REASONS: Partial<Record<AbsenceKind, LeaveReason[]>> = {
  permiso: [
    {
      reason: "Matrimonio o registro de pareja de hecho",
      days: 15,
      working: false,
      note: "15 días naturales (art. 37.3.a).",
    },
    {
      reason: "Fallecimiento de un familiar",
      days: 2,
      working: true,
      note: "2 días, o 4 si hay que desplazarse. Cónyuge, pareja de hecho o familiares hasta 2.º grado (art. 37.3.b bis).",
    },
    {
      reason: "Accidente, enfermedad grave u hospitalización de un familiar",
      days: 5,
      working: true,
      note:
        "5 días. También operación sin ingreso que necesite reposo en casa. Cónyuge, pareja de hecho, familiares hasta 2.º grado o quien conviva y necesite cuidados (art. 37.3.b).",
    },
    { reason: "Traslado de domicilio", days: 1, working: true, note: "1 día (art. 37.3.c)." },
    {
      reason: "Fuerza mayor (urgencia familiar)",
      note: "Hasta 4 días al año, por horas o días, por motivos familiares urgentes e imprevisibles (art. 37.9).",
    },
    {
      reason: "No se puede llegar al trabajo (catástrofe o alerta)",
      days: 4,
      working: true,
      note: "Hasta 4 días cuando las autoridades limitan los desplazamientos o hay riesgo grave, p. ej. por una DANA (art. 37.3.g).",
    },
    { reason: "Deber público (votar, juicio, jurado…)", note: "El tiempo indispensable (art. 37.3.d)." },
    { reason: "Exámenes prenatales o preparación al parto", note: "El tiempo indispensable (art. 37.3.f)." },
    { reason: "Consulta médica", note: "No está en el Estatuto: depende del convenio." },
  ],
  baja: [
    { reason: "Enfermedad común", note: "Baja por incapacidad temporal. Se cuenta en días naturales." },
    { reason: "Accidente no laboral", note: "Se cuenta en días naturales." },
    { reason: "Accidente de trabajo", note: "Avisa a la gestoría y a la mutua cuanto antes." },
    { reason: "Enfermedad profesional", note: "Avisa a la gestoría y a la mutua." },
    { reason: "Riesgo durante el embarazo o la lactancia", note: "Lo gestiona la mutua." },
  ],
  nacimiento: [
    { reason: "Nacimiento", note: "Lo paga la Seguridad Social. La gestoría lo tramita y confirma la duración." },
    { reason: "Adopción, guarda o acogimiento", note: "Lo paga la Seguridad Social. La gestoría lo tramita." },
  ],
  no_retribuido: [
    { reason: "Permiso sin sueldo", note: "Acordado con la empresa: no cobra esos días." },
    { reason: "Permiso parental", note: "Para cuidar de hijos menores de 8 años. La gestoría confirma si se paga." },
    { reason: "Excedencia", note: "Suspensión del contrato. Avisa a la gestoría." },
  ],
};

/** Texto de ayuda de cada tipo, para cuando no hay motivo elegido. */
export const KIND_HELP: Partial<Record<AbsenceKind, string>> = {
  vacaciones: "Se descuentan de sus días de vacaciones del año.",
  asuntos_propios: "Días de libre disposición, solo si los da el convenio. Se descuentan de los que tenga en su ficha.",
  permiso: "Permisos pagados que da la ley o el convenio. El convenio puede dar más días que la ley.",
  baja: "Las bajas se cuentan en días naturales, como la Seguridad Social.",
  nacimiento: "Suspensión del contrato que paga la Seguridad Social.",
  no_retribuido: "Días sin sueldo.",
};
