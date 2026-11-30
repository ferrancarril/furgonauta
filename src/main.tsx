import React from "react";
import ReactDOM from "react-dom/client";
import { MantineProvider, Modal, createTheme } from "@mantine/core";
import { DatesProvider } from "@mantine/dates";
import { ModalsProvider } from "@mantine/modals";
import { Notifications } from "@mantine/notifications";
import dayjs from "dayjs";
import "dayjs/locale/es";
import customParseFormat from "dayjs/plugin/customParseFormat";

import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/charts/styles.css";
import "@mantine/notifications/styles.css";
import "./styles.css";

import App from "./App";
import ErrorBoundary from "./components/ErrorBoundary";

dayjs.extend(customParseFormat);
dayjs.locale("es");

// Ctrl+Intro guarda el formulario en el que se está escribiendo (atajo para meter datos rápido).
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    const form = (document.activeElement as HTMLElement | null)?.closest("form");
    if (form) {
      e.preventDefault();
      form.requestSubmit();
    }
  }
});

const theme = createTheme({
  primaryColor: "indigo",
  defaultRadius: "md",
  fontFamily:
    "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif",
  headings: { fontFamily: "'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif" },
  // Letra algo más grande que la de serie: la app la usa una persona mayor en un portátil.
  fontSizes: { xs: "13px", sm: "15px", md: "17px", lg: "19px", xl: "21px" },
  components: {
    // Un clic fuera de un formulario no debe cerrarlo y perder lo escrito.
    Modal: Modal.extend({ defaultProps: { closeOnClickOutside: false } }),
  },
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="light">
      <DatesProvider settings={{ locale: "es", firstDayOfWeek: 1 }}>
        <ModalsProvider labels={{ confirm: "Aceptar", cancel: "Cancelar" }}>
          <Notifications position="top-right" />
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
        </ModalsProvider>
      </DatesProvider>
    </MantineProvider>
  </React.StrictMode>,
);
