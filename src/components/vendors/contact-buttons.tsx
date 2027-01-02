'use client';

import { Phone, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePostHogAnalytics } from '@/hooks/posthog-events';
import { POSTHOG_EVENTS } from '@/utils/constants/constants';

export default function ContactButtons({
  vendorId,
  phoneNumber,
  whatsappNumber,
}: {
  vendorId: string;
  phoneNumber: string;
  whatsappNumber?: string;
}) {
  const { track } = usePostHogAnalytics();

  const handleContact = async (type: 'phone' | 'whatsapp') => {
    track(type === 'phone' ? POSTHOG_EVENTS.contactPhone : POSTHOG_EVENTS.contactWhatsApp, {
      vendor_id: vendorId,
      contact_method: type,
    });

    try {
      localStorage.setItem('campusme_vendor_contacted', 'true');
    } catch {
      // ignore storage access errors
    }

    // Track contact
    await fetch('/api/vendors/track-event', {
      method: 'POST',
      body: JSON.stringify({
        vendor_id: vendorId,
        event: type === 'phone' ? 'contact_phone' : 'contact_whatsapp',
      }),
    });

    // Open contact method
    if (type === 'phone') {
      window.location.href = `tel:${phoneNumber}`;
    } else if (type === 'whatsapp' && whatsappNumber) {
      const message = encodeURIComponent('Hi, I found you on Campus&Me!');
      const number = whatsappNumber.replace(/\D/g, '');
      window.open(`https://wa.me/234${number.slice(1)}?text=${message}`);
    }
  };

  return (
    <div className="flex gap-2">
      <Button onClick={() => handleContact('phone')} className="flex-1">
        <Phone className="mr-2 h-4 w-4" />
        Call Now
      </Button>
      
      {whatsappNumber && (
        <Button
          onClick={() => handleContact('whatsapp')}
          variant="outline"
          className="flex-1 bg-green-50 text-green-700 hover:bg-green-100 dark:bg-green-950/40 dark:text-green-400 dark:hover:bg-green-900/40"
        >
          <MessageCircle className="mr-2 h-4 w-4" />
          WhatsApp
        </Button>
      )}
    </div>
  );
}