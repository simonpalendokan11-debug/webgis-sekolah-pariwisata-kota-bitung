/**
 * Modul Antarmuka Portal & Kontrol Peta:
 * - Navigasi 5 menu portal (Beranda, Peta Interaktif, Statistik, Analisis GIS, Data & Laporan)
 * - Tabel data interaktif + modal Info + dukungan keyboard Esc
 * - Drawer Daftar Lokasi & Pengalih Basemap Cepat 2-arah
 * - Kontrol Sidebar Analisis, Home, Koordinat Live, Dark Mode, Geolocation, Fullscreen, Print Map
 */

import {
    MAP_CENTER,
    MAP_ZOOM,
    THEMATIC_CONFIG,
    SUBCATEGORY_STYLES,
    SUBCATEGORY_ORDER,
    state,
    appHooks,
    debounce,
    getSubCategoryStyle,
    escapeHtml,
    formatValue,
    buildGoogleMapsRouteUrl,
    showToast
} from "./config.js";
import {
    map,
    baseMaps,
    layersControl,
    userLocationGroup,
    createPinSvg,
    focusObjectOnMap,
    closeObjectDetailPanel
} from "./map.js";

/**
 * Berpindah antar 5 halaman utama portal WebGIS Bitung.
 */
export function switchMainView(viewName, options = {}) {
    state.currentMainView = viewName;

    const viewBeranda = document.getElementById("view-beranda");
    const appMain = document.getElementById("app-main");
    const viewStatistik = document.getElementById("view-statistik");
    const viewData = document.getElementById("view-data");

    const isMapView = viewName === "peta" || viewName === "analisis";
    document.body.classList.toggle("view-map-mode", isMapView);

    if (viewBeranda) viewBeranda.hidden = viewName !== "beranda";
    if (appMain) appMain.hidden = !isMapView;
    if (viewStatistik) viewStatistik.hidden = viewName !== "statistik";
    if (viewData) viewData.hidden = viewName !== "data";

    document.querySelectorAll(".navbar-nav .nav-link").forEach(link => {
        const active = link.getAttribute("data-nav-view") === viewName;
        link.classList.toggle("active", active);
        if (active) {
            link.setAttribute("aria-current", "page");
        } else {
            link.removeAttribute("aria-current");
        }
    });

    if (isMapView) {
        const sidebarToggleBtn = document.getElementById("sidebar-toggle-btn");
        const mapOpenBtn = document.getElementById("map-open-sidebar-btn");
        const drawer = document.getElementById("location-list-drawer");
        const listBtn = document.getElementById("toggle-location-list-btn");

        if (viewName === "analisis") {
            if (appMain) appMain.classList.remove("sidebar-collapsed");
            if (sidebarToggleBtn) sidebarToggleBtn.setAttribute("aria-expanded", "true");
            if (mapOpenBtn) mapOpenBtn.hidden = true;
            if (drawer) drawer.hidden = true;
            if (listBtn) {
                listBtn.classList.remove("is-open");
                listBtn.setAttribute("aria-expanded", "false");
            }
        } else {
            if (appMain) appMain.classList.add("sidebar-collapsed");
            if (sidebarToggleBtn) sidebarToggleBtn.setAttribute("aria-expanded", "false");
            if (mapOpenBtn) mapOpenBtn.hidden = true;
        }

        setTimeout(function () {
            map.invalidateSize();
            if (!state.hasMapBeenShown) {
                state.hasMapBeenShown = true;
                if (!options.skipInitialFitBounds && state.initialBounds && state.initialBounds.isValid()) {
                    map.fitBounds(state.initialBounds, { padding: [30, 30] });
                }
            }
        }, 70);
    }

    state.isStatsTabVisible = viewName === "statistik";
    if (state.isStatsTabVisible) {
        setTimeout(function () {
            if (state.pendingChartData) {
                appHooks.renderDashboardCharts(state.pendingChartData);
                state.pendingChartData = null;
            } else if (state.latestChartPayload) {
                appHooks.renderDashboardCharts(state.latestChartPayload);
            } else {
                appHooks.resizeDashboardCharts();
            }
        }, 40);
    }

    if (viewName === "beranda" && state.heroBgMap) {
        setTimeout(function () {
            state.heroBgMap.invalidateSize();
        }, 60);
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
}

/**
 * Merender tabel data objek pada halaman Data & Laporan.
 */
export function renderDataTable(features) {
    const tbody = document.getElementById("data-table-body");
    const countEl = document.getElementById("data-table-count");
    const tableSearchInput = document.getElementById("table-search-input");
    if (!tbody) return;

    const list = Array.isArray(features) ? features : [];
    const localQuery = tableSearchInput ? tableSearchInput.value.trim().toLowerCase() : "";

    const filtered = localQuery
        ? list.filter(f => {
            const p = f.properties || {};
            const text = [p.NAMA_OBJ, p.KATEGORI, p.SUB_KAT, p.KECAMATAN, p.ALAMAT]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            return text.includes(localQuery);
        })
        : list;

    if (countEl) {
        countEl.textContent = `Menampilkan ${filtered.length} dari ${list.length} objek (${appHooks.getActiveFilterDescription()})`;
    }

    tbody.innerHTML = "";
    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="table-empty-cell">Tidak ada data yang cocok.</td></tr>`;
        return;
    }

    filtered.forEach((feature, idx) => {
        const p = feature.properties || {};
        const coords = (feature.geometry && feature.geometry.coordinates) || [];
        const badgeCls =
            p.KATEGORI === "Sekolah"
                ? "badge-sekolah"
                : p.KATEGORI === "Pariwisata"
                    ? "badge-pariwisata"
                    : "badge-default";
        const routeUrl = coords.length >= 2 ? buildGoogleMapsRouteUrl(coords[1], coords[0]) : "#";

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${idx + 1}</td>
            <td><strong>${formatValue(p.NAMA_OBJ)}</strong></td>
            <td><span class="popup-badge ${badgeCls}">${formatValue(p.KATEGORI)}</span></td>
            <td>${formatValue(p.SUB_KAT)}</td>
            <td>${formatValue(p.KECAMATAN)}</td>
            <td>${formatValue(p.ALAMAT)}</td>
            <td>
                <div class="table-action-group">
                    <button type="button" class="table-map-btn" data-table-focus-id="${escapeHtml(p.ID || "")}">Peta</button>
                    <a href="${routeUrl}" target="_blank" rel="noopener noreferrer" class="mini-route-link">Rute</a>
                </div>
            </td>
        `;

        const mapBtn = tr.querySelector("[data-table-focus-id]");
        if (mapBtn) {
            mapBtn.addEventListener("click", function () {
                const targetId = this.getAttribute("data-table-focus-id");
                switchMainView("peta", { skipInitialFitBounds: true });
                setTimeout(function () {
                    map.invalidateSize();
                    const matched = state.renderedEntries.find(
                        e => e.feature.properties && String(e.feature.properties.ID) === String(targetId)
                    );
                    if (matched) {
                        focusObjectOnMap(matched);
                    }
                }, 140);
            });
        }

        tbody.appendChild(tr);
    });
}

