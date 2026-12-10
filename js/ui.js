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
    state,
    appHooks,
    debounce,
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

    function handlePrintMap() {
        closeObjectDetailPanel();
        const needsViewSwitch = state.currentMainView !== "peta" && state.currentMainView !== "analisis";
        if (needsViewSwitch) {
            switchMainView("peta");
        }
        setTimeout(
            function () {
                map.invalidateSize();
                setTimeout(() => window.print(), needsViewSwitch ? 650 : 150);
            },
            needsViewSwitch ? 200 : 60
        );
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
