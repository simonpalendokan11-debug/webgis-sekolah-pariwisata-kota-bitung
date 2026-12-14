/**
 * Modul Peta Utama (Leaflet, 5 Basemap, Layer Control, Legenda Collapsible,
 * Popup & Panel Detail Objek, Marker Clustering, dan Peta Tematik Choropleth).
 */

import {
    MAP_CENTER,
    MAP_ZOOM,
    COLORS,
    THEMATIC_CONFIG,
    SUBCATEGORY_STYLES,
    SUBCATEGORY_ORDER,
    state,
    getSubCategoryStyle,
    escapeHtml,
    formatValue,
    formatDistance,
    buildGoogleMapsRouteUrl
} from "./config.js";
import { validateBoundaryGeoJSON } from "./validator.js";

// Inisialisasi peta Leaflet (zoom & kontrol di sisi kanan atas ala portal WebGIS)
export const map = L.map("map", {
    preferCanvas: true,
    zoomControl: false
}).setView(MAP_CENTER, MAP_ZOOM);

L.control.zoom({ position: "topright" }).addTo(map);

// 5 Pilihan Basemap (OpenStreetMap Street aktif secara default)
export const osmLayer = L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        maxZoom: 19,
        crossOrigin: "anonymous",
        attribution: "&copy; OpenStreetMap contributors"
    }
).addTo(map);

export const cartoLightLayer = L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    {
        maxZoom: 19,
        crossOrigin: "anonymous",
        attribution: "&copy; OpenStreetMap contributors &copy; CARTO"
    }
);

export const esriSatelliteLayer = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    {
        maxZoom: 19,
        crossOrigin: "anonymous",
        attribution: "Tiles &copy; Esri"
    }
);

export const terrainLayer = L.tileLayer(
    "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    {
        maxZoom: 17,
        crossOrigin: "anonymous",
        attribution: "Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap"
    }
);

export const cartoDarkLayer = L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    {
        maxZoom: 19,
        crossOrigin: "anonymous",
        attribution: "&copy; OpenStreetMap contributors &copy; CARTO"
    }
);

// Pane khusus batas administrasi agar selalu berada di bawah marker titik
map.createPane("batasPane");
map.getPane("batasPane").style.zIndex = 350;

// Renderer Canvas khusus batas administrasi agar poligon detail tetap ringan
export const batasCanvasRenderer = L.canvas({ pane: "batasPane", padding: 0.5 });

// Grup layer utama
export const batasKabupatenGroup = L.layerGroup().addTo(map);
export const batasKecamatanGroup = L.layerGroup().addTo(map);
export const schoolTourismGroup = L.featureGroup().addTo(map);
export const bufferLayerGroup = L.featureGroup();
export const distanceLayerGroup = L.featureGroup();
export const nearestLayerGroup = L.featureGroup();
export const userLocationGroup = L.layerGroup().addTo(map);
export const analysisLayerGroup = L.layerGroup([
    bufferLayerGroup,
    distanceLayerGroup,
    nearestLayerGroup
]).addTo(map);

export const baseMaps = {
    "OpenStreetMap (Street)": osmLayer,
    "Citra Satelit (Satellite)": esriSatelliteLayer,
    "Topografi (Terrain)": terrainLayer,
    "Peta Terang (Carto Light)": cartoLightLayer,
    "Peta Gelap (Carto Dark)": cartoDarkLayer
};

export const overlayMaps = {
    "Sekolah & Pariwisata": schoolTourismGroup,
    "Batas Kabupaten/Kota": batasKabupatenGroup,
    "Batas Kecamatan": batasKecamatanGroup,
    "Hasil Analisis (Buffer/Jarak)": analysisLayerGroup
};

// Pasang tombol alat cepat peta (#map-floating-tools) di bawah Zoom kanan atas
const mapToolsEl = document.getElementById("map-floating-tools");
if (mapToolsEl) {
    const FloatingToolsControl = L.Control.extend({
        options: { position: "topright" },
        onAdd: function () {
            L.DomEvent.disableClickPropagation(mapToolsEl);
            L.DomEvent.disableScrollPropagation(mapToolsEl);
            return mapToolsEl;
        }
    });
    new FloatingToolsControl().addTo(map);
}

export const layersControl = L.control
    .layers(baseMaps, overlayMaps, {
        position: "topright",
        collapsed: true
    })
    .addTo(map);

/**
 * Menampilkan atau menyembunyikan indikator loading pada peta.
 */
export function setLoadingState(isLoading) {
    const loadingEl = document.getElementById("map-loading");
    if (loadingEl) {
        loadingEl.hidden = !isLoading;
    }
}

/**
 * Menampilkan pesan error pada area peta jika gagal memuat data.
 */
