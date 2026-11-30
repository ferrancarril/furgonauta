import { useEffect, useState } from "react";
import { Alert, Center, Loader } from "@mantine/core";

import { errorMessage, type Photo } from "../api";
import { base64ToObjectUrl } from "../lib/files";

/** Muestra la foto o el PDF adjunto de un ticket o factura. */
export default function AttachmentViewer({ load }: { load: () => Promise<Photo> }) {
  const [src, setSrc] = useState<{ url: string; pdf: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let url: string | null = null;
    load()
      .then((p) => {
        url = base64ToObjectUrl(p.dataBase64, p.mime);
        setSrc({ url, pdf: p.mime === "application/pdf" });
      })
      .catch((e) => setError(errorMessage(e)));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
    // Se carga una vez por adjunto: quien lo usa lo monta con `key` del registro.
  }, []);

  if (error) return <Alert color="red">{error}</Alert>;
  if (!src)
    return (
      <Center h={300}>
        <Loader />
      </Center>
    );
  return src.pdf ? (
    <iframe src={src.url} title="Factura" style={{ width: "100%", height: "75vh", border: 0 }} />
  ) : (
    <img src={src.url} alt="Ticket" style={{ width: "100%", maxHeight: "75vh", objectFit: "contain" }} />
  );
}
