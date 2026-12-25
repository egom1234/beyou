import Image from "next/image";
import type { Site } from "@/lib/site";

export function Photos({ photos }: { photos: Site["photos"] }) {
  return (
    <ul className="columns-2 gap-3 sm:gap-5 lg:columns-3">
      {photos.map((p) => (
        <li key={p.id} className="mb-3 break-inside-avoid sm:mb-5">
          <Image src={`/imagenes/${p.id}`} alt={p.alt} width={p.width} height={p.height} unoptimized className="h-auto w-full" />
        </li>
      ))}
    </ul>
  );
}
