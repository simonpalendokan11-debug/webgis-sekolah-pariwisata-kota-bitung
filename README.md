# WebGIS Persebaran Sekolah dan Pariwisata Kota Bitung

Aplikasi Sistem Informasi Geografis berbasis web (**WebGIS**) interaktif yang memetakan **126 titik objek** (**96 fasilitas sekolah** dan **30 destinasi pariwisata**) pada **8 kecamatan** di Kota Bitung, Sulawesi Utara.

- **Live WebGIS (GitHub Pages):** https://simonpalendokan11-debug.github.io/webgis-sekolah-pariwisata-kota-bitung/
- **Repositori GitHub:** https://github.com/simonpalendokan11-debug/webgis-sekolah-pariwisata-kota-bitung

## Anggota Kelompok 5

| No | Nama | NIM |
|---:|------|-----|
| 1 | Simon Palendokan | 24208064 |
| 2 | Aurelia Relsi Patintingan | 24208074 |
| 3 | Novia Saputri | 24208076 |
| 4 | Chrystania Destri Sumolang | 24208021 |

## Fitur Utama

1. **Antarmuka Portal Modern (5 Menu Utama & Dark Mode)**
   - **Beranda:** Hero interaktif berlatar citra satelit Kota Bitung & Pulau Lembeh, 4 kartu ringkasan interaktif, dan pintasan modul.
   - **Peta Interaktif (Full-Width):** Toolbar filter horizontal (pencarian multi-field, segmen kategori, dropdown subkategori & kecamatan, peta tematik, toggle cluster, dan *drawer* **Daftar Lokasi**).
   - **Statistik:** Dashboard 4 kartu KPI, 3 grafik dinamis (*Chart.js*), dan **Ranking Kecamatan (#1–#8)** interaktif.
   - **Analisis GIS:** Panel khusus analisis spasial (Buffer, Jarak Terdekat, Ukur Jarak).
   - **Data & Laporan:** Tabel data interaktif dengan pencarian instan, tombol fokus peta, rute Google Maps, dan ekspor laporan.
   - **Dark Mode** persisten (`localStorage`) yang tersinkronisasi dengan warna grafik *Chart.js* dan responsif untuk perangkat *mobile*.

2. **Fitur Peta Interaktif**
   - **5 Pilihan Basemap:** OpenStreetMap (*default*), Citra Satelit (Esri), Topografi (OpenTopoMap), Carto Light, dan Carto Dark — dapat diubah melalui pill cepat kiri bawah maupun *Layer Control* kanan atas (sinkron 2 arah).
   - **Marker Clustering** (`Leaflet.markercluster`) dengan gelembung kontras tinggi dan sakelar aktif/nonaktif.
   - **Geolocation (Lokasi Saya)**, **Fullscreen Map**, **Print Map**, tombol **Home**, koordinat kursor *live*, dan **Legenda Peta** *collapsible*.
   - **Popup & Panel Detail Objek:** Popup tunggal modern dilengkapi rute Google Maps dan tombol *Lihat Detail Lengkap & Analisis* (dukungan `FOTO_URL`, metadata lengkap, salin koordinat, serta pintasan Buffer 1 km dan Cari Terdekat).

3. **Analisis Spasial GIS**
   - **Peta Tematik Kecamatan (Choropleth):** Mode kepadatan Total Objek, Sekolah, Pariwisata, atau Nonaktif.
   - **Analisis Buffer:** Radius 200 m – 10 km (preset cepat 500 m, 1 km, 3 km, 5 km), pusat dari objek atau klik peta, lengkap dengan ekspor CSV hasil buffer.
   - **Analisis Jarak Terdekat:** Menampilkan 5 objek terdekat (Semua / Sekolah / Pariwisata) dari objek, klik peta, atau lokasi GPS beserta tombol rute Google Maps.
   - **Pengukuran Jarak:** Mengukur jarak garis lurus antar 2 titik di peta atau antar 2 objek beserta estimasi waktu tempuh berkendara dan jalan kaki.

4. **Ekspor & Dokumentasi**
   - **Export Peta & Laporan PDF** (`html2canvas` + `jsPDF` + `AutoTable`).
   - **Export Data CSV** (format UTF-8 BOM siap buka di Microsoft Excel) dan **Print Map**.
   - **Validasi GeoJSON Otomatis** (`js/validator.js`) untuk memeriksa struktur `FeatureCollection`, rentang koordinat WGS84, dan integritas atribut sebelum dirender.

## Struktur Folder & Arsitektur Modular

```text
05_WebGIS/
├── index.html                  # Halaman utama portal 5 menu (ES6 module entry)
├── README.md                   # Dokumentasi teknis aplikasi
├── Dokumentasi_WebGIS.pdf      # Laporan dokumentasi proyek Kelompok 5
├── assets/
│   ├── icons/favicon.svg       # Ikon aplikasi
│   └── images/                 # Tangkapan layar dokumentasi
├── css/
│   └── style.css               # Stylesheet utama, Dark Mode, responsif, & print
├── data/
│   ├── sekolah_pariwisata.geojson  # 126 titik (96 Sekolah, 30 Pariwisata)
│   ├── batas_kabupaten.geojson     # Poligon batas kabupaten/kota
│   └── batas_kecamatan.geojson     # Poligon 12 kecamatan (8 Kota Bitung)
└── js/
    ├── config.js               # Konstanta peta, warna, state terpusat, & utilitas XSS
    ├── validator.js            # Validasi struktur & koordinat GeoJSON otomatis
    ├── map.js                  # Inisialisasi Leaflet, 5 basemap, popup, tematik, legenda
    ├── filters.js              # Pencarian, filter kombinasi, cluster, & drawer lokasi
    ├── charts.js               # Dashboard statistik Chart.js & Ranking Kecamatan
    ├── analysis.js             # Buffer, Jarak Terdekat, & Pengukuran Jarak
    ├── export.js               # Export PDF (dengan peta), CSV data, & CSV buffer
    ├── ui.js                   # Navigasi 5 menu, tabel data, Dark Mode, GPS, Fullscreen
    └── main.js                 # Entry point & pemuatan paralel GeoJSON
```

## Cara Menjalankan Secara Lokal

Karena aplikasi menggunakan `fetch()` untuk memuat file GeoJSON dan ES6 Modules (`<script type="module">`), jalankan melalui server HTTP lokal (bukan `file://`):

1. **Menggunakan VS Code Live Server:**
   - Buka folder `05_WebGIS` di VS Code.
   - Klik kanan [index.html](index.html) → pilih **Open with Live Server**.
2. **Atau menggunakan Python / Node:**
   ```bash
   python -m http.server 8000
   ```
   Lalu buka `http://localhost:8000` di browser.

## Teknologi yang Digunakan

- HTML5, CSS3, JavaScript (ES6 Modules)
- [Leaflet.js v1.9.4](https://leafletjs.com/) & [Leaflet.markercluster v1.5.3](https://github.com/Leaflet/Leaflet.markercluster)
- [Chart.js v4.4.3](https://www.chartjs.org/)
- [jsPDF v2.5.1](https://github.com/parallax/jsPDF), `jspdf-autotable v3.8.2`, & `html2canvas v1.4.1`
- OpenStreetMap, Esri World Imagery, OpenTopoMap, & CARTO Basemaps
