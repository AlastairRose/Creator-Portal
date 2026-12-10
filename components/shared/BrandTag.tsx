// Small "@handle" pill showing which of a creator's pages a reel or idea is for.
export default function BrandTag({ name, className = "" }: { name: string; className?: string }) {
  return (
    <span
      className={`inline-block rounded-full bg-accent/15 px-2 py-0.5 align-middle text-[11px] font-medium text-accent ${className}`}
    >
      @{name}
    </span>
  );
}