/**
 * Menginisialisasi navigasi 5 menu portal, pencarian tabel data, modal Info, & tombol Esc.
 */
export function initPortalNavigation() {
    document.querySelectorAll("[data-nav-view]").forEach(el => {
        el.addEventListener("click", function (event) {
            event.preventDefault();
            const targetView = this.getAttribute("data-nav-view");
            if (targetView) {
                switchMainView(targetView);
            }
        });
    });

    const tableSearch = document.getElementById("table-search-input");
    if (tableSearch) {
        tableSearch.addEventListener(
            "input",
            debounce(function () {
                renderDataTable(state.renderedEntries.map(entry => entry.feature));
            }, 160)
        );
    }

    const modal = document.getElementById("info-modal");
    const openBtn = document.getElementById("info-modal-open-btn");
    const closeBtn = document.getElementById("info-modal-close-btn");

    if (openBtn && modal) {
        openBtn.addEventListener("click", function () {
            modal.hidden = false;
        });
    }
    if (closeBtn && modal) {
        closeBtn.addEventListener("click", function () {
            modal.hidden = true;
        });
    }
    if (modal) {
        modal.addEventListener("click", function (ev) {
            if (ev.target === modal) modal.hidden = true;
        });
    }

    document.addEventListener("keydown", function (ev) {
        if (ev.key !== "Escape") return;
        if (modal && !modal.hidden) modal.hidden = true;

        const searchDropdown = document.getElementById("search-dropdown");
        if (searchDropdown && !searchDropdown.hidden) searchDropdown.hidden = true;

        const basemapMenu = document.getElementById("basemap-switcher-menu");
        const basemapBtn = document.getElementById("basemap-switcher-btn");
        if (basemapMenu && !basemapMenu.hidden) {
            basemapMenu.hidden = true;
            if (basemapBtn) basemapBtn.setAttribute("aria-expanded", "false");
        }
    });
}

