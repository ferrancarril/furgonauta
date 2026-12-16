import { IconTruck } from "@tabler/icons-react";

import type { TourChapter } from "../types";

export const chapter: TourChapter = {
  id: "vehiculos",
  title: "Vehículos",
  summary: "La ficha de cada vehículo: cuotas, seguro, ITV y vencimientos.",
  icon: IconTruck,
  page: "vehiculos",
  steps: [
    {
      id: "para-que",
      since: "0.2.0",
      target: "vehiculos-cabecera",
      title: "Tu flota",
      body:
        "Aquí tienes la ficha de cada camión y cada furgoneta: lo que pagas al mes, el seguro, la ITV y cuándo vence cada cosa.\n\nCon estos datos la aplicación te avisa en **Inicio** antes de que algo caduque, y sabe lo que te cuesta cada vehículo cada mes.",
    },
    {
      id: "lista",
      since: "0.2.0",
      target: "vehiculos-lista",
      title: "La lista de vehículos",
      body:
        "Cada fila es un vehículo: la matrícula, la marca y el modelo, si es de **Renting**, **Leasing** o **Propio**, y la cuota o la letra que pagas al mes.\n\nTambién ves los años que tiene (**Antigüedad**), los últimos km apuntados y los km que lleva este mes. Pulsa una fila para abrir su ficha.",
    },
    {
      id: "vencimientos",
      since: "0.2.0",
      target: "vehiculos-lista",
      title: "El próximo vencimiento",
      body:
        "La columna **Próximo vencimiento** enseña lo primero que vence: la ITV, el seguro, la revisión del tacógrafo o el fin del contrato. En los comprados a plazos, la última letra.\n\nSale en **naranja** si faltan 30 días o menos, y en **rojo** si ya ha vencido. El aviso también te sale en **Inicio**.",
    },
    {
      id: "menu",
      since: "0.2.0",
      target: "vehiculos-lista",
      title: "Los tres puntos de cada fila",
      body:
        "Al final de cada fila hay tres puntos con más cosas: **Editar**, **Historial de km**, **Reiniciar cuentakilómetros**, **Documentos** y **Retirar de la flota**.\n\nEn **Historial de km** ves cada lectura y los km hechos entre una y otra. Si apuntaste una mal, la borras desde ahí.\n\n**Reiniciar cuentakilómetros** es solo para cuando cambian el cuadro o se pone a cero. Los km de antes no se pierden: desde ese día se cuenta con la cifra nueva.",
    },
    {
      id: "retirar",
      since: "0.2.0",
      target: "vehiculos-retirados",
      title: "Cuando un vehículo se va",
      body:
        "Si un vehículo deja la empresa, pulsa **Retirar de la flota** en sus tres puntos. Te pide el último día. Desde ese día deja de salir en el día a día, su coste deja de contar y su equipo se cierra.\n\nNo se borra nada: sus km, el combustible y los gastos se guardan. Para verlo, enciende **Mostrar retirados**. Sale en gris y, si vuelve, tienes **Volver a la flota** en sus tres puntos.",
    },
    {
      id: "nuevo",
      since: "0.2.0",
      target: "vehiculos-nuevo",
      advanceOn: "click",
      title: "Dar de alta un vehículo",
      body: "Vamos a ver la ficha por dentro, sin guardar nada. Pulsa **Añadir vehículo**.",
    },
    {
      id: "form-basicos",
      since: "0.2.0",
      modal: true,
      target: "vehiculos-form-basicos",
      title: "Los datos básicos",
      body:
        "Solo es obligatoria la **Matrícula**. La **Fecha de matriculación** sirve para saber los años que tiene.\n\nSi la **MMA** pasa de 3.500 kg, hace falta carnet C. En **Km actuales** pones lo que marca hoy el cuentakilómetros: es su primera lectura.",
    },
    {
      id: "form-regimen",
      since: "0.2.0",
      modal: true,
      target: "vehiculos-form-regimen",
      title: "Renting, leasing o propio",
      body:
        "Elige cómo lo tienes. Según lo que elijas, cambian los datos de debajo.\n\nCon **Renting** o **Leasing** pones la cuota y las fechas del contrato. Con **Propio**, la fecha y el precio de compra. Si lo pagas a plazos, marca **Comprado con financiación** y pon la letra de cada mes y la última letra.",
    },
    {
      id: "form-cuota",
      since: "0.2.0",
      modal: true,
      target: "vehiculos-form-cuota",
      title: "La cuota y los km del contrato",
      body:
        "La **Cuota mensual** cuenta en el coste de cada mes mientras dura el contrato. En **Km/año contratados** pones los km que permite el contrato: si el vehículo va camino de pasarse, te avisa en **Inicio**.\n\nSi un día te suben la cuota o el seguro, cámbialo en la ficha. Te preguntará desde qué día vale. Los meses de antes se quedan con el importe antiguo, así las cuentas pasadas no cambian.",
    },
    {
      id: "form-seguro",
      since: "0.2.0",
      modal: true,
      target: "vehiculos-form-seguro",
      title: "Seguro, ITV y tacógrafo",
      body:
        "Apunta la aseguradora, lo que cuesta el seguro al año y cuándo vence, y la fecha de la **Próxima ITV**. En las cuentas, el seguro se reparte entre los doce meses.\n\nDebajo, enciende **Lleva tacógrafo** si lo lleva: entonces sale la fecha de su revisión. De cada una de estas fechas te avisa 30 días antes.",
    },
    {
      id: "form-documentos",
      since: "0.4.0",
      modal: true,
      target: "vehiculos-form-documentos",
      title: "Sus papeles",
      body:
        "Aquí puedes adjuntar los papeles del vehículo: el permiso de circulación, la ficha técnica, la póliza del seguro… y el contrato, que cambia según sea de renting, de leasing o propio. No es obligatorio.\n\nPulsa **Adjuntar** y elige el archivo. Se guarda al guardar el vehículo, en **Documentos**, ya enlazado a él. Si lo subes más tarde desde **Documentos** con este vehículo y ese tipo, también sale aquí.",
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
