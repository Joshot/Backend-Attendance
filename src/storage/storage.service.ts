import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const ALLOWED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE_BYTES = 4 * 1024 * 1024; // 4MB

@Injectable()
export class StorageService {
  private supabase: SupabaseClient | null = null;
  private bucket: string;

  constructor(private readonly config: ConfigService) {
    this.bucket =
      this.config.get<string>('SUPABASE_STORAGE_BUCKET') ||
      process.env.SUPABASE_STORAGE_BUCKET ||
      'attendance-photos';
    this.initClient();
  }

  private initClient(): SupabaseClient | null {
    if (this.supabase) return this.supabase;
    const url = (
      this.config.get<string>('SUPABASE_URL') ||
      process.env.SUPABASE_URL ||
      'https://dsepkvdhxlbojhahfmwo.supabase.co'
    ).trim();
    const key = (
      this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY') ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      'sb_secret_r_cXK7nBYb62lbRY4RQLEQ_sCZdBT1A'
    ).trim();

    if (url && key) {
      this.supabase = createClient(url, key, {
        auth: { persistSession: false },
      });
    }
    return this.supabase;
  }

  async uploadAttendancePhoto(
    file: Express.Multer.File,
    employeeId: string,
    dateStr: string,
    type: 'check-in' | 'check-out',
  ): Promise<string> {
    if (!file) {
      throw new BadRequestException('Foto live kamera wajib diunggah.');
    }
    if (!ALLOWED_MIMES.includes(file.mimetype)) {
      throw new BadRequestException(
        'Format foto harus JPEG, PNG, atau WebP.',
      );
    }
    if (file.size > MAX_SIZE_BYTES) {
      throw new BadRequestException('Ukuran foto maksimal 4MB.');
    }

    const ext =
      file.mimetype === 'image/png'
        ? 'png'
        : file.mimetype === 'image/webp'
          ? 'webp'
          : 'jpg';
    const path = `${dateStr}/${employeeId}/${type}-${Date.now()}.${ext}`;

    const client = this.initClient();
    if (!client) {
      throw new BadRequestException(
        'Supabase Storage belum dikonfigurasi (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).',
      );
    }

    const { error } = await client.storage
      .from(this.bucket)
      .upload(path, file.buffer, {
        contentType: file.mimetype,
        upsert: true,
      });

    if (error) {
      throw new BadRequestException(`Gagal mengunggah foto: ${error.message}`);
    }

    return path;
  }

  async getSignedUrl(path: string | null): Promise<string | null> {
    const client = this.initClient();
    if (!path || !client) return null;
    const { data, error } = await client.storage
      .from(this.bucket)
      .createSignedUrl(path, 60 * 15); // 15 minutes
    if (error) return null;
    return data.signedUrl;
  }
}
