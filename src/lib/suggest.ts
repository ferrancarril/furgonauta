import { defaultOptionsFilter, type OptionsFilter } from "@mantine/core";

/**
 * Para las casillas que sugieren pero dejan escribir otra cosa (proveedor, gasolinera, motivo):
 * si lo escrito ya es una de las sugerencias, al volver a pulsar se ven todas, como en una lista
 * normal; al escribir otra cosa, se filtran.
 */
export const showAllWhenChosen: OptionsFilter = (input) => {
  const chosen = input.options.some((o) => "value" in o && o.label.toLowerCase() === input.search.trim().toLowerCase());
  return chosen ? input.options : defaultOptionsFilter(input);
};