export function showMapError(message) {
    const errorEl = document.getElementById("map-error");
    if (errorEl) {
        errorEl.textContent = message;
        errorEl.hidden = false;
    }
}

/**
 * Membangun teks catatan zona perbatasan SIG jika koordinat objek berada
 * di luar batas poligon RBI kecamatannya (selisih generalisasi batas).
 */
function buildSpatialBorderNoteText(spatialMeta) {
    if (!spatialMeta || spatialMeta.status !== "border_offset") {
        return "";
    }
    const attrKec = spatialMeta.attrKecamatan || "wilayah tercatat";
    const spatialKec = spatialMeta.spatialKecamatan || "kecamatan berbatasan";
    const distPart =
        typeof spatialMeta.distanceToAttrMeters === "number" &&
        Number.isFinite(spatialMeta.distanceToAttrMeters)
            ? ` (~${spatialMeta.distanceToAttrMeters} m dari batas poligon RBI)`
            : "";
    return `Info Batas SIG: Tercatat di Kec. ${attrKec}; koordinat berada di zona perbatasan poligon ${spatialKec}${distPart}.`;
}

/**
 * Membuat konten HTML popup informasi objek berdasarkan atribut GeoJSON (aman dari XSS).
 */
export function createPopupContent(properties, latlng, spatialMeta = null) {
    const p = properties || {};
    const kategori = p.KATEGORI;
    const kabupaten = p.KABUPATEN_ || p.KABUPATEN;

    let badgeClass = "badge-default";
    if (kategori === "Sekolah") {
        badgeClass = "badge-sekolah";
    } else if (kategori === "Pariwisata") {
        badgeClass = "badge-pariwisata";
    }

    const destLat = latlng ? latlng.lat : p.LATITUDE;
    const destLng = latlng ? latlng.lng : p.LONGITUDE;
    const hasCoords =
        destLat !== undefined &&
        destLat !== null &&
        destLng !== undefined &&
        destLng !== null &&
        !Number.isNaN(Number(destLat)) &&
        !Number.isNaN(Number(destLng));

    let routeSectionHtml = "";
    if (hasCoords) {
        const routeUrl = buildGoogleMapsRouteUrl(destLat, destLng);
        let gpsDistanceNote = "";
        if (state.lastUserLocation) {
            const dMeters = map.distance(
                state.lastUserLocation,
                L.latLng(Number(destLat), Number(destLng))
            );
            const driveMin = Math.max(1, Math.round((dMeters / 1000 / 30) * 60));
            gpsDistanceNote = `<div class="popup-gps-distance">~${formatDistance(dMeters)} dari lokasi Anda (&plusmn;${driveMin} mnt)</div>`;
        }
        routeSectionHtml = `
            <div class="popup-actions">
                ${gpsDistanceNote}
                <a href="${routeUrl}" target="_blank" rel="noopener noreferrer" class="popup-route-btn">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polygon points="3 11 22 2 13 21 11 13 3 11"></polygon>
                    </svg>
                    Rute ke Lokasi (Google Maps)
                </a>
                <button type="button" class="popup-detail-btn" data-open-detail-btn="true">
                    Lihat Detail Lengkap &amp; Analisis
                </button>
            </div>
        `;
    }

    const borderNoteText = buildSpatialBorderNoteText(spatialMeta);
    const borderNoteHtml = borderNoteText
        ? `<div class="popup-border-note" role="note">${escapeHtml(borderNoteText)}</div>`
        : "";

    return `
        <div class="popup-content">
            <div class="popup-header">
                <span class="popup-badge ${badgeClass}">${formatValue(kategori)}</span>
                <h3 class="popup-title">${formatValue(p.NAMA_OBJ)}</h3>
            </div>
            <div class="popup-body">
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
                ${borderNoteHtml}
                ${routeSectionHtml}
            </div>
        </div>
    `;
}

/**
 * Membuka Panel Informasi Detail Objek lengkap dengan dukungan foto (FOTO_URL)
 * atau ilustrasi kategori, metadata, serta tombol aksi cepat.
 */
