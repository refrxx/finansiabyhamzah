import type { APIRoute } from 'astro';
import { applyImport } from '../../../lib/import/apply';
import { buildPreview } from '../../../lib/import/preview';
import { readTables } from '../../../lib/import/parse';
import { existingLazadaOrders, existingOrderNos, getSavedMapping } from '../../../lib/queries';
import { collectOrderProducts } from '../../../lib/products';
import { missingProductLines } from '../../../lib/products-db';
import type { Channel, ImportKind, Mapping } from '../../../lib/import/types';

export const prerender = false;

const CHANNELS: Channel[] = ['shopee', 'lazada', 'web'];
const KINDS: ImportKind[] = ['orders', 'income'];

export const POST: APIRoute = async ({ request }) => {
  try {
    const form = await request.formData();
    const file = form.get('file');
    const channel = String(form.get('channel') ?? '') as Channel;
    const kind = String(form.get('kind') ?? '') as ImportKind;
    if (!(file instanceof File)) return json({ error: 'File belum dipilih.' }, 400);
    if (!CHANNELS.includes(channel) || !KINDS.includes(kind)) return json({ error: 'Kanal atau jenis file tidak valid.' }, 400);

    const mapping: Mapping = await getSavedMapping(channel, kind);
    const tables = readTables(new Uint8Array(await file.arrayBuffer()), file.name);
    const existing = channel === 'lazada' && kind === 'income'
      ? await existingLazadaOrders()
      : await existingOrderNos(channel);
    const preview = buildPreview(channel, kind, file.name, tables, mapping, existing);
    const missingProducts = kind === 'orders'
      ? await missingProductLines(collectOrderProducts(preview.rows))
      : [];

    const result = await applyImport(
      channel,
      kind,
      file.name,
      [...preview.rows, ...preview.unmatched],
      mapping,
      preview.note,
    );
    return json({
      ...result,
      note: preview.note,
      problems: preview.problems,
      missingProducts,
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Gagal mengimpor file.' }, 400);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}
