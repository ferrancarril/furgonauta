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
