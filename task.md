# TASK: Hamzah Finance — ubah 4 layout statis jadi aplikasi akuntansi yang jalan pakai data real

## 1. Konteks
Owner: Refri (brand Hamzah Quran, jual IQRO & Al-Quran anak). Kanal penjualan **hanya 4**: `shopee`, `lazada`, `web` (website sendiri), `whatsapp`. Sudah ada 4 layout statis (hasil Google Stitch, Tailwind + Material Symbols) berisi angka dummy. Tugas: jadikan aplikasi web sungguhan di mana semua angka dihitung dari database, bisa input manual, dan bisa import file laporan marketplace (xlsx/CSV).

Pengguna: 1 owner (single tenant), UI bahasa Indonesia, prioritas desktop tapi tetap rapi di mobile.

## 2. Input yang sudah ada
Folder `/design/` (copy dulu):
- `dashboard_ringkasan_keuangan.html` → **Ringkasan**
- `pencatatan_penjualan_marketplace_wa.html` → **Penjualan**
- `laporan_laba_rugi.html` → **Laba Rugi**
- `pembelian_gaji_karyawan.html` → **Pembelian & Gaji**

Folder `/samples/` (di-gitignore, jangan pernah di-commit):
- `Pesanan261001-261031.xlsx` → sample laporan pesanan Shopee (sheet `orders`)
- `Pencairan261001-261114.xlsx` → sample laporan penghasilan Shopee (sheet `Penghasilan`)
- `Lazada-Order.xlsx` → sample pesanan Lazada
- `Lazada-Pencairan.csv` → sample pencairan Lazada (UTF-8 BOM, delimiter `;`)
- `Lazada-Pencairan.xlsx` → versi `.xlsx` dari pencairan Lazada (sheet `Income Overview`)

Aturan desain:
- Pertahankan tampilan **1:1**. Jangan redesign. Ambil design tokens (warna `light-*`, spacing `gutter-*`, ukuran font `label-md`/`body-md`/`mono-md`, dst) dari `tailwind.config` di `<head>` layout, pindahkan ke config Tailwind project.
- Font: Instrument Sans, Wix Madefor Display, Source Code Pro. Icon: Material Symbols Outlined.
- Sidebar, header, dan selector periode dipakai bersama → satu layout component.
- Hapus SEMUA angka & teks dummy hardcoded. Sediakan empty state rapi.
- **Penyesuaian kanal** (layout lama menyebut TikTok Shop & Tokopedia, ganti ke kanal nyata): kontribusi kanal & filter tab jadi Semua / Marketplace (Shopee + Lazada) / Web / WhatsApp; kartu atas di halaman Penjualan jadi 4 kartu (Omzet Marketplace, Omzet Web, Omzet WhatsApp, Biaya Potongan) dengan gaya kartu yang sama; baris Laba Rugi "TikTok Shop & Tokopedia" diganti "Penjualan Lazada" dan ditambah "Penjualan Web". Dropdown saluran di modal: WhatsApp Direct, Web, Shopee, Lazada.

## 3. Stack (jangan ganti tanpa tanya)
- Astro (SSR) + Tailwind CSS v4 + TypeScript, deploy ke Cloudflare (Pages/Workers adapter)
- Database: Cloudflare D1 + Drizzle ORM, migrasi di `/migrations`
- Interaktivitas: vanilla TS / Astro islands kecil, tanpa React kecuali terpaksa
- Baca file: library xlsx (mis. `xlsx`/SheetJS atau `exceljs`) untuk `.xlsx`, parser CSV untuk `.csv`; harus jalan di runtime Cloudflare
- Auth: single owner, password dari env `ADMIN_PASSWORD`, session cookie bertanda tangan (HttpOnly, Secure). Semua halaman dan endpoint wajib terproteksi
- `npm run dev` harus jalan lokal (D1 lokal via wrangler). README singkat: setup, migrate, dev, deploy

