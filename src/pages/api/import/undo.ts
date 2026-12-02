import type { APIRoute } from 'astro';
import { undoImport } from '../../../lib/import/apply';
import { undoSchema } from '../../../lib/import/schema';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const parsed = undoSchema.safeParse(await request.json());
    if (!parsed.success) return json({ error: 'Batch tidak valid.' }, 400);
    await undoImport(parsed.data.batchId);
    return json({ ok: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Undo gagal.' }, 500);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}
