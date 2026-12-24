import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

const BUCKET = 'client-galleries';
const STORAGE_PAGE_SIZE = 1000;
const MAX_PHOTOS = 20000;
const SIGNED_URL_MAX_AGE = 60 * 60;

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return jsonResponse({ error: 'Backend is not configured.' }, 500);

  try {
    const body = await request.json();
    const galleryId = typeof body.galleryId === 'string' ? body.galleryId : '';
    const token = typeof body.token === 'string' ? body.token : '';
    if (!/^[0-9a-f-]{36}$/i.test(galleryId) || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) {
      return jsonResponse({ error: 'Галерея не найдена или срок ссылки истёк.' }, 404);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: gallery, error: galleryError } = await adminClient
      .from('client_galleries')
      .select('id,title,expires_at')
      .eq('id', galleryId)
      .maybeSingle();
    if (galleryError) throw galleryError;
    if (!gallery || Date.parse(gallery.expires_at) <= Date.now()) {
      return jsonResponse({ error: 'Галерея не найдена или срок ссылки истёк.' }, 404);
    }

    const { data: secret, error: secretError } = await adminClient
      .from('client_gallery_tokens')
      .select('token_hash')
      .eq('gallery_id', galleryId)
      .maybeSingle();
    if (secretError) throw secretError;
    const tokenHash = await hashToken(token);
    if (!secret || !safeEqual(secret.token_hash, tokenHash)) {
      return jsonResponse({ error: 'Галерея не найдена или срок ссылки истёк.' }, 404);
    }

    const storage = adminClient.storage.from(BUCKET);
    const objects = [];
    let tooManyPhotos = false;
    for (let offset = 0; offset <= MAX_PHOTOS; offset += STORAGE_PAGE_SIZE) {
      const limit = Math.min(STORAGE_PAGE_SIZE, MAX_PHOTOS + 1 - offset);
      const { data, error } = await storage.list(galleryId, {
        limit,
        offset,
        sortBy: { column: 'name', order: 'asc' }
      });
      if (error) throw error;
      const page = (data || []).filter((object) => object.id && object.name);
      objects.push(...page);
      if (objects.length > MAX_PHOTOS) {
        tooManyPhotos = true;
        break;
      }
      if (page.length < limit) break;
    }
    if (tooManyPhotos) {
      return jsonResponse({ error: 'В галерее слишком много файлов для одной страницы.' }, 413);
    }

    const remainingSeconds = Math.floor((Date.parse(gallery.expires_at) - Date.now()) / 1000);
    if (remainingSeconds <= 0) return jsonResponse({ error: 'Галерея не найдена или срок ссылки истёк.' }, 404);
    const signedUrlAge = Math.min(SIGNED_URL_MAX_AGE, remainingSeconds);
    const photos = [];
    for (let offset = 0; offset < objects.length; offset += 25) {
      const batch = objects.slice(offset, offset + 25);
      const signedBatch = await Promise.all(batch.map(async (object) => {
        const displayName = object.name.includes('__') ? object.name.slice(object.name.indexOf('__') + 2) : object.name;
        const { data, error } = await storage.createSignedUrl(
          `${galleryId}/${object.name}`,
          signedUrlAge,
          { download: displayName }
        );
        if (error) throw error;
        return {
          name: displayName,
          size: Number(object.metadata?.size) || 0,
          url: data.signedUrl
        };
      }));
      photos.push(...signedBatch);
    }

    if (Date.parse(gallery.expires_at) <= Date.now()) {
      return jsonResponse({ error: 'Галерея не найдена или срок ссылки истёк.' }, 404);
    }
    return jsonResponse({ title: gallery.title, expiresAt: gallery.expires_at, photos });
  } catch (error) {
    console.error('Gallery access failed:', error);
    return jsonResponse({ error: 'Не удалось загрузить фотографии. Попробуйте позже.' }, 500);
  }
});
