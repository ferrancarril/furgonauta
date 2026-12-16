import { IconGasStation } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "combustible",
  title: "Combustible",
  summary: "Tickets de gasoil, el dinero que das a los trabajadores y lo que gasta cada vehículo.",
  icon: IconGasStation,
  page: "combustible",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "combustible-cabecera",
      title: "Gasoil y efectivo",
      body:
        "Aquí apuntas los tickets de gasolinera y llevas la cuenta del dinero que das a los trabajadores para repostar.\n\nTodo se ve por meses: con las **flechas** de arriba vas al mes anterior o al siguiente.",
    },
    {
      id: "resumen",
      since: "0.2.0",
      target: "combustible-resumen",
      title: "El mes en cuatro cifras",
      body:
        "Lo gastado en el mes, cuánto en efectivo y cuánto con tarjeta; los litros; y el **precio medio** del litro (solo con los tickets que llevan litros).\n\n**Efectivo pendiente** es el dinero que tienen ahora los trabajadores sin justificar, sumando todos los meses. Debajo te dice cuántos tickets del mes no tienen factura.",
    },
    {
      id: "nuevo-ticket",
      since: "0.2.0",
      target: "combustible-nuevo-ticket",
      advanceOn: "click",
      title: "Apuntar un ticket",
      body: "Vamos a ver cómo se apunta un ticket, sin guardar nada. Pulsa **Nuevo ticket**.",
    },
    {
      id: "ticket-fecha-vehiculo",
      since: "0.2.0",
      modal: true,
      target: "ticket-fecha-vehiculo",
      title: "Cuándo y qué vehículo",
      body:
        "La fecha que pone el ticket (sale la de hoy) y la matrícula del vehículo que repostó. En **Vehículo** puedes escribir parte de la matrícula para encontrarlo antes.",
    },
    {
      id: "ticket-pago",
      since: "0.2.0",
      modal: true,
      target: "ticket-pago",
      title: "Cómo se pagó",
      body:
        "**Efectivo entregado al trabajador**: lo pagó con el dinero que le diste; se le descuenta de lo que tiene pendiente.\n\n**Tarjeta de la empresa**: no toca el efectivo de nadie. **Lo pagué yo / otro**: de tu bolsillo, por transferencia o con cuenta en la gasolinera; tampoco toca el efectivo de nadie.",
    },
    {
      id: "ticket-trabajador",
      since: "0.2.0",
      modal: true,
      target: "ticket-trabajador",
      title: "Quién pagó",
      body:
        "Si se pagó en efectivo, aquí hay que poner **qué trabajador** lo pagó: es obligatorio, porque de él se descuenta. Con las otras formas de pago es opcional.",
    },
    {
      id: "ticket-importe",
      since: "0.2.0",
      modal: true,
      target: "ticket-importe",
      title: "Importe y litros",
      body:
        "El **importe total**, con IVA, tal como sale en el ticket. Los **litros** no son obligatorios, pero sin ellos no se puede calcular el consumo.\n\nSi el **precio por litro** sale menos de 0,50 € o más de 5 €, te avisa: seguramente hay un número mal escrito.",
    },
    {
      id: "ticket-dos-de-tres",
      since: "0.4.0",
      modal: true,
      target: "ticket-importe",
      title: "Dos de los tres y el otro sale solo",
      body:
        "Escribe dos cualquiera de los tres (importe, litros o precio por litro) y el tercero se calcula solo.\n\nLo normal: si echaron 50 €, pon **50** en el importe y el **precio por litro** del surtidor, por ejemplo 1,459, y salen los litros. Si cambias uno, se recalcula el que no has tocado; debajo pone «Calculado con los otros dos».",
    },
    {
      id: "ticket-factura",
      since: "0.2.0",
      modal: true,
      target: "ticket-factura",
      title: "Gasolinera, factura y foto",
      body:
        "La **gasolinera** te la sugiere al escribir, con las que ya has apuntado este mes. Si pones el **número de factura**, el ticket cuenta como «con factura»; si tiene factura pero no sabes el número, marca la casilla **Tiene factura (no solo el ticket)** de debajo.\n\nTambién puedes adjuntar una **foto o PDF del ticket**: así no hace falta guardar el papel.",
    },
    {
      id: "ticket-cancelar",
      since: "0.2.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body:
        "Cuando tengas un montón de tickets, **Guardar y añadir otro** guarda este y te deja otro en blanco con la misma fecha, forma de pago y trabajador.\n\nAhora pulsa **Cancelar** para cerrar sin guardar nada.",
    },
    {
      id: "tickets",
      since: "0.2.0",
      click: "combustible-tab-tickets",
      target: "combustible-tickets",
      title: "Los tickets del mes",
      body:
        "Aquí salen los tickets del mes elegido, con quién pagó y cómo. En **Factura** ves el número de factura, o **Sin factura** en gris si solo hay ticket.\n\nEl **clip** abre la foto del ticket. Pulsa una fila para corregirla; los **tres puntos** tienen la opción de borrar.",
    },
    {
      id: "tab-efectivo",
      since: "0.2.0",
      target: "combustible-tab-efectivo",
      advanceOn: "click",
      title: "El efectivo de cada trabajador",
      body: "Ahora vamos a ver cuánto dinero tiene cada uno. Pulsa la pestaña **Efectivo por trabajador**.",
    },
    {
      id: "efectivo",
      since: "0.2.0",
      click: "combustible-tab-efectivo",
      target: "combustible-efectivo",
      title: "Lo que tiene cada uno",
      body:
        "Por cada trabajador: lo que le has **entregado**, lo que ha **justificado** con tickets o gastos pagados en efectivo, lo que te ha **devuelto** y lo **pendiente**. Cuenta desde siempre, no solo este mes. **Al día** quiere decir que no tiene nada; **Se le deben** quiere decir que ha puesto dinero de su bolsillo.\n\nEn cada fila, **Movimientos** enseña todos sus apuntes con el saldo después de cada uno. **Entregar** apunta dinero que le das y **Devolución**, dinero que te devuelve.",
    },
    {
      id: "entregar-dinero",
      since: "0.3.0",
      target: "combustible-entregar",
      advanceOn: "click",
      title: "Dar dinero a varios a la vez",
      body:
        "Si cada mañana das lo mismo a varios trabajadores, no hace falta apuntarlo uno a uno. Pulsa **Entregar dinero** para verlo, sin guardar nada.",
    },
    {
      id: "reparto-importe",
      since: "0.3.0",
      modal: true,
      target: "reparto-importe",
      title: "El día y cuánto a cada uno",
      body:
        "Sale el día de hoy y el mismo importe que la última vez que diste dinero (la primera vez, 50 €). Con los botones de debajo, **20 €**, **30 €**, **50 €** o **100 €**, lo cambias de un toque.",
    },
    {
      id: "reparto-personas",
      since: "0.3.0",
      modal: true,
      target: "reparto-personas",
      title: "A quién se lo das",
      body:
        "Cada tarjeta es un trabajador: púlsala para marcarlo o desmarcarlo. Ya vienen marcados los mismos que la última vez (la primera vez, los que conducen ese día), menos los que faltan o libran. **Los que trabajan ese día** y **Ninguno** cambian todas de golpe.\n\nLas etiquetas avisan: en naranja, si está de vacaciones o de baja; en amarillo, si **ya recibió** dinero ese día; en gris, si **ese día libra**.",
    },
    {
      id: "reparto-dar",
      since: "0.3.0",
      modal: true,
      target: "reparto-dar",
      title: "Un solo botón",
      body:
        "El botón dice exactamente lo que va a hacer, por ejemplo «Dar 50 € a 6 trabajadores (300 €)». Se apunta a todos a la vez.\n\nSi te equivocas, en el aviso que sale abajo tienes **Deshacer** durante unos segundos.",
    },
    {
      id: "reparto-cancelar",
      since: "0.3.0",
      modal: true,
      target: "formulario-cancelar",
      advanceOn: "click",
      title: "Sin guardar",
      body: "Esto era solo para verlo. Pulsa **Cancelar** para cerrar sin dar nada.",
    },
    {
      id: "consumo",
      since: "0.2.0",
      click: "combustible-tab-vehiculos",
      target: "combustible-consumo",
      title: "Cuánto gasta cada vehículo",
      body:
        "En **Consumo por vehículo** ves, para el mes elegido, los tickets, los litros y el gasto de cada vehículo, sus km del mes, los **litros cada 100 km** y lo que cuesta cada km en gasoil.\n\nEs aproximado: hace falta tener los km diarios apuntados y depende de qué días se reposte.",
    },
  ],
};
