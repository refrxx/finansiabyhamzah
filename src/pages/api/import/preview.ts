import type { APIRoute } from 'astro';
import { existingLazadaOrders, existingOrderNos, getSavedMapping } from '../../../lib/queries';
import { buildPreview } from '../../../lib/import/preview';
import { readTables } from '../../../lib/import/parse';
import { collectOrderProducts } from '../../../lib/products';
import { missingProductLines } from '../../../lib/products-db';
import type { Channel, ImportKind, Mapping } from '../../../lib/import/types';

export const prerender = false;

const CHANNELS = ['shopee', 'lazada', 'web'];
const KINDS = ['orders', 'income'];

export const POST: APIRoute = async ({ request }) => {
  try {
    const form = await request.formData();
    const file = form.get('file');
    const channel = String(form.get('channel') ?? '') as Channel;
    const kind = String(form.get('kind') ?? '') as ImportKind;
    if (!(file instanceof File)) return json({ error: 'File belum dipilih.' }, 400);
    if (!CHANNELS.includes(channel) || !KINDS.includes(kind)) return json({ error: 'Kanal atau jenis file tidak valid.' }, 400);

    const rawMapping = String(form.get('mapping') ?? '');
    let mapping: Mapping = await getSavedMapping(channel, kind);
    if (rawMapping) mapping = { ...mapping, ...(JSON.parse(rawMapping) as Mapping) };

    const tables = readTables(new Uint8Array(await file.arrayBuffer()), file.name);
    const existing = channel === 'lazada' && kind === 'income'
      ? await existingLazadaOrders()
      : await existingOrderNos(channel);
    const preview = buildPreview(channel, kind, file.name, tables, mapping, existing);
    if (kind === 'orders') {
      preview.missingProducts = await missingProductLines(collectOrderProducts(preview.rows));
    }
    return json(preview);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Gagal membaca file.' }, 400);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}
