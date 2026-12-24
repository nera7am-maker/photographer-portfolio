import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { deleteGalleryFiles } from '../_shared/delete-gallery-files.ts';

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

    const body = await request.json();
    const galleryId = typeof body.galleryId === 'string' ? body.galleryId : '';
    if (!/^[0-9a-f-]{36}$/i.test(galleryId)) return jsonResponse({ error: 'Invalid gallery.' }, 400);

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: gallery, error: queryError } = await adminClient
      .from('client_galleries')
      .select('id')
      .eq('id', galleryId)
      .eq('created_by', userData.user.id)
      .maybeSingle();
    if (queryError) throw queryError;
    if (!gallery) return jsonResponse({ error: 'Gallery not found.' }, 404);

    await deleteGalleryFiles(adminClient, galleryId);
    const { error: deleteError } = await adminClient
      .from('client_galleries')
      .delete()
      .eq('id', galleryId)
      .eq('created_by', userData.user.id);
    if (deleteError) throw deleteError;

    return jsonResponse({ deleted: true });
  } catch (error) {
    console.error('Gallery deletion failed:', error);
    return jsonResponse({ error: 'Не удалось удалить незавершённую галерею.' }, 500);
  }
});
