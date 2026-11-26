// Konfigurasi pusat peta (Kota Bitung, Sulawesi Utara)
const MAP_CENTER = [1.455, 125.185];
const MAP_ZOOM = 12;

// Warna simbolisasi berdasarkan kategori dan layer batas administrasi
const COLORS = {
    sekolah: "#2563eb",
    pariwisata: "#f97316",
    default: "#6b7280",
    kabupaten: "#1e293b",
    kecamatan: "#0f766e"
};

// Inisialisasi peta Leaflet
const map = L.map("map").setView(MAP_CENTER, MAP_ZOOM);

// Menambahkan basemap OpenStreetMap
const osmLayer = L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors"
    }
).addTo(map);

// Pane khusus batas administrasi agar selalu berada di bawah marker titik
map.createPane("batasPane");
map.getPane("batasPane").style.zIndex = 350;

// Grup layer untuk dikelola oleh Layer Control
const batasKabupatenGroup = L.layerGroup().addTo(map);
const batasKecamatanGroup = L.layerGroup().addTo(map);
const schoolTourismGroup = L.featureGroup().addTo(map);

// Menambahkan Leaflet Layer Control
const baseMaps = {
    "OpenStreetMap": osmLayer
};

const overlayMaps = {
    "Sekolah & Pariwisata": schoolTourismGroup,
    "Batas Kabupaten/Kota": batasKabupatenGroup,
    "Batas Kecamatan": batasKecamatanGroup
};

L.control.layers(baseMaps, overlayMaps, {
    collapsed: window.innerWidth <= 768
}).addTo(map);

// Menyimpan data GeoJSON utama agar filter dan pencarian tidak perlu fetch ulang
let rawSchoolTourismData = null;
let currentFilter = "Semua";
let currentSearchQuery = "";
let renderedEntries = [];

/**
 * Mengembalikan warna marker sesuai nilai atribut KATEGORI pada GeoJSON.
 */
function getMarkerColor(category) {
    if (category === "Sekolah") {
        return COLORS.sekolah;
    }
    if (category === "Pariwisata") {
        return COLORS.pariwisata;
    }
    return COLORS.default;
}

/**
 * Mengamankan teks agar tidak dieksekusi sebagai HTML mentah.
 */