## 4. Aturan data umum
- Uang disimpan **integer Rupiah**, tanpa float. Tampil `Rp 1.234.567`, negatif `- Rp 11.100`.
- Zona waktu **Asia/Jakarta**. Tanggal ISO `YYYY-MM-DD`.
- Periode = bulan kalender, dihitung dari **tanggal pesanan dibuat** (metode berbasis pesanan / akrual), bukan tanggal dana cair.
- Persentase perubahan dibanding bulan sebelumnya; kalau sebelumnya 0 tampilkan "–".
- **Minimasi data pribadi**: saat import, JANGAN simpan alamat, no. telepon, atau nama penerima. Untuk `customer_name` simpan username pembeli saja.

## 5. Skema database (minimum, boleh ditambah)
- `sales_orders`: id, channel (`shopee|lazada|web|whatsapp`), order_no, order_date, customer_name, items_desc, status (`selesai|dikirim|proses_cair|lunas|retur|batal`), order_status_raw, gross_amount, seller_voucher, refund_amount, admin_fee, tax_amount, payout_amount nullable, fee_is_final (bool), released_at nullable, source (`manual|import`), import_batch_id, created_at. **Unique (channel, order_no)**.
- `sales_order_fees`: order_id, fee_key, amount (rincian per jenis biaya, supaya laporan bisa dipecah)
- `import_batches`: id, channel, kind (`orders|income`), filename, row_total, row_inserted, row_updated, row_skipped, row_unmatched, created_at
- `unmatched_income`: id, batch_id, channel, order_no, raw_json, resolved_at nullable (baris income yang pesanannya belum ada)
- `import_mappings`: channel, kind, mapping_json, updated_at
- `purchases`: id, po_no, supplier, items_desc, category (`stok|kemasan|lainnya`), purchase_date, due_date, total, paid_at nullable. Status dihitung: lunas bila `paid_at` ada; jatuh tempo bila belum lunas dan `due_date < hari ini`; sisanya belum lunas
- `expenses`: id, date, category (`iklan|operasional_gudang|lainnya`), description, amount
- `employees`: id, name, role, base_salary, allowance, headcount default 1, is_active
- `payroll_runs`: id, period (`YYYY-MM`), transfer_date, status (`draft|dicairkan`), total, paid_at
- `payroll_items`: run_id, employee_id, base, allowance, deduction, net
- Keputusan owner: **tanpa komisi**. `commission_rule`/`commission_percent` dan kartu total komisi tidak dibuat.
- Payroll yang dicairkan otomatis jadi beban gaji di Laba Rugi (jangan dobel ke `expenses`).

## 6. Definisi akuntansi (jangan diubah)
Per pesanan:
- Pesanan `batal` tidak dihitung di omzet.
- `gross_amount` = subtotal pesanan (jumlah × harga setelah diskon penjual), digabung per no. pesanan.
- **Potongan marketplace** per pesanan = `gross_amount − refund_amount − seller_voucher − payout_amount` saat income sudah ada (final). Ini otomatis mencakup semua biaya platform, selisih ongkir, dan pajak, sehingga **net = payout asli**. Rinciannya disimpan di `sales_order_fees` (Biaya Administrasi, Proses Pesanan, Gratis Ongkir XTRA, Layanan Promo XTRA+, Komisi AMS, PPh 22, selisih ongkir, dst) dan dipecah di laporan.
- Pesanan `selesai` yang income-nya belum ada: `fee_is_final = false`, potongan **diestimasi** = rata-rata rasio potongan/bruto pesanan final di kanal yang sama (90 hari terakhir; kalau belum ada data, 0 dan tampil "belum ada estimasi"). Tampilkan penanda "estimasi" di UI. Saat income masuk, nilai diganti angka asli.
- WhatsApp: potongan default 0. Web: potongan default 0, tapi sediakan field opsional biaya payment gateway/ongkir ditanggung toko.

