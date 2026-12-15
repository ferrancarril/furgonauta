// Apartados del recorrido, en el orden en que se ven en el recorrido completo.
import type { TourChapter } from "../types";
import { chapter as analisis } from "./analisis";
import { chapter as combustible } from "./combustible";
import { chapter as copias } from "./copias";
import { chapter as documentos } from "./documentos";
import { chapter as equipos } from "./equipos";
import { chapter as facturas } from "./facturas";
import { chapter as gastos } from "./gastos";
import { chapter as general } from "./general";
import { chapter as importar } from "./importar";
import { chapter as inicio } from "./inicio";
import { chapter as km } from "./km";
import { chapter as trabajadores } from "./trabajadores";
import { chapter as vacaciones } from "./vacaciones";
import { chapter as vehiculos } from "./vehiculos";

export const CHAPTERS: TourChapter[] = [
  general,
  inicio,
  km,
  combustible,
  gastos,
  facturas,
  analisis,
  vehiculos,
  trabajadores,
  equipos,
  vacaciones,
  documentos,
  importar,
  copias,
];
