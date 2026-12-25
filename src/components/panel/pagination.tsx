import Link from "next/link";

export function Pagination({ path, query, page, pages }: { path: string; query: Record<string, string>; page: number; pages: number }) {
  if (pages <= 1) return null;
  const href = (n: number) => `${path}?${new URLSearchParams({ ...query, pagina: String(n) })}`;
  return (
    <nav aria-label="Páginas" className="mt-4 flex items-center justify-between">
      {page > 1 ? <Link className="py-2 underline underline-offset-4" href={href(page - 1)}>Anterior</Link> : <span />}
      <span>Página {page} de {pages}</span>
      {page < pages ? <Link className="py-2 underline underline-offset-4" href={href(page + 1)}>Siguiente</Link> : <span />}
    </nav>
  );
}
