import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';
import { supabase } from './supabase';

const BUCKET = 'photos';
const MAX_SIDE = 1280;
const URL_TTL_SECONDS = 60 * 60;

@Injectable({ providedIn: 'root' })
export class PhotoService {
  private auth = inject(AuthService);
  private urls = new Map<string, { url: Promise<string>; expires: number }>();

  /** Shrinks a camera photo to a JPEG of at most 1280px on its long side. */
  async compress(file: Blob): Promise<Blob> {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Could not read the photo'))),
        'image/jpeg',
        0.82,
      ),
    );
  }

  async upload(blob: Blob): Promise<string> {
    const path = `${this.auth.uid}/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase().storage.from(BUCKET).upload(path, blob, {
      contentType: 'image/jpeg',
      cacheControl: '31536000',
    });
    if (error) throw new Error(`Photo upload failed: ${error.message}`);
    return path;
  }

  async remove(path: string): Promise<void> {
    this.urls.delete(path);
    await supabase().storage.from(BUCKET).remove([path]);
  }

  /** Short-lived URL for a private photo (cached until shortly before it expires). */
  url(path: string): Promise<string> {
    const cached = this.urls.get(path);
    if (cached && cached.expires > Date.now()) return cached.url;
    const url = supabase()
      .storage.from(BUCKET)
      .createSignedUrl(path, URL_TTL_SECONDS)
      .then(({ data, error }) => {
        if (error || !data) {
          this.urls.delete(path);
          throw new Error(error?.message ?? 'Photo not found');
        }
        return data.signedUrl;
      });
    this.urls.set(path, { url, expires: Date.now() + (URL_TTL_SECONDS - 300) * 1000 });
    return url;
  }
}