Laporan:
- Pendapatan Bersih = Σ (bruto − refund − voucher penjual) − Σ potongan marketplace
- HPP = Σ `purchases` pada periode (stok + kemasan). Basis pembelian, bukan stok. Catat di README sebagai keterbatasan.
- Laba Kotor = Pendapatan Bersih − HPP
- Beban Operasional = payroll dicairkan + `expenses`
- Laba Bersih = Laba Kotor − Beban Operasional
- **Badge "Belum final"** di Laba Rugi & Ringkasan bila periode masih punya pesanan dengan `fee_is_final = false`: tampilkan jumlah pesanan estimasi dan "income terakhir s/d tanggal X" (max `released_at`). Income Shopee baru lengkap sekitar 14–20 hari setelah akhir bulan.

## 7. Perilaku per halaman

### Penjualan
- Kartu dari DB (lihat penyesuaian kanal). Tabel: tab filter, search no. order & pelanggan, sort tanggal desc, pagination. Kolom Admin menampilkan penanda "est." bila belum final.
- **Catat Penjualan** menyimpan sungguhan, validasi (tanggal, pelanggan, bruto > 0, potongan ≤ bruto). Nomor WA auto `INV-WA-YYMMDD-NN`, Web auto `INV-WEB-YYMMDD-NN` (bisa diedit). Edit & hapus (hapus pakai konfirmasi).
- Tombol **Impor Laporan** (ganti label "Impor CSV MP"): lihat bagian 8. Tambahkan panel kecil "Belum cocok" (jumlah baris income tanpa pesanan) yang bisa dibuka.

### Ringkasan
- Omzet Bruto, Laba Bersih (+margin), Pembelian & HPP (+nominal belum lunas), Beban Gaji (+staf & tanggal gajian) semua dari query.
- Kontribusi kanal: 4 kanal, jumlah order, omzet, bar proporsi; total potongan marketplace.
- Agenda Keuangan otomatis: (a) pembelian belum lunas/jatuh tempo, (b) payroll draft, (c) pesanan marketplace `selesai` yang income-nya belum ada (jumlah order + nominal estimasi).
- Aktivitas terbaru: gabungan penjualan, pembelian, gaji, 10 terbaru.

### Laba Rugi
- Dua kolom (periode terpilih vs bulan sebelumnya) + selisih %, baris sesuai layout (dengan penyesuaian kanal) dan potongan marketplace bisa di-expand per jenis biaya.
- **Ekspor CSV** benar-benar mengunduh (UTF-8 BOM, aman di Excel/Google Sheets).

### Pembelian & Gaji
- Pembelian: **Tambah Pembelian** (no. PO auto `PO-YYMM-NN` bisa diedit), tandai lunas, edit/hapus.
- Gaji: CRUD karyawan; pokok + tunjangan − potongan = diterima (tanpa komisi, sesuai keputusan owner), bisa dikoreksi pada draft sebelum dicairkan.
- **Hitung & Cairkan Gaji** hanya untuk baris dicentang → buat payroll run (`dicairkan`), tidak bisa dobel untuk karyawan+periode yang sama.

## 8. Import laporan marketplace (fitur terpenting)
Dua jenis file per marketplace: **pesanan** (membuat omzet & status) dan **penghasilan/income** (mengisi biaya final, refund, tanggal cair). Terima `.xlsx` dan `.csv` (deteksi delimiter `,`/`;`, BOM, encoding).

Alur UI: Upload → (mapping bila perlu) → Pratinjau (baru / update / dilewati / belum cocok / error beserta alasan) → Konfirmasi → ringkasan hasil. **Tidak ada yang tersimpan sebelum konfirmasi.** Semua dalam satu transaksi; error tidak boleh meninggalkan data setengah masuk. Batch tercatat di `import_batches` dan bisa di-**undo**. Batas ukuran 10 MB.