/**
 * Menginisialisasi Drawer Daftar Lokasi & Pengalih Basemap Cepat (sinkron 2 arah).
 */
export function initInteractiveMapPortalTools() {
    const toggleListBtn = document.getElementById("toggle-location-list-btn");
    const closeListBtn = document.getElementById("close-location-list-btn");
    const drawer = document.getElementById("location-list-drawer");

    function setDrawerOpen(isOpen) {
        if (!drawer || !toggleListBtn) return;
        drawer.hidden = !isOpen;
        toggleListBtn.classList.toggle("is-open", isOpen);
        toggleListBtn.setAttribute("aria-expanded", String(isOpen));
    }

    if (toggleListBtn && drawer) {
        toggleListBtn.addEventListener("click", function () {
            setDrawerOpen(drawer.hidden);
        });
    }
    if (closeListBtn) {
        closeListBtn.addEventListener("click", function () {
            setDrawerOpen(false);
        });
    }

    const basemapBtn = document.getElementById("basemap-switcher-btn");
    const basemapMenu = document.getElementById("basemap-switcher-menu");
    const basemapLabel = document.getElementById("basemap-active-label");
    const basemapOptions = document.querySelectorAll(".basemap-option");

    const shortBasemapNames = {
        "OpenStreetMap (Street)": "Street",
        "Citra Satelit (Satellite)": "Satellite",
        "Topografi (Terrain)": "Terrain",
        "Peta Terang (Carto Light)": "Light",
        "Peta Gelap (Carto Dark)": "Dark"
    };

    function syncBasemapUI(activeKey) {
        if (basemapLabel) {
            basemapLabel.textContent = shortBasemapNames[activeKey] || "Street";
        }
        basemapOptions.forEach(opt => {
            opt.classList.toggle("active", opt.getAttribute("data-basemap-key") === activeKey);
        });
    }

    if (basemapBtn && basemapMenu) {
        basemapBtn.addEventListener("click", function (ev) {
            ev.stopPropagation();
            const willOpen = basemapMenu.hidden;
            basemapMenu.hidden = !willOpen;
            basemapBtn.setAttribute("aria-expanded", String(willOpen));
        });

        basemapOptions.forEach(opt => {
            opt.addEventListener("click", function () {
                const targetKey = this.getAttribute("data-basemap-key");
                const targetLayer = baseMaps[targetKey];
                if (!targetLayer) return;

                Object.values(baseMaps).forEach(layer => {
                    if (map.hasLayer(layer)) {
                        map.removeLayer(layer);
                    }
                });
                targetLayer.addTo(map);
                if (layersControl && typeof layersControl._update === "function") {
                    layersControl._update();
                }
                map.fire("baselayerchange", { name: targetKey, layer: targetLayer });
                syncBasemapUI(targetKey);
                basemapMenu.hidden = true;
                basemapBtn.setAttribute("aria-expanded", "false");
            });
        });
    }

    map.on("baselayerchange", function (e) {
        if (e && e.name) {
            syncBasemapUI(e.name);
        }
    });

    document.addEventListener("click", function (ev) {
        const searchWrap = document.querySelector(".toolbar-search-wrap");
        const searchDropdown = document.getElementById("search-dropdown");
        if (searchDropdown && searchWrap && !searchWrap.contains(ev.target)) {
            searchDropdown.hidden = true;
        }
        const basemapWrap = document.getElementById("basemap-quick-switcher");
        if (basemapMenu && basemapWrap && !basemapWrap.contains(ev.target)) {
            basemapMenu.hidden = true;
            if (basemapBtn) basemapBtn.setAttribute("aria-expanded", "false");
        }
    });
}

