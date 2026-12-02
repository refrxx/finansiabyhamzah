import type { ChannelKey } from './queries';

export const CHANNEL_LABEL: Record<ChannelKey, string> = {
  shopee: 'Shopee',
  lazada: 'Lazada',
  web: 'Web',
  whatsapp: 'WhatsApp',
};

export const STATUS_LABEL: Record<string, string> = {
  selesai: 'Selesai',
  dikirim: 'Dikirim',
  proses_cair: 'Proses Cair',
  lunas: 'Lunas',
  retur: 'Retur',
  batal: 'Batal',
};

export function salesStatusLabel(status: string, payoutAmount: unknown): string {
  if (status === 'retur' && Number(payoutAmount ?? 0) > 0) return 'Batal sebagian';
  return STATUS_LABEL[status] ?? status;
}

export function statusClass(status: string): string {
  if (status === 'lunas' || status === 'selesai') return 'bg-light-secondary-container text-light-on-secondary-container';
  if (status === 'batal' || status === 'retur') return 'bg-light-error-container text-light-on-error-container';
  return 'bg-light-surface-container-high text-light-primary';
}

export function channelClass(channel: string): string {
  if (channel === 'whatsapp') return 'text-light-secondary';
  if (channel === 'shopee' || channel === 'lazada') return 'text-light-primary';
  return 'text-light-on-surface';
}

export function checkbox(checked: boolean): string {
  return checked ? 'checked' : '';
}

export function formatDateShort(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return '–';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${Number(s.slice(8, 10))} ${months[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`;
}

/** Tampilan varian: spasi setelah koma, spasi ganda dirapikan. Key/API tetap mentah. */
export function formatVariation(value: unknown): string {
  return String(value ?? '')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}
