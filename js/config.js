/**
 * Konfigurasi pusat, konstanta simbolisasi, state terpusat, dan fungsi utilitas umum WebGIS Kota Bitung.
 */

// Konfigurasi pusat peta (Kota Bitung, Sulawesi Utara)
export const MAP_CENTER = [1.455, 125.185];
export const MAP_ZOOM = 12;

// Batas geografis wajar untuk validasi koordinat wilayah Sulawesi Utara / Kota Bitung
export const BITUNG_BOUNDS = {
    minLat: 1.0,
    maxLat: 2.0,
    minLng: 124.5,
    maxLng: 125.6
};

// Warna simbolisasi berdasarkan kategori dan layer batas administrasi
export const COLORS = {
    sekolah: "#2563eb",
    pariwisata: "#f97316",
    default: "#6b7280",
    kabupaten: "#1e293b",
    kecamatan: "#0f766e"
};

// Simbolisasi 11 subkategori (pin tetes air + warna unik + ikon tematik)
export const SUBCATEGORY_STYLES = {
    // 6 Jenjang Sekolah (ikon gedung sekolah dengan warna berbeda tiap jenjang)
    TK: {
        category: "Sekolah",
        label: "TK",
        color: "#0891b2",
        shadow: "#155e75",
        icon: "school"
    },
    SD: {
        category: "Sekolah",
        label: "SD",
        color: "#dc2626",
        shadow: "#7f1d1d",
        icon: "school"
    },
    SMP: {
        category: "Sekolah",
        label: "SMP",
        color: "#2563eb",
        shadow: "#1e3a8a",
        icon: "school"
    },
    SMA: {
        category: "Sekolah",
        label: "SMA",
        color: "#4f46e5",
        shadow: "#312e81",
        icon: "school"
    },
    SMK: {
        category: "Sekolah",
        label: "SMK",
        color: "#0d9488",
        shadow: "#115e59",
        icon: "school"
    },
    "PERGURUAN TINGGI": {
        category: "Sekolah",
        label: "Perguruan Tinggi",
        color: "#7c3aed",
        shadow: "#4c1d95",
        icon: "school"
    },
    // 5 Subkategori Pariwisata (gaya pin serasi dengan ikon tematik masing-masing)
    "Wisata Alam": {
        category: "Pariwisata",
        label: "Wisata Alam",
        color: "#16a34a",
        shadow: "#14532d",
        icon: "alam"
    },
    "Wisata Buatan": {
        category: "Pariwisata",
        label: "Wisata Buatan",
        color: "#ea580c",
        shadow: "#9a3412",
        icon: "buatan"
    },
    "Wisata Edukasi": {
        category: "Pariwisata",
        label: "Wisata Edukasi",
        color: "#d97706",
        shadow: "#78350f",
        icon: "edukasi"
    },
    "Wisata Religi": {
        category: "Pariwisata",
        label: "Wisata Religi",
        color: "#db2777",
        shadow: "#831843",
        icon: "religi"
    },
    "Wisata Sejarah": {
        category: "Pariwisata",
        label: "Wisata Sejarah",
        color: "#854d0e",
        shadow: "#422006",
        icon: "sejarah"
    }
};

export const SUBCATEGORY_ORDER = {
    Sekolah: ["TK", "SD", "SMP", "SMA", "SMK", "PERGURUAN TINGGI"],
    Pariwisata: [
        "Wisata Alam",
        "Wisata Buatan",
        "Wisata Edukasi",
        "Wisata Religi",
        "Wisata Sejarah"
    ]
};

// Skala gradasi warna untuk Peta Tematik Kecamatan (Choropleth)
export const THEMATIC_CONFIG = {
    total: {
        title: "Tematik: Total Objek",
        grades: [
            { min: 1, max: 10, label: "1 – 10 objek", color: "#ccfbf1" },
            { min: 11, max: 15, label: "11 – 15 objek", color: "#5eead4" },
            { min: 16, max: 22, label: "16 – 22 objek", color: "#14b8a6" },
            { min: 23, max: Infinity, label: "> 22 objek", color: "#0f766e" }
        ]
    },
    sekolah: {
        title: "Tematik: Jumlah Sekolah",
        grades: [
            { min: 1, max: 8, label: "1 – 8 sekolah", color: "#dbeafe" },
            { min: 9, max: 12, label: "9 – 12 sekolah", color: "#93c5fd" },
            { min: 13, max: 18, label: "13 – 18 sekolah", color: "#3b82f6" },
            { min: 19, max: Infinity, label: "> 18 sekolah", color: "#1d4ed8" }
        ]
    },
    pariwisata: {
        title: "Tematik: Jumlah Pariwisata",
        grades: [
            { min: 1, max: 2, label: "1 – 2 wisata", color: "#ffedd5" },
            { min: 3, max: 4, label: "3 – 4 wisata", color: "#fdba74" },
            { min: 5, max: 6, label: "5 – 6 wisata", color: "#fb923c" },
            { min: 7, max: Infinity, label: "> 6 wisata", color: "#ea580c" }
        ]
    }
};