/**
 * Mengatur tombol buka/tutup sidebar Analisis, tombol Home, dan koordinat kursor live.
 */
export function initModernUIControls() {
    const appMain = document.getElementById("app-main");
    const headerToggleBtn = document.getElementById("sidebar-toggle-btn");
    const mapOpenBtn = document.getElementById("map-open-sidebar-btn");
    const homeBtn = document.getElementById("map-home-btn");
    const coordsBox = document.getElementById("map-coords");

    function toggleSidebar(forceOpen) {
        if (!appMain) return;
        const willCollapse =
            typeof forceOpen === "boolean"
                ? !forceOpen
                : !appMain.classList.contains("sidebar-collapsed");

        appMain.classList.toggle("sidebar-collapsed", willCollapse);
        if (headerToggleBtn) headerToggleBtn.setAttribute("aria-expanded", String(!willCollapse));
        if (mapOpenBtn) mapOpenBtn.hidden = !willCollapse;

        setTimeout(() => map.invalidateSize(), 280);
    }

    if (headerToggleBtn) headerToggleBtn.addEventListener("click", () => toggleSidebar());
    if (mapOpenBtn) mapOpenBtn.addEventListener("click", () => toggleSidebar(true));

    if (homeBtn) {
        homeBtn.addEventListener("click", function () {
            if (state.initialBounds && state.initialBounds.isValid()) {
                map.fitBounds(state.initialBounds, { padding: [30, 30], animate: true });
            } else {
                map.setView(MAP_CENTER, MAP_ZOOM, { animate: true });
            }
        });
    }

    if (coordsBox) {
        let coordsRafPending = false;
        let latestLatLng = null;

        map.on("mousemove", function (event) {
            latestLatLng = event.latlng;
            if (coordsRafPending) return;
            coordsRafPending = true;
            requestAnimationFrame(function () {
                if (latestLatLng) {
                    coordsBox.textContent = `Lat: ${latestLatLng.lat.toFixed(5)}, Lng: ${latestLatLng.lng.toFixed(5)}`;
                }
                coordsRafPending = false;
            });
        });
    }
}

/**
 * Menginisialisasi tombol aksi pada Panel Detail Objek dan tombol Print Map.
 */
