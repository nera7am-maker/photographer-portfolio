import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

const BUCKET = 'client-galleries';

export async function deleteGalleryFiles(client: SupabaseClient, galleryId: string): Promise<void> {
  const storage = client.storage.from(BUCKET);
  while (true) {
    const { data: objects, error: listError } = await storage.list(galleryId, { limit: 1000, offset: 0 });
    if (listError) throw listError;
    const paths = (objects || [])
      .filter((object) => object.id && object.name)
      .slice(0, 100)
      .map((object) => `${galleryId}/${object.name}`);
    if (!paths.length) return;
    const { error: removeError } = await storage.remove(paths);
    if (removeError) throw removeError;
  }
}