export function openObjectDetailPanel(feature, latlng) {
    const panel = document.getElementById("object-detail-panel");
    if (!panel || !feature) return;

    const p = feature.properties || {};
    const coords = (feature.geometry && feature.geometry.coordinates) || [];
    const objLatLng = latlng
        ? L.latLng(latlng)
        : coords.length >= 2
            ? L.latLng(coords[1], coords[0])
            : null;

    state.selectedDetailObject = { feature, latlng: objLatLng };

    const kategori = p.KATEGORI || "Lainnya";
    const isPariwisata = kategori === "Pariwisata";
    const mediaBox = document.getElementById("detail-media");
    const photoUrl = p.FOTO_URL ? String(p.FOTO_URL).trim() : "";

    function renderFallbackMedia() {
        const iconSvg = isPariwisata
            ? `<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-8 4 5 3-4 5 7H3z"></path><circle cx="17.5" cy="7.5" r="2"></circle></svg>`
            : `<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"></path><path d="M6 12v5c3 3 9 3 12 0v-5"></path></svg>`;
        mediaBox.innerHTML = `
            <div class="detail-photo-fallback">
                ${iconSvg}
                <span>${escapeHtml(p.SUB_KAT || kategori)}</span>
            </div>
        `;
    }

    if (mediaBox) {
        mediaBox.classList.toggle("media-pariwisata", isPariwisata);
        if (photoUrl !== "" && /^https?:\/\//i.test(photoUrl)) {
            mediaBox.innerHTML = "";
            const img = document.createElement("img");
            img.src = photoUrl;
            img.alt = `Foto ${p.NAMA_OBJ || "objek"}`;
            img.addEventListener("error", renderFallbackMedia);
            mediaBox.appendChild(img);
        } else {
            renderFallbackMedia();
        }
    }

    const badgeCat = document.getElementById("detail-badge-cat");
    if (badgeCat) {
        badgeCat.textContent = p.KATEGORI || "Lainnya";
        badgeCat.className = `popup-badge ${
            kategori === "Sekolah"
                ? "badge-sekolah"
                : kategori === "Pariwisata"
                    ? "badge-pariwisata"
                    : "badge-default"
        }`;
    }

    const badgeSub = document.getElementById("detail-badge-sub");
    if (badgeSub) badgeSub.textContent = p.SUB_KAT || "Umum";

    const setDetailText = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val && String(val).trim() !== "" ? String(val).trim() : "Tidak tersedia";
    };

    setDetailText("detail-title", p.NAMA_OBJ);
    setDetailText("detail-alamat", p.ALAMAT);
    setDetailText("detail-desa", p.DESA_KEL);
    setDetailText("detail-kecamatan", p.KECAMATAN);
    setDetailText("detail-kabupaten", p.KABUPATEN_ || p.KABUPATEN);
    setDetailText(
        "detail-coords",
        objLatLng ? `${objLatLng.lat.toFixed(6)}, ${objLatLng.lng.toFixed(6)}` : "Tidak tersedia"
    );
    setDetailText("detail-source", `${p.SUMBER || "Tidak tersedia"} (${p.TAHUN || "-"})`);

    const webRow = document.getElementById("detail-website-row");
    const webLink = document.getElementById("detail-website-link");
    const rawWebsite = p.WEBSITE ? String(p.WEBSITE).trim() : "";
    if (webRow && webLink) {
        if (rawWebsite !== "" && /^https?:\/\//i.test(rawWebsite)) {
            webLink.href = rawWebsite;
            webLink.textContent = rawWebsite;
            webRow.hidden = false;
        } else {
            webRow.hidden = true;
        }
    }

    const borderNoteEl = document.getElementById("detail-border-note");
    if (borderNoteEl) {
        const borderNoteText = buildSpatialBorderNoteText(feature._spatialMeta);
        if (borderNoteText) {
            borderNoteEl.textContent = borderNoteText;
            borderNoteEl.hidden = false;
        } else {
            borderNoteEl.textContent = "";
            borderNoteEl.hidden = true;
        }
    }

    const routeBtn = document.getElementById("detail-route-btn");
    if (routeBtn && objLatLng) {
        routeBtn.href = buildGoogleMapsRouteUrl(objLatLng.lat, objLatLng.lng);
    }

    panel.hidden = false;
}

/**
 * Menutup Panel Informasi Detail Objek.
 */
export function closeObjectDetailPanel() {
    const panel = document.getElementById("object-detail-panel");
    if (panel) panel.hidden = true;
    state.selectedDetailObject = null;
}

let activeFocusToken = 0;
let activeMoveEndHandler = null;

/**
 * Menggerakkan kamera peta secara mulus (flyTo adaptif) ke koordinat tujuan,
 * lalu menjalankan callback tepat setelah animasi selesai tanpa double jump.
 */
