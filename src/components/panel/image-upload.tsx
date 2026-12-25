"use client";

import { uploadImage, uploadStaffPhoto } from "@/app/admin/(panel)/config-actions";
import type { ActionResult } from "@/lib/panel/result";
import { ActionForm } from "./action-form";
import { Field, TextInput } from "./ui";

const MAX_SIDE = 1600;

/** Shrinks the photo in the browser. Redrawing it also drops hidden data such as its location. */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
  let blob = await encode("image/webp");
  if (blob?.type !== "image/webp") blob = await encode("image/jpeg"); // older Safari cannot write WebP
  return { blob, width: canvas.width, height: canvas.height };
}

/** Adds to the gallery or, given a stylist, sets their photo. */
export function ImageUpload({ staffId }: { staffId?: string }) {
  async function upload(form: FormData): Promise<ActionResult> {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Elige una foto." };
    const image = await shrink(file).catch(() => null);
    if (!image?.blob) return { ok: false, error: "No se puede leer esa foto. Prueba con un JPG o PNG." };
    form.set("file", image.blob, "foto");
    form.set("width", String(image.width));
    form.set("height", String(image.height));
    return staffId ? uploadStaffPhoto(staffId, form) : uploadImage(form);
  }
  return (
    <ActionForm action={upload} submitLabel="Subir foto" resetOnSuccess className="max-w-xl">
      <Field label="Foto"><input type="file" name="file" accept="image/*" required className="block w-full py-2 file:mr-4 file:h-11 file:rounded file:border file:border-solid file:border-border file:bg-card file:px-4" /></Field>
      {!staffId && <Field label="Descripción" hint="Qué se ve, en una frase. La leen las personas ciegas y los buscadores."><TextInput name="alt" required maxLength={200} /></Field>}
    </ActionForm>
  );
}
