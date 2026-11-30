import { Component, type ReactNode } from "react";
import { Alert, Button, Code, Group, Stack } from "@mantine/core";

/** Evita que un fallo de la interfaz deje la ventana en blanco. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; copied: boolean }> {
  state = { error: null as Error | null, copied: false };

  static getDerivedStateFromError(error: Error) {
    return { error, copied: false };
  }

  private copy = async () => {
    const e = this.state.error;
    if (!e) return;
    const details = `Gestión Transportes · ${new Date().toLocaleString("es-ES")}\n${e.name}: ${e.message}\n\n${e.stack ?? ""}`;
    try {
      await navigator.clipboard.writeText(details);
      this.setState({ copied: true });
    } catch {
      // Sin portapapeles: el detalle sigue visible en pantalla para hacer una foto.
    }
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Stack p="xl" maw={720}>
        <Alert color="red" title="Algo ha fallado en la pantalla">
          Los datos guardados no se han perdido. Pulsa «Volver a cargar» para continuar. Si vuelve a pasar, pulsa «Copiar
          detalles» y mándalos a quien te ayuda con la app.
        </Alert>
        <Code block>{this.state.error.message}</Code>
        <Group>
          <Button onClick={() => window.location.reload()}>Volver a cargar</Button>
          <Button variant="default" onClick={this.copy}>
            {this.state.copied ? "Copiado" : "Copiar detalles"}
          </Button>
        </Group>
      </Stack>
    );
  }
}
