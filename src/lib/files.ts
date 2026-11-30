/** Lee un archivo del usuario y devuelve su contenido en base64 (sin el prefijo data:). */
export function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error("No se ha podido leer el archivo"));
    reader.readAsDataURL(file);
  });
}

export const fileExtension = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

/** base64 -> URL temporal (blob:) que se puede mostrar en <img> o <iframe>. */
export function base64ToObjectUrl(dataBase64: string, mime: string): string {
  const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

/** Lado más largo de las fotos guardadas: de sobra para leer un ticket, y ocupa poco. */
const MAX_SIDE = 1600;

/**
 * Prepara una foto o PDF para guardarla. Las fotos se reducen a 1600 px y se guardan en JPEG
 * (una foto de móvil de 4 MB queda en unos 300 KB); los PDF se guardan tal cual.
 */
export async function preparePhoto(file: File): Promise<{ base64: string; ext: string }> {
  const ext = fileExtension(file.name);
  if (!file.type.startsWith("image/")) return { base64: await readFileBase64(file), ext };
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("No se puede leer la imagen"));
      i.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    if (scale === 1 && file.size < 600 * 1024) return { base64: await readFileBase64(file), ext };
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // fondo blanco para PNG con transparencia
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    return { base64: dataUrl.slice(dataUrl.indexOf(",") + 1), ext: "jpg" };
  } finally {
    URL.revokeObjectURL(url);
  }
}
