import type { APIRoute } from 'astro';
import { renderPlPdf } from '../../../lib/pl-pdf';
import { computePl } from '../../../lib/queries';
import { todayISO } from '../../../lib/date';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const requested = url.searchParams.get('period') ?? '';
  const period = /^\d{4}-\d{2}$/.test(requested) ? requested : todayISO().slice(0, 7);
  const report = await computePl(period);
  const body = renderPlPdf(report, period);

  return new Response(body, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="hamzah-laba-rugi-${period}.pdf"`,
      'cache-control': 'no-store',
    },
  });
};