Umum:
- Normalisasi angka (`1.234.567`, `1,234,567.00`, "Rp", tanda minus) dan tanggal ke ISO WIB.
- Upsert berdasarkan (channel, order_no). Tidak boleh ada duplikat.
- Mapper kolom tetap tersedia sebagai fallback (preview 5 baris, mapping disimpan per kanal+jenis) bila header tidak dikenali. Cocokkan header case-insensitive, trim spasi.

### 8a. Shopee (sudah divalidasi dengan sample asli — implementasikan persis)
**File pesanan** (`.xlsx`, sheet `orders`, header di baris 1, ±50 kolom):
- Kunci `No. Pesanan`. Kolom dipakai: `Status Pesanan`, `Waktu Pesanan Dibuat`, `Waktu Pesanan Selesai`, `Nama Produk`, `Nama Variasi`, `Jumlah`, `Subtotal Pesanan`, `Total Pembayaran`, `Metode Pembayaran`, `Username (Pembeli)`.
- **Satu pesanan bisa punya banyak baris (satu per produk)**: sample 193 baris = 178 pesanan. Gabungkan per `No. Pesanan`: jumlahkan `Subtotal Pesanan` jadi `gross_amount`, gabungkan nama produk + variasi + qty jadi `items_desc`.
- `Status Pesanan`: `Selesai` → `selesai`, `Batal` → `batal`. Status lain (dikirim, belum bayar, pengembalian, dll) dipetakan sewajarnya dan nilai aslinya disimpan di `order_status_raw`; status yang tidak dikenal masuk pratinjau sebagai peringatan, bukan error.
- Abaikan dan jangan simpan: `Alamat Pengiriman`, `No. Telepon`, `Nama Penerima`, `Kota/Kabupaten`, `Provinsi`.

**File income** (`.xlsx`, sheet `Penghasilan`):
- **Header ada di baris ke-3** (dua baris di atasnya header bertingkat, abaikan). Sheet `Summary`, `Seller Fee`, `Shipping Fee Discrepancy` tidak dipakai untuk data pesanan (`Summary` hanya untuk verifikasi total, lihat tes).
- **Setiap pesanan muncul dua kali**: baris `Lihat berdasarkan = Order` dan baris `= Sku`. **Pakai hanya baris `Order`.** Menjumlah semua baris membuat angka dobel.
- Kolom: `No. Pesanan`, `Waktu Pesanan Dibuat`, `Tanggal Dana Dilepaskan` (→ `released_at`), `Total Penghasilan` (→ `payout_amount`), `Harga Produk`, `Jumlah Pengembalian Dana ke Pembeli` (→ `refund_amount`), `No. Pengajuan` (terisi bila ada retur), `Voucher disponsor oleh Penjual` (→ `seller_voucher`), semua kolom berawalan `Biaya ` (Administrasi, Proses Pesanan, Gratis Ongkir XTRA, Transaksi, Layanan Promo XTRA+, Kampanye, Komisi AMS, Isi Saldo Otomatis), `PPh 22`, dan kolom ongkir (`Ongkir Dibayar Pembeli`, `Ongkos Kirim yang Dibayarkan`, `Gratis Ongkir dari Shopee`, dst) untuk hitung selisih ongkir.
- Cocokkan ke `sales_orders` lewat `No. Pesanan`: isi `payout_amount`, `refund_amount`, `seller_voucher`, rincian `sales_order_fees`, `released_at`, `fee_is_final = true`, status → `lunas` (atau `retur` bila ada refund/pengajuan).
- Baris income yang pesanannya belum ada di database → simpan ke `unmatched_income` (jangan dibuang). Otomatis dicocokkan ulang setiap kali file pesanan baru diimpor.

