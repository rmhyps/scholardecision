# DESIGN.md - ScholarDecision

Dokumen ini menetapkan arah visual dan interaksi resmi untuk aplikasi web **ScholarDecision** (GDSS TOPSIS dan Borda untuk seleksi penerima beasiswa).

## Identitas & Audiens

- **Jenis produk**: Portal evaluasi akademik berbasis peran untuk tiga pengambil keputusan (Kemahasiswaan, Dosen Wali, dan Pengelola Beasiswa).
- **Bahasa visual**: Tenang, terstruktur, dan berorientasi kejelasan tabel/matriks keputusan agar penilai dapat memeriksa angka, bobot, dan pengesahan tanpa gangguan dekoratif.

## Dial Arah

`Dial: ENERGY 1 / RHYTHM 2 / MOTION 1`

- **ENERGY 1**: Tenang dan formal sesuai konteks administrasi akademik.
- **RHYTHM 2**: Konsisten pada halaman matriks/tabel, dengan variasi penekanan pada blok status periode aktif, panel konsensus, dan lembar berita acara.
- **MOTION 1**: Transisi ringan pada hover dan pembukaan dialog (`prefers-reduced-motion` dihormati; tidak ada animasi berulang).

## Palet Warna

- **Inti 1 (Navy `#102847` / `#192940` / `#243551`)**: Struktur navigasi utama, header periode aktif, dan tindakan pengesahan berotoritas tinggi.
- **Inti 2 (Netral Slate `#f8fafc` / `#ffffff` / `#cbd5e1` / `#94a3b8` / `#475569` / `#0f172a`)**: Latar kerja bersih, lencana informasi (`bg-slate-200 text-navy-950`), serta variasi nada grafik bobot/peringkat agar tidak menambah keluarga warna di luar sistem.
- **Aksen Tunggal (Teal `#08745e` / `#0f766e`)**: Penanda aksi utama (`Button` primary), fokus keyboard, dan kandidat lolos kuota (`Prioritas Utama` / `Masuk Kuota`).
- **Semantik Status**: Peringatan batas kuota / validasi (`#b45309`, `orange-950` / `orange-100` / `orange-50`) hanya dipakai saat ada kondisi yang memerlukan tindakan penilai (misalnya seri batas kuota atau sesi draf), bukan sebagai warna hiasan pada grafik bobot normal.

## Tipografi

- **Antarmuka (`tailwind.config.js`)**: `Segoe UI, system-ui, sans-serif` dipilih secara sadar sebagai huruf sistem institusional kampus (akrab di perangkat desktop administrasi, nol beban unduhan webfont, dan mendukung `tabular-nums` penuh agar kolom IPK, penghasilan, bobot, preferensi TOPSIS, dan poin Borda lurus secara vertikal).
- **Hierarki Label**: Identitas merek (`ScholarDecision` / `GDSS TOPSIS & Borda`) dan label konteks halaman menggunakan *title/sentence case* biasa tanpa label kapital berjarak lebar (`tracking-widest`). `tracking-wide` dibatasi khusus pada kop surat resmi berita acara cetak (`ReportsPage.tsx`).
- **Dokumen Cetak**: `Georgia, serif` pada mode `@media print` untuk membedakan berita acara resmi dari ruang kerja interaktif.

## Elevasi, Ikon, dan Lencana

- **Hierarki Elevasi**:
  - **L0 (Datar / default)**: Seluruh kartu metrik, panel tabel, dan blok formulir duduk rata di bidang halaman dengan garis batas tipis `border-slate-200` tanpa bayangan.
  - **L1 (Permukaan mandiri / batas tempel)**: Kontainer mandiri halaman login dan kartu status pemuatan/kesalahan memakai `shadow-sm` tipis; kolom pertama tabel yang menempel saat geser horizontal memakai `shadow-[2px_0_4px_rgba(0,0,0,0.06)]`.
  - **L2 (Overlay di atas backdrop)**: Hanya komponen `Modal` dialog (`backdrop:bg-navy-950/60`) yang membawa `border-slate-200 shadow-lg`. Kelas bayangan lebar `shadow-xl` tidak digunakan.
- **Ikonografi**:
  - **Identitas Merek**: Menggunakan komponen SVG khusus `BrandMark` (`src/components/ui/BrandMark.tsx`) berbentuk perisai akademik dengan tiga batang peringkat bertingkat yang mewakili sintesis 3 penilai TOPSIS-Borda; dipakai konsisten pada halaman masuk dan sidebar.
  - **Ikon Fungsional**: Navigasi (`src/pages/index.ts`), kartu ringkasan (`MetricCard`), dan kartu peran (`LoginPage`) memakai metafora langsung domain akademik (`UsersRound` untuk kandidat/dosen wali, `ListChecks` kriteria, `Table2` matriks nilai, `ChartColumnIncreasing` TOPSIS, `ClipboardCheck` konsensus Borda, `ShieldCheck` pengesahan, `FileClock` jejak audit) dari `lucide-react` dengan `strokeWidth={1.75}` agar ringan dan tidak menyaingi angka matriks. Ikon dekoratif yang mengulang grafik atau teks terdekat dihilangkan.
- **Lencana / Badge**: `<Badge>` dibatasi hanya untuk status dinamis/transaksi (`Draf`, `Terkunci`, `Terverifikasi`, `Menunggu`, `Perlu Tindakan`, `Selesai`, `Info`, `Aktif`, `Masuk Kuota`, `Cadangan`, `Seri Batas Kuota`, `Cost`/`Benefit`, validasi bobot) serta kode ringkas entitas dalam tabel (`A01`, `C1`) atau peran penilai. Label konteks statis (`Portal Akademik`, `Periode aktif`, dan indikator `Periode Aktif:` pada header) ditampilkan sebagai teks tipografis biasa tanpa kapsul badge atau titik dekoratif.
