import type { APIRoute } from 'astro';
import { applyImport } from '../../../lib/import/apply';
import { confirmSchema } from '../../../lib/import/schema';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const parsed = confirmSchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: 'Data impor tidak valid.', detail: parsed.error.issues.slice(0, 5) }, 400);
    }
    const { channel, kind, filename, mapping, note, rows, unmatched } = parsed.data;
    if (channel === 'whatsapp') return json({ error: 'WhatsApp hanya input manual.' }, 400);
    if (kind === 'income' && channel === 'web') {
      return json({ error: 'Website tidak punya laporan income.' }, 400);
    }
    const result = await applyImport(channel, kind, filename, [...rows, ...unmatched], mapping, note);
    return json(result);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Impor gagal.' }, 500);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}