export function initDetailPanelAndPrintTools() {
    const closeBtn = document.getElementById("detail-close-btn");
    const bufferBtn = document.getElementById("detail-buffer-btn");
    const nearestBtn = document.getElementById("detail-nearest-btn");
    const copyBtn = document.getElementById("detail-copy-coords-btn");
    const mapPrintBtn = document.getElementById("map-print-btn");
    const exportPrintBtn = document.getElementById("export-print-btn");

    if (closeBtn) closeBtn.addEventListener("click", closeObjectDetailPanel);

    if (bufferBtn) {
        bufferBtn.addEventListener("click", function () {
            if (!state.selectedDetailObject || !state.selectedDetailObject.latlng) return;
            const target = state.selectedDetailObject;
            const p = target.feature.properties || {};
            closeObjectDetailPanel();
            switchMainView("analisis");
            appHooks.syncBufferRadiusUI(1000);
            const bufferObjSelect = document.getElementById("buffer-object-select");
            if (bufferObjSelect && p.ID) bufferObjSelect.value = String(p.ID);
            appHooks.runBufferAnalysis(target.latlng, p.NAMA_OBJ || "Objek Terpilih", 1000);
            showToast(`Analisis Buffer 1 km dari ${p.NAMA_OBJ || "objek"}.`);
        });
    }

    if (nearestBtn) {
        nearestBtn.addEventListener("click", function () {
            if (!state.selectedDetailObject || !state.selectedDetailObject.latlng) return;
            const target = state.selectedDetailObject;
            const p = target.feature.properties || {};
            closeObjectDetailPanel();
            switchMainView("analisis");
            const nearestObjSelect = document.getElementById("nearest-object-select");
            if (nearestObjSelect && p.ID) nearestObjSelect.value = String(p.ID);
            appHooks.runNearestAnalysis(target.latlng, p.NAMA_OBJ || "Objek Terpilih", "Semua", p.ID);
            showToast(`Menampilkan 5 objek terdekat dari ${p.NAMA_OBJ || "objek"}.`);
        });
    }

    if (copyBtn) {
        copyBtn.addEventListener("click", function () {
            if (!state.selectedDetailObject || !state.selectedDetailObject.latlng) return;
            const text = `${state.selectedDetailObject.latlng.lat.toFixed(6)}, ${state.selectedDetailObject.latlng.lng.toFixed(6)}`;
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(
                    () => showToast(`Koordinat disalin: ${text}`),
                    () => showToast(`Koordinat: ${text}`)
                );
            } else {
                showToast(`Koordinat: ${text}`);
            }
        });
    }

    function buildPrintLegendGroupHtml(keys) {
        return keys
            .map(key => {
                const st = SUBCATEGORY_STYLES[key];
                if (!st) return "";
                return `
                    <span class="print-legend-item">
                        <span class="print-legend-pin" aria-hidden="true">${createPinSvg(st, 15, 19)}</span>
                        <span>${escapeHtml(st.label)}</span>
                    </span>
                `;
            })
            .join("");
    }

    function buildPrintSelectedObjectHtml(focusedObject) {
        if (!focusedObject || !focusedObject.feature) {
            return "";
        }
        const p = focusedObject.feature.properties || {};
        const coords =
            (focusedObject.feature.geometry && focusedObject.feature.geometry.coordinates) || [];
        const latlng = focusedObject.latlng
            ? L.latLng(focusedObject.latlng)
            : coords.length >= 2
                ? L.latLng(coords[1], coords[0])
                : null;
        const subStyle = getSubCategoryStyle(p.SUB_KAT, p.KATEGORI);
        const coordText = latlng
            ? `${latlng.lat.toFixed(6)}, ${latlng.lng.toFixed(6)}`
            : "Tidak tersedia";
        const wilayahParts = [
            p.DESA_KEL ? String(p.DESA_KEL).trim() : "",
            p.KECAMATAN ? `Kec. ${String(p.KECAMATAN).trim()}` : ""
        ].filter(Boolean);

        return `
            <div class="print-selected-object">
                <span class="print-selected-pin" aria-hidden="true">${createPinSvg(subStyle, 22, 28)}</span>
                <div class="print-selected-body">
                    <div class="print-selected-top">
                        <span class="print-selected-label">Objek Terpilih</span>
                        <strong class="print-selected-name">${formatValue(p.NAMA_OBJ)}</strong>
                        <span class="print-selected-badge" style="background-color:${subStyle.color};">${formatValue(p.KATEGORI)} &bull; ${formatValue(p.SUB_KAT)}</span>
                    </div>
                    <div class="print-selected-details">
                        <span><strong>Alamat:</strong> ${formatValue(p.ALAMAT)}</span>
                        <span><strong>Wilayah:</strong> ${wilayahParts.length > 0 ? escapeHtml(wilayahParts.join(", ")) : "Tidak tersedia"}</span>
                        <span><strong>Koordinat:</strong> ${escapeHtml(coordText)}</span>
                    </div>
                </div>
            </div>
        `;
    }

    function buildPrintSheetHtml(mapDataUrl, focusedObject = null) {
        const tanggalStr = new Date().toLocaleDateString("id-ID", {
            day: "2-digit",
            month: "long",
            year: "numeric"
        });
        const totalObj = state.renderedEntries.length;
        const filterDesc = appHooks.getActiveFilterDescription();
        const selectedObjectHtml = buildPrintSelectedObjectHtml(focusedObject);
        const thematicCfg = THEMATIC_CONFIG[state.currentThematicMode];
        const thematicHtml = thematicCfg
            ? `
                <div class="print-legend-row print-legend-thematic">
                    <span class="print-legend-group-title">${escapeHtml(thematicCfg.title)}:</span>
                    ${thematicCfg.grades
                        .map(
                            g => `
                            <span class="print-legend-item">
                                <span class="print-legend-swatch" style="background-color:${g.color};"></span>
                                <span>${escapeHtml(g.label)}</span>
                            </span>
                        `
                        )
                        .join("")}
                </div>
            `
            : "";

        return `
            <header class="print-sheet-header">
                <div>
                    <h1 class="print-sheet-title">Peta Persebaran Sekolah dan Pariwisata Kota Bitung</h1>
                    <p class="print-sheet-meta">
                        Filter Aktif: <strong>${escapeHtml(filterDesc)}</strong> &bull;
                        Menampilkan <strong>${totalObj} objek</strong>
                    </p>
                </div>
                <div class="print-sheet-date">
                    <span>Sulawesi Utara</span>
                    <span>Dicetak: ${escapeHtml(tanggalStr)}</span>
                </div>
            </header>

            ${selectedObjectHtml}

            <div class="print-sheet-map-frame">
                <img src="${mapDataUrl}" alt="Peta WebGIS Kota Bitung" class="print-sheet-map-img" />
            </div>

            <div class="print-sheet-legend">
                <div class="print-legend-row">
                    <span class="print-legend-group-title">Sekolah:</span>
                    ${buildPrintLegendGroupHtml(SUBCATEGORY_ORDER.Sekolah)}
                </div>
                <div class="print-legend-row">
                    <span class="print-legend-group-title">Pariwisata:</span>
                    ${buildPrintLegendGroupHtml(SUBCATEGORY_ORDER.Pariwisata)}
                    <span class="print-legend-sep">|</span>
                    <span class="print-legend-item">
                        <span class="legend-line legend-line-kecamatan"></span>
                        <span>Batas Kecamatan</span>
                    </span>
                    <span class="print-legend-item">
                        <span class="legend-line legend-line-kabupaten"></span>
                        <span>Batas Kabupaten</span>
                    </span>
                </div>
                ${thematicHtml}
            </div>

            <footer class="print-sheet-footer">
                <span>Kelompok 5 &bull; WebGIS Persebaran Sekolah dan Pariwisata Kota Bitung</span>
                <span>CRS: WGS 84 (EPSG:4326) &bull; Leaflet.js &amp; OpenStreetMap</span>
            </footer>
        `;
    }

    let isPreparingPrint = false;
    let savedPrintView = null;

    window.addEventListener("beforeprint", function () {
        if (document.body.classList.contains("has-print-snapshot")) return;
        savedPrintView = { center: map.getCenter(), zoom: map.getZoom() };
        map.closePopup();
        map.invalidateSize({ animate: false });
        map.setView(savedPrintView.center, savedPrintView.zoom, { animate: false });
    });

    window.addEventListener("afterprint", function () {
        if (document.body.classList.contains("has-print-snapshot")) {
            document.body.classList.remove("has-print-snapshot");
            const printSheet = document.getElementById("print-map-sheet");
            if (printSheet) {
                printSheet.innerHTML = "";
            }
        }
        if (savedPrintView) {
            const viewToRestore = savedPrintView;
            savedPrintView = null;
            setTimeout(() => {
                map.invalidateSize({ animate: false });
                map.setView(viewToRestore.center, viewToRestore.zoom, { animate: false });
            }, 120);
        }
    });

    async function handlePrintMap() {
        if (isPreparingPrint) return;
        isPreparingPrint = true;

        // Simpan info objek yang sedang dibuka popup/panel detailnya sebelum ditutup untuk cetak bersih
        const focusedObject = state.selectedDetailObject || state.activePopupObject || null;

        closeObjectDetailPanel();
        map.closePopup();

        const previousView = state.currentMainView;
        const needsViewSwitch = previousView !== "peta" && previousView !== "analisis";
        const drawer = document.getElementById("location-list-drawer");
        const wasDrawerOpen = drawer ? !drawer.hidden : false;
        if (drawer) drawer.hidden = true;

        if (needsViewSwitch) {
            switchMainView("peta");
            await new Promise(resolve => setTimeout(resolve, 650));
            map.invalidateSize({ animate: false });
            await new Promise(resolve => setTimeout(resolve, 250));
        }

        const mapEl = document.getElementById("map");
        const printSheet = document.getElementById("print-map-sheet");
        let snapshotReady = false;

        if (mapEl && printSheet && typeof window.html2canvas === "function") {
            showToast("Menyiapkan pratinjau cetak peta...");
            try {
                const canvas = await window.html2canvas(mapEl, {
                    useCORS: true,
                    allowTaint: false,
                    scale: 1.8,
                    logging: false,
                    ignoreElements: el =>
                        el.classList &&
                        (el.classList.contains("leaflet-control-zoom") ||
                            el.classList.contains("leaflet-control-layers") ||
                            el.classList.contains("leaflet-tooltip") ||
                            el.classList.contains("leaflet-tooltip-pane") ||
                            el.classList.contains("map-floating-tools") ||
                            el.classList.contains("basemap-quick-switcher") ||
                            el.classList.contains("map-legend") ||
                            el.classList.contains("map-coords") ||
                            el.classList.contains("analysis-mode-banner"))
                });

                const mapDataUrl = canvas.toDataURL("image/png");
                printSheet.innerHTML = buildPrintSheetHtml(mapDataUrl, focusedObject);

                const imgEl = printSheet.querySelector(".print-sheet-map-img");
                if (imgEl && typeof imgEl.decode === "function") {
                    await imgEl.decode().catch(() => {});
                }

                document.body.classList.add("has-print-snapshot");
                snapshotReady = true;
            } catch (err) {
                console.warn("Tangkapan peta cetak beralih ke mode cetak langsung:", err);
                document.body.classList.remove("has-print-snapshot");
            }
        }

        if (!snapshotReady) {
            map.invalidateSize({ animate: false });
        }

        setTimeout(() => {
            window.print();
            if (needsViewSwitch) {
                switchMainView(previousView);
            } else if (drawer && wasDrawerOpen) {
                drawer.hidden = false;
            }
            isPreparingPrint = false;
        }, 120);
    }

    if (mapPrintBtn) mapPrintBtn.addEventListener("click", handlePrintMap);
    if (exportPrintBtn) exportPrintBtn.addEventListener("click", handlePrintMap);
}