**Angka acuan dari sample (jadikan unit test)**:
- File pesanan: 193 baris, 178 pesanan unik (agregasi per `No. Pesanan` menghasilkan 158 order `selesai` + 20 `batal`).
- File income: 245 pesanan (baris `Order`), 268 baris `Sku`; Σ `Total Penghasilan` baris `Order` = **24.135.779** (harus sama dengan "Total yang Dilepas" di sheet `Summary`; jika dijumlah semua baris hasilnya 48.271.558 = salah).
- Σ semua kolom `Biaya*` = 7.086.651; Σ `PPh 22` = 117.220; 1 pesanan dengan refund (`261022B1QMKSD6`).
- Pencocokan sample: 157 pesanan ada di kedua file; 88 hanya di income (55 dibuat September, 33 November → masuk `unmatched_income`); 21 hanya di pesanan (20 `Batal`, 1 `Selesai` = `2610314EVDPENA` → `selesai` dengan `fee_is_final = false`).
- Untuk 157 pesanan yang cocok, `Harga Produk` income = Σ `Subtotal Pesanan` pesanan.

### 8b. Lazada (sample asli sudah tersedia dan terverifikasi)
- `Lazada-Order.xlsx`: 6 baris → 5 order unik. Bruto = Σ `unitPrice` per `orderNumber` (bukan `paidPrice` dan tidak dikurangi diskon). `confirmed` → `dikirim`.
- `Lazada-Pencairan.csv` / `.xlsx` (sheet `Income Overview`): 58 baris, 7 order. Group per `(order, SKU)`; `Omset Penjualan` = bruto, semua baris biaya lain (termasuk `Biaya Afiliasi Bersponsor`) dijumlah jadi potongan; `seller_voucher = 0`; `released_at` = tanggal baris `Omset Penjualan`; status → `lunas`.
- Angka acuan: Σ bruto **1.024.000**, Σ fee **194.289**, Σ payout **829.711**, 2 order `unmatched_income` bila data pesanan belum diimpor.

### 8c. Web (website sendiri)
Pesanan web masuk lewat input manual atau impor file generik (xlsx/CSV) memakai mapper. Tidak ada jenis file income; status default `lunas`, `fee_is_final = true`.

### 8d. WhatsApp
Hanya input manual.

## 9. Urutan kerja (berhenti dan minta review di akhir tiap fase)
1. **Fondasi**: init, Tailwind tokens, layout shell, auth, D1 + migrasi, util Rupiah/tanggal. *Cek: 4 halaman render dengan desain sama, login berfungsi.*
2. **Penjualan manual** (WA, Web): CRUD, kartu & tabel dari DB, filter/search. *Cek: catat 1 order WA, angka kartu berubah.*
3. **Import Shopee**: parser xlsx pesanan + income, preview, upsert, `unmatched_income`, estimasi/final, undo, unit test dengan angka acuan di 8a. *Cek: impor file yang sama dua kali tidak menggandakan data; Σ payout = 24.135.779.*
4. **Pembelian & Gaji**.
5. **Laba Rugi + Ekspor CSV**, lalu **Ringkasan**.
6. **Import Lazada** (setelah ada sample) dan impor generik Web.
7. **Polish**: empty/error/loading state, responsive, README, `npm run seed:demo` opsional (tidak jalan otomatis).

## 10. Definition of done
- `npm run build`, `npm run typecheck`, dan tes parser lolos.
- Tidak ada angka dummy tersisa di source.
- Total di Ringkasan, Penjualan, dan Laba Rugi konsisten untuk periode yang sama.
- Semua endpoint butuh login, input divalidasi di server, tidak ada secret di repo (`.env.example` saja), `/samples/` di-gitignore, tidak ada data pribadi pembeli yang tersimpan.

## 11. Tanyakan ke owner jika belum jelas
- Sample Lazada (pesanan + pencairan) dan format ekspor pesanan website.
- Rumus komisi sebenarnya per peran, dan apakah dasar "omzet terverifikasi" = pesanan non-batal atau hanya yang sudah cair.
- Apakah perlu stok/inventory beneran (fase lanjutan) atau cukup basis pembelian.