function escapeHtml(value) {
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
function formatValue(value) {
    if (value === null || value === undefined || String(value).trim() === "") {
        return "Tidak tersedia";
    }
    return escapeHtml(String(value).trim());
}

/**
 * Membuat konten HTML popup informasi objek berdasarkan atribut GeoJSON.
 */
function createPopupContent(properties) {
    const p = properties || {};
    const kategori = p.KATEGORI;
    const kabupaten = p.KABUPATEN_ || p.KABUPATEN;

    let badgeClass = "badge-default";
    if (kategori === "Sekolah") {
        badgeClass = "badge-sekolah";
    } else if (kategori === "Pariwisata") {
        badgeClass = "badge-pariwisata";
    }

    return `
        <div class="popup-content">
            <div class="popup-header">
                <span class="popup-badge ${badgeClass}">${formatValue(kategori)}</span>
                <h3 class="popup-title">${formatValue(p.NAMA_OBJ)}</h3>
            </div>
            <table class="popup-table">
                <tr>
                    <th>Kategori</th>
                    <td>${formatValue(kategori)}</td>
                </tr>
                <tr>
                    <th>Subkategori</th>
                    <td>${formatValue(p.SUB_KAT)}</td>
                </tr>
                <tr>
                    <th>Alamat</th>
                    <td>${formatValue(p.ALAMAT)}</td>
                </tr>
                <tr>
                    <th>Desa/Kelurahan</th>
                    <td>${formatValue(p.DESA_KEL)}</td>
                </tr>
                <tr>
                    <th>Kecamatan</th>
                    <td>${formatValue(p.KECAMATAN)}</td>
                </tr>
                <tr>
                    <th>Kabupaten/Kota</th>
                    <td>${formatValue(kabupaten)}</td>
                </tr>
            </table>
        </div>
    `;
}

/**
 * Menampilkan pesan error pada area peta jika gagal memuat data.
 */
function showMapError(message) {
    const errorBox = document.getElementById("map-error");
    if (errorBox) {
        errorBox.textContent = message;
        errorBox.hidden = false;
    }
}

/**
 * Memperbarui informasi ringkasan yang dihitung langsung dari GeoJSON.
 */
function updateAdditionalInfo(data) {
    const features = Array.isArray(data.features) ? data.features : [];
    const totalSekolah = features.filter(
        feature => feature.properties && feature.properties.KATEGORI === "Sekolah"
    ).length;
    const totalPariwisata = features.filter(
        feature => feature.properties && feature.properties.KATEGORI === "Pariwisata"
    ).length;

    const sumberSet = new Set();
    const tahunSet = new Set();

    features.forEach(feature => {
        const props = feature.properties || {};
        if (props.SUMBER && String(props.SUMBER).trim() !== "") {
            sumberSet.add(String(props.SUMBER).trim());
        }
        if (props.TAHUN !== null && props.TAHUN !== undefined && String(props.TAHUN).trim() !== "") {
            tahunSet.add(String(props.TAHUN).trim());
        }
    });

    document.getElementById("count-sekolah").textContent = totalSekolah;
    document.getElementById("count-pariwisata").textContent = totalPariwisata;
    document.getElementById("count-total").textContent = `${features.length} objek`;
    document.getElementById("info-sumber").textContent =
        sumberSet.size > 0 ? Array.from(sumberSet).join(", ") : "Tidak tersedia";
    document.getElementById("info-tahun").textContent =
        tahunSet.size > 0 ? Array.from(tahunSet).join(", ") : "Tidak tersedia";
}

/**
 * Memfokuskan peta ke objek yang dipilih dari hasil pencarian dan membuka popup-nya.
 */
function focusObjectOnMap(entry) {
    if (!entry || !entry.layer) {
        return;
    }

    if (!map.hasLayer(schoolTourismGroup)) {
        schoolTourismGroup.addTo(map);
    }

    const latlng = entry.layer.getLatLng();
    map.setView(latlng, 16, { animate: true });
    entry.layer.openPopup();

    if (window.innerWidth <= 768) {
        const mapEl = document.getElementById("map");
        if (mapEl) {
            mapEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    }
}

/**
 * Menampilkan daftar hasil pencarian berdasarkan nama objek di sidebar.
 */
function renderSearchResults() {
    const resultsList = document.getElementById("search-results");
    const emptyMsg = document.getElementById("search-empty");

    if (!resultsList || !emptyMsg) {
        return;
    }

    const trimmedQuery = currentSearchQuery.trim();
    resultsList.innerHTML = "";

    if (trimmedQuery === "") {
        resultsList.hidden = true;
        emptyMsg.hidden = true;
        return;
    }

    if (renderedEntries.length === 0) {
        resultsList.hidden = true;
        emptyMsg.hidden = false;
        return;
    }

    emptyMsg.hidden = true;

    renderedEntries.forEach(entry => {
        const props = entry.feature.properties || {};
        const kategori = props.KATEGORI;
        const dotClass =
            kategori === "Sekolah"
                ? "dot-sekolah"
                : kategori === "Pariwisata"
                    ? "dot-pariwisata"
                    : "";

        const li = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "search-result-btn";
        button.innerHTML = `
            <span class="filter-dot ${dotClass}" aria-hidden="true"></span>
            <span class="search-result-text">
                <span class="search-result-name">${formatValue(props.NAMA_OBJ)}</span>
                <span class="search-result-meta">${formatValue(props.SUB_KAT)} &bull; Kec. ${formatValue(props.KECAMATAN)}</span>
            </span>
        `;

        button.addEventListener("click", function () {
            focusObjectOnMap(entry);
        });

        li.appendChild(button);
        resultsList.appendChild(li);
    });

    resultsList.hidden = false;
}

/**
 * Merender marker Sekolah dan Pariwisata sesuai filter kategori dan pencarian nama objek.
 */
function renderSchoolTourismLayer(categoryFilter = currentFilter, searchQuery = currentSearchQuery) {
    if (!rawSchoolTourismData) {
        return;
    }

    currentFilter = categoryFilter;
    currentSearchQuery = searchQuery;
    const normalizedQuery = searchQuery.trim().toLowerCase();

    schoolTourismGroup.clearLayers();
    renderedEntries = [];

    let displayedCount = 0;

    const geoJsonLayer = L.geoJSON(rawSchoolTourismData, {
        filter: function (feature) {
            const props = feature.properties || {};
            const matchCategory =
                categoryFilter === "Semua" || props.KATEGORI === categoryFilter;

            if (!matchCategory) {
                return false;
            }

            if (normalizedQuery === "") {
                return true;
            }

            const namaObjek = props.NAMA_OBJ ? String(props.NAMA_OBJ).toLowerCase() : "";
            return namaObjek.includes(normalizedQuery);
        },

        pointToLayer: function (feature, latlng) {
            const category = feature.properties ? feature.properties.KATEGORI : "";

            return L.circleMarker(latlng, {
                radius: 7,
                fillColor: getMarkerColor(category),
                color: "#ffffff",
                weight: 1.5,
                opacity: 1,
                fillOpacity: 0.9
            });
        },

        onEachFeature: function (feature, layer) {
            displayedCount += 1;
            renderedEntries.push({ feature, layer });

            layer.bindPopup(createPopupContent(feature.properties), {
                maxWidth: 310
            });

            layer.on("mouseover", function () {
                this.setStyle({ radius: 9, weight: 2 });
            });

            layer.on("mouseout", function () {
                this.setStyle({ radius: 7, weight: 1.5 });
            });
        }
    });

    geoJsonLayer.addTo(schoolTourismGroup);
    renderSearchResults();

    const statusEl = document.getElementById("filter-status");
    if (statusEl) {
        const labelKategori =
            categoryFilter === "Semua" ? "semua kategori" : `kategori ${categoryFilter}`;
        const labelSearch =
            normalizedQuery !== "" ? `, pencarian "${searchQuery.trim()}"` : "";
        statusEl.textContent = `Menampilkan ${displayedCount} objek (${labelKategori}${labelSearch})`;
    }
}

/**
 * Membuat legenda peta menggunakan Leaflet Control.
 */
function addLegendControl() {
    const legend = L.control({ position: "bottomleft" });

    legend.onAdd = function () {
        const div = L.DomUtil.create("div", "map-legend");
        div.innerHTML = `
            <h3>Legenda</h3>
            <div class="legend-item">
                <span class="legend-marker legend-marker-sekolah" aria-hidden="true"></span>
                <span>Sekolah</span>
            </div>
            <div class="legend-item">
                <span class="legend-marker legend-marker-pariwisata" aria-hidden="true"></span>
                <span>Pariwisata</span>
            </div>
            <div class="legend-item">
                <span class="legend-line legend-line-kabupaten" aria-hidden="true"></span>
                <span>Batas Kabupaten/Kota</span>
            </div>
            <div class="legend-item">
                <span class="legend-line legend-line-kecamatan" aria-hidden="true"></span>
                <span>Batas Kecamatan</span>
            </div>
        `;
        return div;
    };

    legend.addTo(map);
}

/**
 * Memuat layer batas administrasi (kabupaten/kota atau kecamatan).
 */
function loadBoundaryLayer(url, targetGroup, styleOptions, typeLabel) {
    fetch(url)
        .then(response => {
            if (!response.ok) {
                throw new Error(`Gagal memuat ${typeLabel}`);
            }
            return response.json();
        })
        .then(data => {
            L.geoJSON(data, {
                pane: "batasPane",
                style: styleOptions,
                onEachFeature: function (feature, layer) {
                    const p = feature.properties || {};
                    const namaWilayah = formatValue(p.NAMOBJ);
                    const kabupaten = formatValue(p.WADMKK || p.NAMOBJ);
                    const provinsi = formatValue(p.WADMPR);

                    layer.bindPopup(`
                        <div class="popup-content">
                            <div class="popup-header">
                                <span class="popup-badge badge-default">${escapeHtml(typeLabel)}</span>
                                <h3 class="popup-title">${namaWilayah}</h3>
                            </div>
                            <table class="popup-table">
                                <tr>
                                    <th>Kabupaten/Kota</th>
                                    <td>${kabupaten}</td>
                                </tr>
                                <tr>
                                    <th>Provinsi</th>
                                    <td>${provinsi}</td>
                                </tr>
                            </table>
                        </div>
                    `);
                }
            }).addTo(targetGroup);
        })
        .catch(error => {
            console.error(error);
        });
}

/**
 * Mengatur interaksi tombol filter kategori.
 */
function initCategoryFilter() {
    const filterButtons = document.querySelectorAll(".filter-btn");

    filterButtons.forEach(button => {
        button.addEventListener("click", function () {
            const selectedCategory = this.getAttribute("data-category");

            filterButtons.forEach(btn => {
                btn.classList.remove("active");
                btn.setAttribute("aria-pressed", "false");
            });

            this.classList.add("active");
            this.setAttribute("aria-pressed", "true");

            // Pastikan layer titik aktif di peta saat pengguna mengganti filter
            if (!map.hasLayer(schoolTourismGroup)) {
                schoolTourismGroup.addTo(map);
            }

            renderSchoolTourismLayer(selectedCategory, currentSearchQuery);
        });
    });
}

/**
 * Mengatur fitur pencarian berdasarkan nama objek (atribut NAMA_OBJ).
 */
function initObjectSearch() {
    const searchInput = document.getElementById("search-input");
    const clearButton = document.getElementById("search-clear");

    if (!searchInput || !clearButton) {
        return;
    }

    searchInput.addEventListener("input", function () {
        const query = this.value;
        clearButton.hidden = query.trim() === "";

        if (!map.hasLayer(schoolTourismGroup)) {
            schoolTourismGroup.addTo(map);
        }

        renderSchoolTourismLayer(currentFilter, query);
    });

    searchInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && renderedEntries.length > 0) {
            event.preventDefault();
            focusObjectOnMap(renderedEntries[0]);
        }
    });

    clearButton.addEventListener("click", function () {
        searchInput.value = "";
        clearButton.hidden = true;
        renderSchoolTourismLayer(currentFilter, "");
        searchInput.focus();
    });
}