function smoothFlyToTarget(latlng, onArrive) {
    const token = ++activeFocusToken;
    if (activeMoveEndHandler) {
        map.off("moveend", activeMoveEndHandler);
        activeMoveEndHandler = null;
    }

    map.closePopup();
    map.stop();

    const targetLatLng = L.latLng(latlng);
    const currentCenter = map.getCenter();
    const distMeters = map.distance(currentCenter, targetLatLng);
    const targetZoom = distMeters < 250 ? Math.max(map.getZoom(), 16) : 16;

    const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Jika kamera sudah tepat di titik tujuan, langsung jalankan callback
    if (distMeters < 15 && map.getZoom() >= targetZoom) {
        if (typeof onArrive === "function") {
            onArrive(token);
        }
        return;
    }

    if (prefersReducedMotion) {
        map.setView(targetLatLng, targetZoom, { animate: false });
        if (typeof onArrive === "function") {
            onArrive(token);
        }
        return;
    }

    let duration = 0.55;
    if (distMeters >= 6000) {
        duration = 1.35;
    } else if (distMeters >= 2000) {
        duration = 1.1;
    } else if (distMeters >= 400) {
        duration = 0.85;
    }

    activeMoveEndHandler = function () {
        activeMoveEndHandler = null;
        if (token !== activeFocusToken) {
            return;
        }
        if (typeof onArrive === "function") {
            onArrive(token);
        }
    };

    map.once("moveend", activeMoveEndHandler);
    map.flyTo(targetLatLng, targetZoom, {
        animate: true,
        duration,
        easeLinearity: 0.25
    });
}

/**
 * Membuka popup mandiri untuk fitur yang sedang di luar filter aktif
 * sekaligus mengikat tombol "Lihat Detail Lengkap & Analisis".
 */
export function openStandaloneFeaturePopup(feature, latlng) {
    if (!feature || !latlng) return;
    closeObjectDetailPanel();

    smoothFlyToTarget(latlng, function (token) {
        if (token !== activeFocusToken) return;

        const popup = L.popup({ maxWidth: 315 })
            .setLatLng(latlng)
            .setContent(createPopupContent(feature.properties || {}, latlng, feature._spatialMeta))
            .openOn(map);

        state.activePopupObject = { feature, latlng: L.latLng(latlng) };
        popup.on("remove", function () {
            if (state.activePopupObject && state.activePopupObject.feature === feature) {
                state.activePopupObject = null;
            }
        });

        const popupEl = popup.getElement();
        if (popupEl) {
            const detailBtn = popupEl.querySelector("[data-open-detail-btn]");
            if (detailBtn) {
                detailBtn.addEventListener("click", function () {
                    map.closePopup();
                    openObjectDetailPanel(feature, latlng);
                });
            }
        }
    });
}

/**
 * Mengembalikan fragmen SVG ikon tengah (warna gelap) untuk pin marker & legenda.
 */
function getPinGlyphSvg(iconType) {
    switch (iconType) {
        case "school":
            // Siluet gedung sekolah berbendera, jam bundar, jendela simetris, & pintu utama
            return `
                <path d="M20 9.4 V13.1" stroke="#111827" stroke-width="1.05" stroke-linecap="round"/>
                <path d="M20 9.5 L23.5 10.9 L20 12.1 Z" fill="#111827"/>
                <path d="M16.1 15.6 L20 12.6 L23.9 15.6 V23.6 H16.1 Z" fill="#111827"/>
                <rect x="12.1" y="17.2" width="4.2" height="6.4" fill="#111827"/>
                <rect x="23.7" y="17.2" width="4.2" height="6.4" fill="#111827"/>
                <circle cx="20" cy="15.9" r="1.3" fill="#ffffff"/>
                <rect x="18.8" y="20.6" width="2.4" height="3.1" fill="#ffffff"/>
                <rect x="13.0" y="18.2" width="1.1" height="1.2" fill="#ffffff"/>
                <rect x="14.6" y="18.2" width="1.1" height="1.2" fill="#ffffff"/>
                <rect x="13.0" y="20.1" width="1.1" height="1.2" fill="#ffffff"/>
                <rect x="14.6" y="20.1" width="1.1" height="1.2" fill="#ffffff"/>
                <rect x="16.9" y="18.3" width="1.1" height="1.2" fill="#ffffff"/>
                <rect x="22.0" y="18.3" width="1.1" height="1.2" fill="#ffffff"/>
                <rect x="24.3" y="18.2" width="1.1" height="1.2" fill="#ffffff"/>
                <rect x="25.9" y="18.2" width="1.1" height="1.2" fill="#ffffff"/>
                <rect x="24.3" y="20.1" width="1.1" height="1.2" fill="#ffffff"/>
                <rect x="25.9" y="20.1" width="1.1" height="1.2" fill="#ffffff"/>
            `;
        case "alam":
            // Gunung kembar + matahari (Wisata Alam)
            return `
                <circle cx="24.5" cy="12.4" r="1.5" fill="#111827"/>
                <path d="M11.8 22.8 L16.9 14.2 L20.5 20.1 L23.1 16.3 L28.2 22.8 Z" fill="#111827"/>
                <path d="M16.9 14.2 L15.3 17.0 L16.9 16.3 L18.3 17.1 Z" fill="#ffffff"/>
            `;
        case "buatan":
            // Bintang rekreasi / landmark (Wisata Buatan)
            return `
                <path d="M20 10.6 L22.1 15.0 L27.0 15.6 L23.4 18.9 L24.3 23.7 L20 21.3 L15.7 23.7 L16.6 18.9 L13.0 15.6 L17.9 15.0 Z" fill="#111827"/>
            `;
        case "edukasi":
            // Kompas eksplorasi (Wisata Edukasi)
            return `
                <circle cx="20" cy="17.8" r="6.3" fill="none" stroke="#111827" stroke-width="1.65"/>
                <path d="M23.5 14.3 L21.0 18.8 L16.5 21.3 L19.0 16.8 Z" fill="#111827"/>
                <circle cx="20" cy="17.8" r="1.0" fill="#ffffff"/>
            `;
        case "religi":
            // Monumen simbol religi pada alas (Wisata Religi)
            return `
                <path d="M18.7 10.9 H21.3 V14.5 H24.7 V17.0 H21.3 V22.1 H18.7 V17.0 H15.3 V14.5 H18.7 Z" fill="#111827"/>
                <rect x="14.5" y="22.1" width="11.0" height="1.9" rx="0.6" fill="#111827"/>
            `;
        case "sejarah":
            // Fasad pilar tugu/museum klasik (Wisata Sejarah)
            return `
                <path d="M12.3 15.3 L20 11.0 L27.7 15.3 Z" fill="#111827"/>
                <rect x="13.4" y="16.0" width="13.2" height="1.2" fill="#111827"/>
                <rect x="14.4" y="17.5" width="1.9" height="4.4" fill="#111827"/>
                <rect x="19.05" y="17.5" width="1.9" height="4.4" fill="#111827"/>
                <rect x="23.7" y="17.5" width="1.9" height="4.4" fill="#111827"/>
                <rect x="12.5" y="22.1" width="15.0" height="1.7" rx="0.4" fill="#111827"/>
            `;
        default:
            return `<circle cx="20" cy="17.8" r="4.2" fill="#111827"/>`;
    }
}

