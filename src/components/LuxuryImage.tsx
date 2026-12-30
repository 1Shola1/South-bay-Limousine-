import { useState } from 'react';
import { Car } from 'lucide-react';

interface LuxuryImageProps {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  priority?: boolean;
}

export function LuxuryImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  containerClassName = '',
  priority = false,
}: LuxuryImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1C1B19] via-[#121215] to-[#0B0B0D] text-[#C5A265]/70 ${containerClassName}`}
        role="img"
        aria-label={alt}
      >
        <Car className="w-8 h-8 stroke-[1.25] mb-2" />
        <span className="text-xs text-[#A9A39A] text-center px-4">{alt}</span>
      </div>
    );
  }

  return (
    <div className={`overflow-hidden ${containerClassName}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        fetchPriority={priority ? 'high' : 'low'}
        onError={() => setFailed(true)}
        className={className}
      />
    </div>
  );
}
