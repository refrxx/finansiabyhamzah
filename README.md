# Hamzah Finance

Aplikasi akuntansi internal Hamzah Quran (single owner). Lima halaman SSR — **Ringkasan**, **Penjualan**, **Pembelian**, **Gaji Karyawan**, **Laba Rugi** — semua angka berasal dari Cloudflare D1. UI bahasa Indonesia bergaya glassmorphism (token di `src/styles/global.css`, warna/font mengikuti `modernv2/style.css`), responsif penuh di desktop dan mobile.

## Setup

```bash
npm install
cp .env.example .dev.vars      # isi ADMIN_PASSWORD untuk lokal
npm run migrate:local          # pasang migrations/0001_init.sql ke D1 lokal
npm run dev                    # http://localhost:4321
```

Untuk deploy:

```bash
npx wrangler d1 create hamzah_finance          # salin database_id ke wrangler.jsonc
npx wrangler secret put ADMIN_PASSWORD        # password owner
npm run migrate:remote
npm run deploy
```

Tidak ada secret di repo. `/samples/` berisi laporan asli dan **di-gitignore** — jangan di-commit.

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Dev server Astro + D1 lokal via Wrangler |
| `npm run typecheck` | `wrangler types && astro check` |
| `npm test` | Tes parser (termasuk angka acuan sample asli, jika `/samples/` ada) |
| `npm run build` | Build SSR untuk Cloudflare |
| `npm run migrate:local` / `:remote` | Migrasi D1 |
| `npm run seed:demo` | Isi data contoh opsional ke D1 lokal (tidak jalan otomatis) |

## Fitur utama

- **Auth**: cookie session bertanda tangan, HttpOnly; semua halaman dan `/api/**` terproteksi kecuali `/login` dan `/api/auth/login`.
- **Penjualan**: order manual Web/WhatsApp dengan nomor otomatis `INV-WA-YYMMDD-NN` / `INV-WEB-YYMMDD-NN`, edit/hapus, tab kanal, pencarian, pagination.
- **Impor laporan**: Shopee & Lazada (`.xlsx`/`.csv`), Web generik. Alur Upload → Mapping → Preview → Konfirmasi → Undo. Tidak ada data tersimpan sebelum konfirmasi; seluruh batch dalam satu transaksi D1. Maksimal 10 MB.
- **Rekonsiliasi fee**: Shopee memakai hanya baris `Order` (baris `Sku` diabaikan); fee final = `gross − refund − voucher − payout`. Lazada: bruto = Σ `unitPrice`, semua baris biaya lain menjadi fee. Income yang belum cocok masuk `unmatched_income`, bukan dibuang.
- **Fee belum final**: estimasi rata-rata ras fee/bruto 90 hari pada kanal yang sama (0 bila belum ada data), ditandai “Belum final” di Penjualan/Ringkasan/Laba Rugi.
- **Pembelian & gaji**: halaman `/pembelian` dan `/gaji-karyawan` terpisah. PO otomatis `PO-YYMM-NN`, tandai lunas, biaya operasional, CRUD karyawan, payroll `pokok + tunjangan − potongan` (tanpa komisi). Payroll yang dicairkan masuk beban gaji — tidak dobel ke `expenses`. Link lama `/pembelian-gaji` otomatis dialihkan.
- **Laporan**: periode bulan kalender berdasarkan tanggal pesanan, perbandingan bulan sebelumnya, ekspor CSV UTF-8 BOM.
- **Mobile**: semua tabel berubah jadi kartu di layar sempit; bottom nav tetap menempel dengan FAB tengah untuk **Catat Penjualan** / **Impor Laporan**. Periode tersimpan di cookie `hf_period` dan ikut dibawa saat pindah halaman/tab.

## Aturan data

- Uang integer Rupiah; tampil `Rp 1.234.567` dan `- Rp 11.100`. Tanggal ISO `YYYY-MM-DD`, waktu Asia/Jakarta (WIB).
- Kanal hanya `shopee|lazada|web|whatsapp`. Marketplace = Shopee + Lazada.
- Pesanan `batal` tidak masuk omzet. Pendapatan bersih = Σ(bruto − refund − voucher) − potongan; laba kotor = pendapatan bersih − HPP; laba bersih = laba kotor − (payroll dicairkan + expenses).
- **HPP** = pembelian kategori `stok` + `kemasan` pada periode, berbasis **pembelian** (bukan stok/inventory). Ini keterbatasan yang disepakati; bila 0, UI menampilkan “HPP belum tercatat”.
- **Tidak menyimpan PII pembeli**: alamat, telepon, nama penerima, dan email tidak diimpor. `customer_name` hanya username pembeli.

## Struktur singkat

- `src/lib/db/` — skema Drizzle dan koneksi D1
- `src/lib/queries.ts` — agregasi untuk keempat halaman
- `src/lib/import/` — parser, preview, apply/undo (transaksional)
- `src/pages/api/` — endpoint CRUD, impor, ekspor, auth
- `migrations/` — skema SQL D1
- `tests/parser.test.ts` — tes money/date/parser dengan fixture dan sample asli
