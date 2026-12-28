'use client';

import { useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import { Button } from '@/components/ui/button';
import { Upload, Loader2 } from 'lucide-react';
import Image from 'next/image';
import { toast } from 'sonner';
import {
  prepareUploadFile,
  UploadPreparationError,
} from '@/utils/lib/prepare-upload';

interface ProfilePictureUploadProps {
  userId: string;
  currentPictureUrl?: string | null;
  onUploadComplete: (url: string) => void;
}

export default function ProfilePictureUpload({
  userId,
  currentPictureUrl,
  onUploadComplete,
}: ProfilePictureUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const supabase = createClient();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      const fileName = `${userId}/avatar.${fileExt}`;

      if (currentPictureUrl) {
        const oldPath = currentPictureUrl.split('/').slice(-2).join('/');
        await supabase.storage.from('profile-pictures').remove([oldPath]);
      }

      const { data, error } = await supabase.storage
        .from('profile-pictures')
        .upload(fileName, prepared, {
          upsert: true,
          contentType: prepared.type,
        });

      if (error) throw error;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('profile-pictures')
        .getPublicUrl(data.path);

      // Update profile
      await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', userId);

      toast.success('Profile picture updated!');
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

  return (
    <div className="space-y-4">
      {/* Preview */}
      <div className="relative h-32 w-32 overflow-hidden rounded-full bg-muted">
        {(preview || currentPictureUrl) ? (
          <Image
            src={preview || currentPictureUrl!}
            alt="Profile"
            fill
            className="object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-4xl font-bold text-muted-foreground">
            ?
          </div>
        )}
      </div>

      {/* Upload Button */}
      <div>
        <input
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          disabled={uploading}
          className="hidden"
          id="profile-picture-input"
        />
        <label htmlFor="profile-picture-input">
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
                  Upload Photo
                </>
              )}
            </span>
          </Button>
        </label>
        <p className="mt-2 text-xs text-muted-foreground">
          JPG, PNG or WebP. Auto-compressed on upload.
        </p>
      </div>
    </div>
  );
}