// State aplikasi terpusat agar mudah disinkronkan antar modul
export const state = {
    rawSchoolTourismData: null,
    rawKecamatanData: null,
    validationReport: null,
    kecamatanStatsMap: new Map(),
    initialBounds: null,
    currentFilter: "Semua",
    currentSubCategory: "Semua",
    currentKecamatan: "Semua",
    currentSearchQuery: "",
    currentThematicMode: "none",
    isClusteringEnabled: true,
    isLegendCollapsed: false,
    activeClusterGroup: null,
    legendContainer: null,
    renderedEntries: [],

    // State Analisis Spasial
    activeMapTool: null, // null | "buffer" | "nearest" | "measure"
    currentBufferCenter: null,
    currentBufferRadius: 1000,
    measureTempPointA: null,
    lastBufferSummary: null,
    lastDistanceSummary: null,
    lastNearestSummary: null,
    lastUserLocation: null,
    activePopupObject: null,
    selectedDetailObject: null,

    // State Dashboard & Navigasi Portal
    dashboardCharts: {
        category: null,
        kecamatan: null,
        subkategori: null
    },
    latestChartPayload: null,
    pendingChartData: null,
    isStatsTabVisible: false,
    currentMainView: "beranda",
    hasMapBeenShown: false,
    heroBgMap: null
};

// Registry callback lintas modul untuk mencegah circular dependency
export const appHooks = {
    switchMainView: () => {},
    renderDashboardCharts: () => {},
    resizeDashboardCharts: () => {},
    updateDashboardStatistics: () => {},
    renderDataTable: () => {},
    runBufferAnalysis: () => {},
    runNearestAnalysis: () => {},
    syncBufferRadiusUI: () => {},
    exportReportToPDF: () => {},
    exportFilteredDataToCSV: () => {},
    exportBufferResultToCSV: () => {},
    getActiveFilterDescription: () => "Semua data (tanpa filter)"
};

/**
 * Helper debounce untuk mencegah pemrosesan berlebih saat input cepat.
 */
export function debounce(fn, delayMs) {
    let timerId = null;
    return function (...args) {
        if (timerId) {
            clearTimeout(timerId);
        }
        timerId = setTimeout(() => {
            fn.apply(this, args);
        }, delayMs);
    };
}

/**
 * Mengembalikan warna marker sesuai nilai atribut KATEGORI pada GeoJSON.
 */
export function getMarkerColor(category) {
    if (category === "Sekolah") {
        return COLORS.sekolah;
    }
    if (category === "Pariwisata") {
        return COLORS.pariwisata;
    }
    return COLORS.default;
}

const SUBCATEGORY_STYLE_LOOKUP = new Map(
    Object.entries(SUBCATEGORY_STYLES).map(([key, val]) => [key.toLowerCase(), val])
);

/**
 * Mengembalikan konfigurasi simbol (warna, bayangan, ikon, label) berdasarkan SUB_KAT & KATEGORI.
 */
export function getSubCategoryStyle(subCategory, category = "") {
    const normalized = subCategory ? String(subCategory).trim().toLowerCase() : "";
    if (normalized && SUBCATEGORY_STYLE_LOOKUP.has(normalized)) {
        return SUBCATEGORY_STYLE_LOOKUP.get(normalized);
    }

    if (category === "Sekolah") {
        return {
            category: "Sekolah",
            label: subCategory || "Sekolah",
            color: COLORS.sekolah,
            shadow: "#1e3a8a",
            icon: "school"
        };
    }
    if (category === "Pariwisata") {
        return {
            category: "Pariwisata",
            label: subCategory || "Pariwisata",
            color: COLORS.pariwisata,
            shadow: "#9a3412",
            icon: "buatan"
        };
    }
    return {
        category: category || "Lainnya",
        label: subCategory || "Objek",
        color: COLORS.default,
        shadow: "#374151",
        icon: "buatan"
    };
}

/**
 * Mengamankan teks agar tidak dieksekusi sebagai HTML mentah (pencegahan XSS).
 */
export function escapeHtml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/**
 * Menangani nilai atribut kosong tanpa mengarang data baru.
 */
export function formatValue(value) {
    if (value === null || value === undefined || String(value).trim() === "") {
        return "Tidak tersedia";
    }
    return escapeHtml(String(value).trim());
}

/**
 * Memformat jarak dalam meter menjadi teks yang mudah dibaca (m / km).
 */
export function formatDistance(meters) {
    if (meters < 1000) {
        return `${Math.round(meters)} m`;
    }
    return `${(meters / 1000).toFixed(2)} km`;
}

/**
 * Membuat URL arah rute Google Maps menuju koordinat tujuan
 * (otomatis memakai lokasi pengguna sebagai titik awal jika Geolocation aktif).
 */
export function buildGoogleMapsRouteUrl(destLat, destLng) {
    const dest = `${Number(destLat).toFixed(6)},${Number(destLng).toFixed(6)}`;
    if (state.lastUserLocation) {
        const orig = `${state.lastUserLocation.lat.toFixed(6)},${state.lastUserLocation.lng.toFixed(6)}`;
        return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(orig)}&destination=${encodeURIComponent(dest)}&travelmode=driving`;
    }
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}&travelmode=driving`;
}

let toastTimer = null;

/**
 * Menampilkan notifikasi toast singkat pada area layar.
 */
export function showToast(message) {
    const toastEl = document.getElementById("toast-notification");
    if (!toastEl) return;

    toastEl.textContent = message;
    toastEl.hidden = false;

    if (toastTimer) {
        clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
        toastEl.hidden = true;
    }, 3200);
}