/**
 * Membangun SVG pin tetes air parametrik (lingkaran putih + ikon tematik + bayangan lengkung).
 */
export function createPinSvg(style, width = 30, height = 38) {
    const pinColor = (style && style.color) || COLORS.default;
    const shadowColor = (style && style.shadow) || "#374151";
    const glyphSvg = getPinGlyphSvg(style && style.icon);

    return `
        <svg viewBox="0 0 40 50" width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M13.2 44.6 Q20 48.3 26.8 44.6" fill="none" stroke="${shadowColor}" stroke-width="3.2" stroke-linecap="round"/>
            <path d="M20 2.4 C11.38 2.4 4.4 9.38 4.4 18 C4.4 28.65 18.18 40.45 19.35 41.5 C19.72 41.83 20.28 41.83 20.65 41.5 C21.82 40.45 35.6 28.65 35.6 18 C35.6 9.38 28.62 2.4 20 2.4 Z" fill="${pinColor}" stroke="#ffffff" stroke-width="1.4" stroke-linejoin="round"/>
            <circle cx="20" cy="17.8" r="10.4" fill="#ffffff"/>
            ${glyphSvg}
        </svg>
    `;
}

/**
 * Membuat ikon marker pin SVG kustom berdasarkan kategori & subkategori
 * (mendukung MarkerCluster, spiderfy, dan Export PDF).
 */
export function createPointMarkerIcon(category, subCategory = "") {
    const style = getSubCategoryStyle(subCategory, category);
    return L.divIcon({
        className: "custom-point-marker",
        html: `<div class="point-pin-wrap">${createPinSvg(style, 30, 38)}</div>`,
        iconSize: [30, 38],
        iconAnchor: [15, 32],
        popupAnchor: [0, -31]
    });
}

/**
 * Membuat MarkerClusterGroup dengan gaya gelembung gelap kontras tinggi.
 */
export function createClusterGroup() {
    return L.markerClusterGroup({
        maxClusterRadius: 48,
        spiderfyOnMaxZoom: true,
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        iconCreateFunction: function (cluster) {
            const children = cluster.getAllChildMarkers();
            const count = children.length;

            let hasSekolah = false;
            let hasPariwisata = false;

            children.forEach(marker => {
                const cat =
                    marker.options.category ||
                    (marker.feature && marker.feature.properties && marker.feature.properties.KATEGORI);
                if (cat === "Sekolah") hasSekolah = true;
                if (cat === "Pariwisata") hasPariwisata = true;
            });

            let themeClass = "cluster-mixed";
            if (hasSekolah && !hasPariwisata) {
                themeClass = "cluster-sekolah";
            } else if (hasPariwisata && !hasSekolah) {
                themeClass = "cluster-pariwisata";
            }

            let size = 34;
            if (count >= 30) {
                size = 44;
            } else if (count >= 10) {
                size = 38;
            }

            return L.divIcon({
                html: `<div class="cluster-bubble ${themeClass}">${count}</div>`,
                className: "custom-cluster-icon",
                iconSize: L.point(size, size)
            });
        }
    });
}