// Menambahkan legenda serta menyiapkan filter kategori dan pencarian objek
addLegendControl();
initCategoryFilter();
initObjectSearch();

// Menyesuaikan ulang ukuran peta saat layar berubah orientasi/ukuran (desktop <-> mobile)
window.addEventListener("resize", function () {
    map.invalidateSize();
});

// Memuat batas administrasi kabupaten/kota dan kecamatan
loadBoundaryLayer(
    "data/batas_kabupaten.geojson",
    batasKabupatenGroup,
    {
        color: COLORS.kabupaten,
        weight: 2.2,
        opacity: 0.85,
        fillColor: "#94a3b8",
        fillOpacity: 0.05
    },
    "Batas Kabupaten/Kota"
);

loadBoundaryLayer(
    "data/batas_kecamatan.geojson",
    batasKecamatanGroup,
    {
        color: COLORS.kecamatan,
        weight: 1.5,
        dashArray: "6 4",
        opacity: 0.8,
        fillColor: "#14b8a6",
        fillOpacity: 0.04
    },
    "Batas Kecamatan"
);

// Memuat dataset utama GeoJSON sekolah dan pariwisata
fetch("data/sekolah_pariwisata.geojson")
    .then(response => {
        if (!response.ok) {
            throw new Error("Gagal memuat file GeoJSON sekolah dan pariwisata.");
        }
        return response.json();
    })
    .then(data => {
        rawSchoolTourismData = data;
        updateAdditionalInfo(data);
        renderSchoolTourismLayer(currentFilter);

        const bounds = schoolTourismGroup.getBounds();
        if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [30, 30] });
        }
    })
    .catch(error => {
        console.error(error);
        const statusEl = document.getElementById("filter-status");
        if (statusEl) {
            statusEl.textContent = "Gagal memuat data GeoJSON.";
        }
        showMapError(
            "Data GeoJSON gagal dimuat. Pastikan aplikasi dijalankan melalui server lokal (seperti Live Server)."
        );
    });
