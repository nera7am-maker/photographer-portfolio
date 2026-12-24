import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { deleteGalleryFiles } from '../_shared/delete-gallery-files.ts';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

  const authorization = request.headers.get('Authorization') || '';
  if (!SERVICE_ROLE_KEY || authorization !== `Bearer ${SERVICE_ROLE_KEY}`) {
    return jsonResponse({ error: 'Forbidden.' }, 403);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  if (!supabaseUrl) return jsonResponse({ error: 'Backend is not configured.' }, 500);

  try {
    const adminClient = createClient(supabaseUrl, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: expired, error: queryError } = await adminClient
      .from('client_galleries')
      .select('id')
      .lte('expires_at', new Date().toISOString())
      .limit(100);
    if (queryError) throw queryError;

    let deleted = 0;
    for (const gallery of expired || []) {
      await deleteGalleryFiles(adminClient, gallery.id);

      const { error: deleteError } = await adminClient
        .from('client_galleries')
        .delete()
        .eq('id', gallery.id);
      if (deleteError) throw deleteError;
      deleted += 1;
    }

    return jsonResponse({ deleted });
  } catch (error) {
    console.error('Expired gallery cleanup failed:', error);
    return jsonResponse({ error: 'Cleanup failed; expired galleries will be retried.' }, 500);
  }
});
