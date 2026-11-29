import { Package } from 'lucide-react';
import { useState } from 'react';

export function CategoryImage({ url }: { url?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return (
    <span className="grid h-full w-full place-items-center overflow-hidden bg-surface-2 text-ink-400">
      {url && url !== failedUrl ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          onError={() => setFailedUrl(url)}
          className="h-full w-full object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <Package size={26} strokeWidth={1.4} />
      )}
    </span>
  );
}
