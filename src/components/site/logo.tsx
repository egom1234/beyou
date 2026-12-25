import Image from "next/image";

export function Logo({ className }: { className?: string }) {
  return <Image src="/logo.svg" alt="Be you." width={1756} height={401} unoptimized priority className={className} />;
}
