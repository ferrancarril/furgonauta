import { IconFileDescription } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "documentos",
  title: "Documentos",
  summary: "Guardar papeles (seguros, contratos, carnets…) y que avise antes de que caduquen.",
  icon: IconFileDescription,
  page: "documentos",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "documentos-cabecera",
      title: "Tus papeles, a mano",
      body:
        "Aquí guardas los papeles de la empresa, de cada vehículo y de cada trabajador: pólizas, permisos de circulación, contratos, DNI, carnets… Vale cualquier archivo: un PDF, una foto, un Word o un Excel.\n\nLa aplicación guarda su propia copia del archivo, así que no pasa nada si luego borras o mueves el tuyo. Y entra en la copia de seguridad del USB.",
    },
    {
      id: "arrastrar",
      since: "0.2.0",
      target: "documentos-cabecera",
      title: "Arrastrar un archivo",
      body:
        "La forma más rápida: arrastra el archivo desde una carpeta o desde el correo y suéltalo encima de esta pantalla. Se abre el formulario con ese archivo ya puesto.",
    },
    {
      id: "filtro",
      since: "0.2.0",
      target: "documentos-filtro",
      title: "Ver solo los de uno",
      body:
        "Elige aquí la empresa, un vehículo o un trabajador para ver solo sus papeles. Con la **x** vuelves a verlos todos.\n\nDesde **Vehículos** y **Trabajadores**, la opción **Documentos** de cada uno te trae aquí con sus papeles ya filtrados.",
    },
    {
      id: "filtros",
      since: "0.4.0",
      target: "documentos-filtros",
      title: "Buscar entre muchos papeles",
      body:
        "Arriba eliges si quieres ver los de **Vehículos**, los de **Trabajadores** o los de la **Empresa**. Al lado puedes quedarte con un tipo, por ejemplo solo las pólizas, o con los que **ya han caducado** o **caducan pronto**.\n\nEn **Buscar** escribe cualquier palabra: un nombre, una matrícula o algo del título. Debajo dice cuántos salen, y **Quitar filtros** los vuelve a enseñar todos.",
    },
    {
      id: "lista",
      since: "0.2.0",
      target: "documentos-lista",
      title: "La lista",
      body:
        "Cada documento con su dueño, su tipo y su fecha de caducidad. La fecha sale en **naranja** si caduca en menos de 30 días y en **rojo** si ya ha caducado.\n\n**Abrir** lo abre con el programa de siempre. En los **tres puntos** puedes cambiar sus datos, verlo en su carpeta o borrarlo (va a la papelera).",
    },
    {
      id: "nuevo",
      since: "0.2.0",
      target: "documentos-nuevo",
      advanceOn: "click",
      title: "Añadir un documento",
      body: "Vamos a ver el formulario por dentro, sin guardar nada. Pulsa **Añadir documento**.",
    },
    {
      id: "form-archivo",
      since: "0.2.0",
      modal: true,
      target: "documentos-form-archivo",
      title: "El archivo",
      body:
        "Con **Elegir archivo…** se abre la ventana de Windows para buscarlo en tu ordenador. Ahora no hace falta pulsarlo.",
    },
    {
      id: "form-de-quien",
      since: "0.2.0",
      modal: true,
      target: "documentos-form-de-quien",
      title: "De quién es",
      body:
        "De la empresa, de un vehículo o de un trabajador. Puedes escribir para buscar, por ejemplo una matrícula o un nombre. Si es de un vehículo o un trabajador nuevo, al final de la lista puedes darlo de alta.",
    },
    {
      id: "form-tipo",
      since: "0.2.0",
      modal: true,
      target: "documentos-form-tipo",
      title: "Qué documento es",
      body:
        "Elige el tipo de la lista, que cambia según de quién sea: para un vehículo, la póliza, la ITV o el contrato de renting; para un trabajador, el DNI, el carnet o el CAP. Puedes escribir para buscarlo. Si no está, elige **Otro**.\n\nEl **título** es opcional, por si quieres distinguir dos parecidos, por ejemplo «Póliza 2026».",
    },
    {
      id: "form-caduca",
      since: "0.2.0",
      modal: true,
      target: "documentos-form-caduca",
      title: "Que te avise antes de que caduque",
      body:
        "Si el papel caduca, pon aquí la fecha. **Inicio** te avisará 30 días antes, para que te dé tiempo a renovarlo.\n\nSi no caduca, déjalo vacío.",
    },
    {
      id: "form-cancelar",
      since: "0.2.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Esto era solo para verlo. Pulsa **Cancelar** para cerrar sin guardar nada.",
    },
  ],
};
