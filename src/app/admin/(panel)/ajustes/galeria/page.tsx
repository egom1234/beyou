import type { Metadata } from "next";
import Image from "next/image";
import { ActionButton, ActionForm } from "@/components/panel/action-form";
import { ImageUpload } from "@/components/panel/image-upload";
import { Card, Empty, Field, PageTitle, TextInput } from "@/components/panel/ui";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { listImages } from "@/lib/panel/settings";
import { deleteImage, moveImage, updateImage } from "../../config-actions";

export const metadata: Metadata = { title: "Galería" };

export default async function GalleryPage() {
  await requirePage("settings:manage");
  const photos = await listImages(await getDb());
  return (
    <>
      <PageTitle>Galería</PageTitle>
      <Card title="Añadir foto"><p className="mb-4">Si se reconoce a alguien, pide antes su permiso para publicarla.</p><ImageUpload /></Card>
      {photos.length ? (
        <ul className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {photos.map((p, i) => (
            <li key={p.id} className="rounded border bg-card p-4">
              <Image src={`/imagenes/${p.id}`} alt={p.alt} width={p.width} height={p.height} unoptimized className="mb-4 aspect-square w-full rounded object-cover" />
              <ActionForm action={updateImage.bind(null, p.id)} submitLabel="Guardar descripción" variant="outline"><Field label="Descripción"><TextInput name="alt" required maxLength={200} defaultValue={p.alt} /></Field></ActionForm>
              <div className="mt-3 flex flex-wrap gap-2">
                <ActionButton action={moveImage.bind(null, p.id, -1)} disabled={i === 0}>Antes</ActionButton>
                <ActionButton action={moveImage.bind(null, p.id, 1)} disabled={i === photos.length - 1}>Después</ActionButton>
                <ActionButton action={deleteImage.bind(null, p.id)} confirm="Se borrará la foto para siempre." confirmLabel="Sí, borrar">Borrar</ActionButton>
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty>Todavía no hay fotos.</Empty>}
    </>
  );
}