/**
 * Mengatur Dark Mode (persisten di localStorage dan sinkron dengan Chart.js).
 */
export function initDarkMode() {
    const toggleBtn = document.getElementById("theme-toggle-btn");
    const moonIcon = document.getElementById("theme-icon-moon");
    const sunIcon = document.getElementById("theme-icon-sun");

    function applyTheme(theme) {
        const isDark = theme === "dark";
        if (isDark) {
            document.documentElement.setAttribute("data-theme", "dark");
        } else {
            document.documentElement.removeAttribute("data-theme");
        }

        if (toggleBtn) {
            toggleBtn.setAttribute("aria-pressed", String(isDark));
            toggleBtn.title = isDark ? "Beralih ke Mode Terang" : "Beralih ke Mode Gelap";
        }
        if (sunIcon) sunIcon.hidden = isDark;
        if (moonIcon) moonIcon.hidden = !isDark;

        try {
            localStorage.setItem("webgis-theme", isDark ? "dark" : "light");
        } catch (err) {
            // Abaikan jika localStorage dibatasi browser
        }

        if (state.latestChartPayload) {
            if (state.isStatsTabVisible) {
                appHooks.renderDashboardCharts(state.latestChartPayload);
            } else {
                state.pendingChartData = state.latestChartPayload;
            }
        }
    }

    let savedTheme = "light";
    try {
        savedTheme = localStorage.getItem("webgis-theme") || "light";
    } catch (err) {
        savedTheme = "light";
    }
    applyTheme(savedTheme);

    if (toggleBtn) {
        toggleBtn.addEventListener("click", function () {
            const current = document.documentElement.getAttribute("data-theme") === "dark";
            applyTheme(current ? "light" : "dark");
            showToast(current ? "Mode Terang diaktifkan." : "Mode Gelap (Dark Mode) diaktifkan.");
        });
    }
}

