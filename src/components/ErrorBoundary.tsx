import { Component, type ReactNode } from "react";
import { Alert, Button, Code, Stack } from "@mantine/core";

/** Evita que un fallo de la interfaz deje la ventana en blanco. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Stack p="xl" maw={720}>
        <Alert color="red" title="Algo ha fallado en la pantalla">
          Los datos guardados no se han perdido. Pulsa «Volver a cargar» para continuar.
        </Alert>
        <Code block>{this.state.error.message}</Code>
        <Button w="fit-content" onClick={() => window.location.reload()}>
          Volver a cargar
        </Button>
      </Stack>
    );
  }
}