/**
 * Memfokuskan peta secara mulus (flyTo) ke objek terpilih dan membuka popup tunggalnya.
 */
export function focusObjectOnMap(entry) {
    if (!entry || !entry.layer) {
        return;
    }

    if (!map.hasLayer(schoolTourismGroup)) {
        schoolTourismGroup.addTo(map);
    }

    const latlng = entry.layer.getLatLng();
    closeObjectDetailPanel();

    smoothFlyToTarget(latlng, function (token) {
        if (token !== activeFocusToken) return;

        // Jika marker sudah terlihat di peta, langsung buka popup tanpa gerakan tambahan
        if (map.hasLayer(entry.layer)) {
            entry.layer.openPopup();
            return;
        }

        // Hanya panggil zoomToShowLayer jika marker masih tergabung dalam cluster/spiderfy
        if (
            state.isClusteringEnabled &&
            state.activeClusterGroup &&
            typeof state.activeClusterGroup.zoomToShowLayer === "function" &&
            schoolTourismGroup.hasLayer(state.activeClusterGroup)
        ) {
            state.activeClusterGroup.zoomToShowLayer(entry.layer, function () {
                if (token !== activeFocusToken) return;
                entry.layer.openPopup();
            });
        } else {
            entry.layer.openPopup();
        }
    });

    if (window.innerWidth <= 768) {
        const mapEl = document.getElementById("map");
        if (mapEl) {
            mapEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    }
}

/**
 * Menghitung ringkasan jumlah objek per kecamatan untuk Peta Tematik (Choropleth).
 */
export function buildKecamatanStats(data) {
    state.kecamatanStatsMap = new Map();
    const features = Array.isArray(data && data.features) ? data.features : [];

    features.forEach(feature => {
        const p = feature.properties || {};
        const kecName = p.KECAMATAN ? String(p.KECAMATAN).trim() : "";
        if (!kecName) return;

        const key = kecName.toLowerCase();
        if (!state.kecamatanStatsMap.has(key)) {
            state.kecamatanStatsMap.set(key, { name: kecName, total: 0, sekolah: 0, pariwisata: 0 });
        }
        const stat = state.kecamatanStatsMap.get(key);
        stat.total += 1;
        if (p.KATEGORI === "Sekolah") {
            stat.sekolah += 1;
        } else if (p.KATEGORI === "Pariwisata") {
            stat.pariwisata += 1;
        }
    });
}

/**
 * Mengembalikan warna gradasi choropleth berdasarkan nilai dan mode tematik aktif.
 */
function getThematicColor(value, mode) {
    const config = THEMATIC_CONFIG[mode];
    if (!config || value <= 0) {
        return "#e2e8f0";
    }
    const matched = config.grades.find(g => value >= g.min && value <= g.max);
    return matched ? matched.color : config.grades[config.grades.length - 1].color;
}

/**
 * Memperbarui isi legenda peta secara dinamis (collapsible + skala tematik).
 */
export function updateLegendContent() {
    if (!state.legendContainer) {
        return;
    }

    let thematicHtml = "";
    const config = THEMATIC_CONFIG[state.currentThematicMode];
    if (config) {
        const itemsHtml = config.grades
            .map(
                grade => `
                <div class="legend-item">
                    <span class="legend-swatch" style="background-color:${grade.color};" aria-hidden="true"></span>
                    <span>${grade.label}</span>
                </div>
            `
            )
            .join("");

        thematicHtml = `
            <div class="legend-divider"></div>
            <div class="legend-subtitle">${config.title}</div>
            ${itemsHtml}
        `;
    }

    const renderLegendPinItems = keys =>
        keys
            .map(key => {
                const st = SUBCATEGORY_STYLES[key];
                if (!st) return "";
                return `
                    <div class="legend-item legend-pin-item">
                        <span class="legend-pin-icon" aria-hidden="true">${createPinSvg(st, 17, 21)}</span>
                        <span>${escapeHtml(st.label)}</span>
                    </div>
                `;
            })
            .join("");

    const schoolLegendHtml = renderLegendPinItems(SUBCATEGORY_ORDER.Sekolah);
    const tourismLegendHtml = renderLegendPinItems(SUBCATEGORY_ORDER.Pariwisata);

    state.legendContainer.classList.toggle("is-collapsed", state.isLegendCollapsed);
    state.legendContainer.innerHTML = `
        <div class="legend-header-row">
            <h3>Legenda Peta</h3>
            <button type="button" id="legend-toggle-btn" class="legend-toggle-btn" aria-expanded="${String(!state.isLegendCollapsed)}" title="${state.isLegendCollapsed ? "Perluas Legenda" : "Perkecil Legenda"}">${state.isLegendCollapsed ? "+" : "&minus;"}</button>
        </div>
        <div class="legend-body">
            <div class="legend-subtitle">Fasilitas Sekolah</div>
            <div class="legend-subgrid">
                ${schoolLegendHtml}
            </div>
            <div class="legend-divider"></div>
            <div class="legend-subtitle">Objek Pariwisata</div>
            <div class="legend-subgrid">
                ${tourismLegendHtml}
            </div>
            <div class="legend-divider"></div>
            <div class="legend-item">
                <span class="legend-line legend-line-kecamatan" aria-hidden="true"></span>
                <span>Batas Kecamatan</span>
            </div>
            <div class="legend-item">
                <span class="legend-line legend-line-kabupaten" aria-hidden="true"></span>
                <span>Batas Kabupaten</span>
            </div>
            ${thematicHtml}
        </div>
    `;

    const toggleBtn = state.legendContainer.querySelector("#legend-toggle-btn");
    if (toggleBtn) {
        toggleBtn.addEventListener("click", function (ev) {
            ev.stopPropagation();
            state.isLegendCollapsed = !state.isLegendCollapsed;
            updateLegendContent();
        });
    }
}

/**
 * Menambahkan kontrol legenda peta pada pojok kanan bawah.
 */
export function addLegendControl() {
    const legend = L.control({ position: "bottomright" });

    legend.onAdd = function () {
        state.legendContainer = L.DomUtil.create("div", "map-legend");
        L.DomEvent.disableClickPropagation(state.legendContainer);
        L.DomEvent.disableScrollPropagation(state.legendContainer);
        updateLegendContent();
        return state.legendContainer;
    };

    legend.addTo(map);
}

/**
 * Merender layer Batas Kecamatan sekaligus Peta Tematik Kecamatan (Choropleth).
 */
export function renderKecamatanThematicLayer() {
    if (!state.rawKecamatanData) {
        return;
    }

    batasKecamatanGroup.clearLayers();
    const isThematicActive = state.currentThematicMode !== "none";
    const selectedKecKey =
        state.currentKecamatan && state.currentKecamatan !== "Semua"
            ? String(state.currentKecamatan).trim().toLowerCase()
            : "";

    const getFeatureBaseStyle = feature => {
        const p = feature.properties || {};
        const namaKec = String(p.NAMOBJ || "").trim();
        const kabName = String(p.WADMKK || "").trim().toLowerCase();
        const stat = state.kecamatanStatsMap.get(namaKec.toLowerCase()) || {
            total: 0,
            sekolah: 0,
            pariwisata: 0
        };
        const isBitung = kabName === "kota bitung" || stat.total > 0;
        const isSelected = selectedKecKey !== "" && namaKec.toLowerCase() === selectedKecKey;

        if (!isThematicActive) {
            if (isSelected) {
                return {
                    color: "#1d4ed8",
                    weight: 2.8,
                    dashArray: null,
                    opacity: 0.95,
                    fillColor: "#2563eb",
                    fillOpacity: 0.12
                };
            }
            return {
                color: COLORS.kecamatan,
                weight: 1.5,
                dashArray: "6 4",
                opacity: selectedKecKey ? 0.52 : 0.8,
                fillColor: "#14b8a6",
                fillOpacity: selectedKecKey ? 0.02 : 0.04
            };
        }

        if (!isBitung) {
            return {
                color: "#94a3b8",
                weight: 1,
                dashArray: "4 4",
                opacity: 0.45,
                fillColor: "#cbd5e1",
                fillOpacity: 0.03
            };
        }

        const metricValue = stat[state.currentThematicMode] || 0;
        if (isSelected) {
            return {
                color: "#1d4ed8",
                weight: 3,
                opacity: 0.96,
                fillColor: getThematicColor(metricValue, state.currentThematicMode),
                fillOpacity: 0.68
            };
        }
        return {
            color: "#0f172a",
            weight: 1.4,
            opacity: selectedKecKey ? 0.55 : 0.78,
            fillColor: getThematicColor(metricValue, state.currentThematicMode),
            fillOpacity: selectedKecKey ? 0.3 : 0.52
        };
    };

    L.geoJSON(state.rawKecamatanData, {
        pane: "batasPane",
        renderer: batasCanvasRenderer,
        style: getFeatureBaseStyle,
        onEachFeature: function (feature, layer) {
            const p = feature.properties || {};
            const namaKec = String(p.NAMOBJ || "").trim();
            const kabupaten = formatValue(p.WADMKK || p.NAMOBJ);
            const provinsi = formatValue(p.WADMPR);
            const stat = state.kecamatanStatsMap.get(namaKec.toLowerCase()) || {
                total: 0,
                sekolah: 0,
                pariwisata: 0
            };
            const isBitung =
                String(p.WADMKK || "").trim().toLowerCase() === "kota bitung" ||
                stat.total > 0;

            const tooltipHtml = isBitung
                ? `<strong>Kec. ${escapeHtml(namaKec)}</strong><br>Total: ${stat.total} objek (${stat.sekolah} Sekolah, ${stat.pariwisata} Wisata)`
                : `<strong>Kec. ${escapeHtml(namaKec)}</strong><br>${kabupaten} (Luar area dataset)`;

            layer.bindTooltip(tooltipHtml, {
                sticky: true,
                direction: "top",
                className: "thematic-tooltip"
            });

            const actionBtnHtml =
                isBitung && stat.total > 0
                    ? `<button type="button" class="popup-action-btn" data-filter-kec="${escapeHtml(stat.name || namaKec)}">Filter Objek di Kecamatan Ini</button>`
                    : "";

            layer.bindPopup(`
                <div class="popup-content">
                    <div class="popup-header">
                        <span class="popup-badge badge-default">Kecamatan</span>
                        <h3 class="popup-title">Kec. ${formatValue(namaKec)}</h3>
                    </div>
                    <div class="popup-body">
                        <table class="popup-table">
                            <tr><th>Kabupaten/Kota</th><td>${kabupaten}</td></tr>
                            <tr><th>Provinsi</th><td>${provinsi}</td></tr>
                            <tr><th>Total Objek</th><td><strong>${stat.total} objek</strong></td></tr>
                            <tr><th>Sekolah</th><td>${stat.sekolah} objek</td></tr>
                            <tr><th>Pariwisata</th><td>${stat.pariwisata} objek</td></tr>
                        </table>
                        ${actionBtnHtml}
                    </div>
                </div>
            `);

            layer.on("popupopen", function (e) {
                const popupEl = e.popup.getElement();
                if (!popupEl) return;
                const btn = popupEl.querySelector("[data-filter-kec]");
                if (btn) {
                    btn.addEventListener("click", function () {
                        const targetKec = this.getAttribute("data-filter-kec");
                        const kecSelect = document.getElementById("filter-kecamatan");
                        if (kecSelect) {
                            kecSelect.value = targetKec;
                            kecSelect.dispatchEvent(new Event("change"));
                        }
                        map.closePopup();
                    });
                }
            });

            layer.on("mouseover", function () {
                if (isBitung) {
                    const isSelected =
                        selectedKecKey !== "" && namaKec.toLowerCase() === selectedKecKey;
                    this.setStyle({
                        weight: isSelected ? 3.2 : 2.6,
                        fillOpacity: isThematicActive ? 0.72 : isSelected ? 0.18 : 0.14
                    });
                }
            });

            layer.on("mouseout", function () {
                if (isBitung) {
                    this.setStyle(getFeatureBaseStyle(feature));
                }
            });
        }
    }).addTo(batasKecamatanGroup);

    updateLegendContent();
}

/**
 * Memuat dan memvalidasi layer batas administrasi (kabupaten/kota).
 */
export function loadBoundaryLayer(url, targetGroup, styleOptions, typeLabel) {
    fetch(url)
        .then(response => {
            if (!response.ok) {
                throw new Error(`Gagal memuat ${typeLabel}`);
            }
            return response.json();
        })
        .then(rawData => {
            const validation = validateBoundaryGeoJSON(rawData, typeLabel);
            if (validation.warnings.length > 0) {
                console.warn("[GeoJSON Validator]", validation.warnings.join("; "));
            }

            L.geoJSON(validation.cleanData, {
                pane: "batasPane",
                renderer: batasCanvasRenderer,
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
                            <div class="popup-body">
                                <table class="popup-table">
                                    <tr><th>Kabupaten/Kota</th><td>${kabupaten}</td></tr>
                                    <tr><th>Provinsi</th><td>${provinsi}</td></tr>
                                </table>
                            </div>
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
 * Menginisialisasi peta satelit latar belakang non-interaktif pada halaman Beranda.
 */
export function initHeroBackgroundMap() {
    const heroMapEl = document.getElementById("hero-bg-map");
    if (!heroMapEl || state.heroBgMap) return;

    state.heroBgMap = L.map("hero-bg-map", {
        center: [1.46, 125.195],
        zoom: 12,
        zoomControl: false,
        attributionControl: false,
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        tap: false
    });

    L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        { maxZoom: 18 }
    ).addTo(state.heroBgMap);
}