/**
 * Mengatur fitur Geolocation (deteksi lokasi pengguna saat ini pada peta).
 */
export function initGeolocationControl() {
    const locateBtn = document.getElementById("map-locate-btn");
    if (!locateBtn) return;

    locateBtn.addEventListener("click", function () {
        if (!navigator.geolocation) {
            showToast("Browser Anda tidak mendukung fitur Geolocation.");
            return;
        }

        locateBtn.classList.add("is-locating");
        showToast("Mendeteksi lokasi Anda...");

        navigator.geolocation.getCurrentPosition(
            function (position) {
                locateBtn.classList.remove("is-locating");
                const { latitude, longitude, accuracy } = position.coords;
                const userLatLng = L.latLng(latitude, longitude);
                state.lastUserLocation = userLatLng;

                userLocationGroup.clearLayers();

                L.circle(userLatLng, {
                    radius: Math.min(accuracy || 50, 1000),
                    color: "#0ea5e9",
                    weight: 1.5,
                    fillColor: "#38bdf8",
                    fillOpacity: 0.16,
                    interactive: false
                }).addTo(userLocationGroup);

                const userIcon = L.divIcon({
                    className: "custom-point-marker",
                    html: `<div class="user-location-dot"></div>`,
                    iconSize: [16, 16],
                    iconAnchor: [8, 8],
                    popupAnchor: [0, -10]
                });

                L.marker(userLatLng, { icon: userIcon })
                    .bindPopup(`
                        <div class="popup-content">
                            <div class="popup-header">
                                <span class="popup-badge badge-sekolah">Lokasi Anda</span>
                                <h3 class="popup-title">Posisi GPS Terdeteksi</h3>
                            </div>
                            <div class="popup-body">
                                <table class="popup-table">
                                    <tr><th>Latitude</th><td>${latitude.toFixed(5)}</td></tr>
                                    <tr><th>Longitude</th><td>${longitude.toFixed(5)}</td></tr>
                                    <tr><th>Akurasi</th><td>&plusmn;${Math.round(accuracy || 0)} m</td></tr>
                                </table>
                            </div>
                        </div>
                    `)
                    .addTo(userLocationGroup)
                    .openPopup();

                map.setView(userLatLng, 15, { animate: true });
                showToast("Lokasi Anda berhasil ditemukan.");
            },
            function (error) {
                locateBtn.classList.remove("is-locating");
                let msg = "Gagal mendeteksi lokasi Anda.";
                if (error.code === error.PERMISSION_DENIED) {
                    msg = "Izin lokasi ditolak. Aktifkan izin lokasi di browser Anda.";
                } else if (error.code === error.TIMEOUT) {
                    msg = "Waktu deteksi lokasi habis. Silakan coba lagi.";
                }
                showToast(msg);
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
        );
    });
}

/**
 * Mengatur fitur Fullscreen Map (Layar Penuh).
 */
export function initFullscreenControl() {
    const fsBtn = document.getElementById("map-fullscreen-btn");
    const mapSection = document.getElementById("map-section");
    const enterIcon = document.getElementById("fullscreen-icon-enter");
    const exitIcon = document.getElementById("fullscreen-icon-exit");

    if (!fsBtn || !mapSection) return;

    function syncFullscreenUI() {
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        if (enterIcon) enterIcon.hidden = isFs;
        if (exitIcon) exitIcon.hidden = !isFs;
        fsBtn.title = isFs ? "Keluar dari Layar Penuh" : "Tampilan Layar Penuh (Fullscreen)";
        setTimeout(() => map.invalidateSize(), 180);
    }

    fsBtn.addEventListener("click", function () {
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        if (!isFs) {
            const req = mapSection.requestFullscreen || mapSection.webkitRequestFullscreen;
            if (req) {
                req.call(mapSection);
            } else {
                showToast("Browser Anda tidak mendukung mode Layar Penuh.");
            }
        } else {
            const exit = document.exitFullscreen || document.webkitExitFullscreen;
            if (exit) exit.call(document);
        }
    });

    document.addEventListener("fullscreenchange", syncFullscreenUI);
    document.addEventListener("webkitfullscreenchange", syncFullscreenUI);
}
