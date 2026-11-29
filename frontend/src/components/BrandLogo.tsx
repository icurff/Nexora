export function BrandLogo({ className }: { className?: string }) {
  return (
    <img
      src="/nexora-logo.png"
      alt="Nexora"
      className={className ?? 'block h-full w-full object-contain'}
    />
  );
}
