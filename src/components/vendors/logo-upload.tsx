'use client';

import { useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import { Button } from '@/components/ui/button';
import { Upload, Loader2, X } from 'lucide-react';
import Image from 'next/image';
import { toast } from 'sonner';
import Link from 'next/link';
import {
  prepareUploadFile,
  UploadPreparationError,
} from '@/utils/lib/prepare-upload';

interface LogoUploadProps {
  vendorId: string;
  currentLogoUrl?: string | null;
  onUploadComplete: (url: string) => void;
  tier: 'basic' | 'premium' | 'featured';
}

export default function LogoUpload({
  vendorId,
  currentLogoUrl,
  onUploadComplete,
  tier,
}: LogoUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const supabase = createClient();

  const hasAccess = tier !== 'basic';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!hasAccess) return;
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file');
      return;
    }

    setUploading(true);
    try {
      const prepared = await prepareUploadFile(file, { imagePreset: 'avatar' });

      const reader = new FileReader();
      reader.onloadend = () => {
        setPreview(reader.result as string);
      };
      reader.readAsDataURL(prepared);

      const fileExt = prepared.name.split('.').pop() || 'jpg';
      const fileName = `${vendorId}/logo.${fileExt}`;

      if (currentLogoUrl) {
        const oldPath = currentLogoUrl.split('/').slice(-2).join('/');
        await supabase.storage.from('vendor-logos').remove([oldPath]);
      }

      const { data, error } = await supabase.storage
        .from('vendor-logos')
        .upload(fileName, prepared, {
          upsert: true,
          contentType: prepared.type,
        });

      if (error) throw error;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('vendor-logos')
        .getPublicUrl(data.path);

      // Update vendor
      await supabase
        .from('vendors')
        .update({ logo_url: publicUrl })
        .eq('id', vendorId);

      toast.success('Logo updated!');
      onUploadComplete(publicUrl);
    } catch (error: unknown) {
      console.error('Upload error:', error);
      const message =
        error instanceof UploadPreparationError || error instanceof Error
          ? error.message
          : 'Upload failed';
      toast.error(message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleRemove = async () => {
    if (!currentLogoUrl) return;

    try {
      const oldPath = currentLogoUrl.split('/').slice(-2).join('/');
      await supabase.storage.from('vendor-logos').remove([oldPath]);

      await supabase
        .from('vendors')
        .update({ logo_url: null })
        .eq('id', vendorId);

      setPreview(null);
      toast.success('Logo removed');
      onUploadComplete('');
    } catch (error: any) {
      console.error('Remove error:', error);
      toast.error('Failed to remove logo');
    }
  };

  if (!hasAccess) {
    return (
      <div className="rounded-lg border-2 border-dashed border-border bg-muted p-8 text-center">
        <Upload className="mx-auto h-12 w-12 text-muted-foreground" />
        <h3 className="mt-4 font-semibold text-foreground">Logo Locked</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Upgrade to Premium or Featured to add a business logo
        </p>
        <Link href={`/dashboard/vendors/${vendorId}/upgrade`}>
          <Button className="mt-4" size="sm">
            Upgrade Now
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Preview */}
      <div className="relative h-32 w-32 overflow-hidden rounded-lg border bg-card dark:border-border">
        {preview || currentLogoUrl ? (
          <>
            <Image
              src={preview || currentLogoUrl!}
              alt="Logo"
              fill
              className="object-cover"
            />
            {/* Remove button */}
            <button
              onClick={handleRemove}
              className="absolute right-1 top-1 rounded-full bg-destructive p-1 text-white hover:bg-destructive/90 shadow-sm"
              title="Remove logo"
            >
              <X className="h-3 w-3" />
            </button>
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-2xl font-bold text-muted-foreground">
            LOGO
          </div>
        )}
      </div>

      {/* Upload */}
      <div>
        <input
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          disabled={uploading}
          className="hidden"
          id="logo-input"
        />
        <label htmlFor="logo-input">
          <Button asChild disabled={uploading}>
            <span>
              {uploading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="mr-2 h-4 w-4" />
                  {currentLogoUrl ? 'Change Logo' : 'Upload Logo'}
                </>
              )}
            </span>
          </Button>
        </label>
        <p className="mt-2 text-xs text-muted-foreground">
          Square image recommended. Auto-compressed on upload.
        </p>
      </div>
    </div>
  );
}