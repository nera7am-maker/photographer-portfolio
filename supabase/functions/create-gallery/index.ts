import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

const DAY_MS = 7 * 24 * 60 * 60 * 1000;

function createToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('Authorization');
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !authorization) {
    return jsonResponse({ error: 'Backend configuration or login is missing.' }, 500);
  }

  try {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return jsonResponse({ error: 'Sign in is required.' }, 401);

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: admin, error: adminError } = await adminClient
      .from('gallery_admins')
      .select('user_id')
      .eq('user_id', userData.user.id)
      .maybeSingle();
    if (adminError) throw adminError;
    if (!admin) return jsonResponse({ error: 'This account is not allowed to create galleries.' }, 403);

    const body = await request.json();
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 120) {
      return jsonResponse({ error: 'Название должно содержать от 1 до 120 символов.' }, 400);
    }

    const now = new Date();
    const gallery = {
      id: crypto.randomUUID(),
      title,
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + DAY_MS).toISOString(),
      created_by: userData.user.id
    };
    const token = createToken();
    const { error: galleryError } = await adminClient.from('client_galleries').insert(gallery);
    if (galleryError) throw galleryError;

    const { error: tokenError } = await adminClient.from('client_gallery_tokens').insert({
      gallery_id: gallery.id,
      token_hash: await hashToken(token)
    });
    if (tokenError) {
      const { error: rollbackError } = await adminClient.from('client_galleries').delete().eq('id', gallery.id);
      if (rollbackError) console.error('Failed to remove incomplete gallery:', rollbackError);
      throw tokenError;
    }

    return jsonResponse({
      gallery: { id: gallery.id, title: gallery.title, created_at: gallery.created_at, expires_at: gallery.expires_at },
      token
    }, 201);
  } catch (error) {
    console.error('Gallery creation failed:', error);
    return jsonResponse({ error: 'Не удалось создать галерею. Проверьте настройки backend и попробуйте снова.' }, 500);
  }
});
