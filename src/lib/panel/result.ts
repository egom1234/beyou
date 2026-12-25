export type ActionResult = { ok: true; message?: string; redirect?: string } | { ok: false; error: string };
export const CONNECTION_ERROR = "No se ha podido guardar. Comprueba tu conexión y vuelve a intentarlo.";
