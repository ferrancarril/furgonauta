// Quién va en cada vehículo un día, con las sustituciones aplicadas. Es la misma regla que
// `teams::people_on` y `teams::of_vehicle_on` en el programa: una sustitución va por encima de los
// equipos fijos; esos días su vehículo y las personas que lleva salen de su equipo fijo.
import type { Team } from "../api";

const covers = (t: Team, date: string) => t.startDate <= date && (t.endDate == null || t.endDate >= date);

function day(teams: Team[], date: string) {
  const active = teams.filter((t) => covers(t, date));
  const substitutions = active.filter((t) => t.kind === "sustitucion");
  const fixed = active.filter((t) => t.kind === "fijo");
  const borrowed = new Set(substitutions.flatMap((s) => [s.driverId, ...(s.helperId != null ? [s.helperId] : [])]));
  const replaced = new Set(substitutions.map((s) => s.vehicleId));
  return { substitutions, fixed, borrowed, replaced };
}

/** En qué equipo está cada persona ese día. */
export function peopleOn(teams: Team[], date: string): Map<number, Team> {
  const { substitutions, fixed, borrowed, replaced } = day(teams, date);
  const out = new Map<number, Team>();
  for (const t of fixed) {
    if (replaced.has(t.vehicleId)) continue;
    for (const id of [t.driverId, t.helperId]) if (id != null && !borrowed.has(id)) out.set(id, t);
  }
  for (const s of substitutions) {
    out.set(s.driverId, s);
    if (s.helperId != null) out.set(s.helperId, s);
  }
  return out;
}

/** El equipo que lleva cada vehículo ese día (sin la gente que está prestada a una sustitución). */
export function vehiclesOn(teams: Team[], date: string): Map<number, Team> {
  const { substitutions, fixed, borrowed, replaced } = day(teams, date);
  const out = new Map<number, Team>();
  for (const t of fixed) {
    if (replaced.has(t.vehicleId) || borrowed.has(t.driverId)) continue;
    const helperGone = t.helperId != null && borrowed.has(t.helperId);
    out.set(t.vehicleId, helperGone ? { ...t, helperId: null, helperName: null } : t);
  }
  for (const s of substitutions) out.set(s.vehicleId, s);
  return out;
}

/** Ese día, ¿la sustitución tapa este equipo fijo, o le quita a alguien? */
export function coveredBy(teams: Team[], fixedTeam: Team, date: string): Team[] {
  if (!covers(fixedTeam, date)) return [];
  const people = [fixedTeam.driverId, fixedTeam.helperId].filter((x): x is number => x != null);
  return day(teams, date).substitutions.filter(
    (s) => s.vehicleId === fixedTeam.vehicleId || people.includes(s.driverId) || (s.helperId != null && people.includes(s.helperId)),
  );
}
