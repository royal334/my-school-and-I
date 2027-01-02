'use client';

import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface BackButtonProps {
  fallbackHref?: string;
}

export function BackButton({ fallbackHref }: BackButtonProps) {
  const router = useRouter();

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={() => {
        if (fallbackHref) {
          router.push(fallbackHref);
          return;
        }
        router.back();
      }}
      aria-label="Go back"
      className="text-primary-foreground hover:bg-white/10"
    >
      <ArrowLeft className="size-5" />
    </Button>
  );
}