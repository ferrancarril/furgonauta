import { IconUsb } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "copias",
  title: "Copias de seguridad",
  summary: "Copias en un USB, volver a una copia y recuperar lo borrado en la papelera.",
  icon: IconUsb,
  page: "copias",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "copias-cabecera",
      title: "Para no perder nunca nada",
      body:
        "Todos tus datos están en este portátil. Si se estropea, se pierde o te lo roban, sin una copia se perdería todo.\n\nAquí tienes las **copias de seguridad** y la **papelera**, por si borras algo sin querer.",
    },
    {
      id: "diaria",
      since: "0.2.0",
      click: "copias-tab-copias",
      target: "copias-diaria",
      title: "La copia de cada día",
      body:
        "Cada día, al abrir la aplicación, se guarda sola una copia de los datos en este portátil. Se guardan las últimas 30. No tienes que hacer nada.\n\nSirve para deshacer un error, pero **no te salva si se estropea el portátil**, porque está dentro de él. Si alguna vez falla, sale aquí en rojo y te avisa **Inicio**.",
    },
    {
      id: "usb",
      since: "0.2.0",
      click: "copias-tab-copias",
      target: "copias-usb",
      title: "La copia en un USB",
      body:
        "Esta es la importante. **Hacer copia en USB o carpeta…** guarda todo en un solo archivo: los datos, las fotos de tickets y facturas y los documentos. Guárdalo en un pendrive y, si el portátil se estropea, con ese archivo lo recuperas todo en otro ordenador.\n\nHazla a menudo, por ejemplo cada viernes, y guarda el pendrive fuera del portátil. Si pasan más de 7 días sin copia, el icono se pone naranja e **Inicio** te lo recuerda.",
    },
    {
      id: "mes",
      since: "0.4.0",
      click: "copias-tab-copias",
      target: "copias-mes",
      title: "Una copia de cada mes",
      body:
        "Además, a principio de cada mes, guarda la **copia de cierre** del mes anterior con el botón de abajo. Lleva su propio nombre, por ejemplo «Furgonauta-cierre-2026-11», para no confundirla con las de cada semana.\n\nDéjala en el USB y no la borres: así tienes una foto de cómo estaba todo al acabar cada mes. Desde el día 1, **Inicio** te recuerda la que falte.",
    },
    {
      id: "recuperar",
      since: "0.2.0",
      click: "copias-tab-copias",
      target: "copias-recuperar",
      title: "Volver a una copia",
      body:
        "Aquí están las copias de este portátil: las de cada día, la de antes de actualizar la aplicación y la de antes de restaurar. **Volver a esta copia** deja los datos como estaban ese día. **Restaurar desde un archivo…** usa la copia de tu USB, por ejemplo en un ordenador nuevo.\n\nOjo: restaurar **cambia todos los datos de ahora** por los de la copia, y lo que apuntaste después no se verá. Por si acaso, antes guarda sola una copia de lo que hay, así que siempre puedes volver atrás.",
    },
    {
      id: "papelera-pestana",
      since: "0.2.0",
      target: "copias-tab-papelera",
      advanceOn: "click",
      title: "La papelera",
      body: "¿Has borrado algo sin querer? Pulsa en la pestaña **Papelera**.",
    },
    {
      id: "papelera",
      since: "0.2.0",
      click: "copias-tab-papelera",
      target: "copias-papelera",
      title: "Recuperar lo borrado",
      body:
        "Cuando borras algo (un ticket, un gasto, una ausencia, un documento…), abajo sale un aviso con el botón **Deshacer** durante unos segundos.\n\nSi se te pasa, no pasa nada: queda aquí **90 días**. Pulsa **Recuperar** y vuelve a su sitio. Pasados los 90 días se borra del todo.",
    },
  ],
};
