/**
 * Modul Analisis Spasial GIS:
 * - Analisis Buffer (radius 200 m - 10 km + preset 500m, 1km, 3km, 5km)
 * - Analisis Jarak Terdekat (Top 5 objek terdekat + tombol Rute Google Maps)
 * - Analisis Pengukuran Jarak (2 titik peta atau antar 2 objek + estimasi waktu tempuh)
 */

import {
    state,
    debounce,
    escapeHtml,
    formatValue,
    formatDistance,
    buildGoogleMapsRouteUrl,
    showToast
} from "./config.js";
import {
    map,
    analysisLayerGroup,
    bufferLayerGroup,
    distanceLayerGroup,
    nearestLayerGroup,
    focusObjectOnMap,
    openStandaloneFeaturePopup
} from "./map.js";

/**
 * Mengisi dropdown daftar objek pada panel Analisis Buffer, Jarak Terdekat, dan Ukur Jarak.
 */
export function populateAnalysisObjectSelects(data) {
    const features = Array.isArray(data && data.features) ? data.features : [];
    const sorted = features
        .map((feature, index) => ({
            id: feature.properties && feature.properties.ID ? String(feature.properties.ID) : String(index),
            name: feature.properties && feature.properties.NAMA_OBJ ? String(feature.properties.NAMA_OBJ).trim() : "Tanpa Nama",
            category: feature.properties && feature.properties.KATEGORI ? String(feature.properties.KATEGORI) : "",
            coords: feature.geometry && feature.geometry.coordinates ? feature.geometry.coordinates : null
        }))
        .filter(item => item.coords && item.coords.length >= 2)
        .sort((a, b) => a.name.localeCompare(b.name, "id"));

    const selects = [
        { id: "buffer-object-select", placeholder: "-- Pilih objek sebagai pusat --" },
        { id: "nearest-object-select", placeholder: "-- Pilih objek asal --" },
        { id: "distance-from-select", placeholder: "-- Pilih objek asal --" },
        { id: "distance-to-select", placeholder: "-- Pilih objek tujuan --" }
    ];

    selects.forEach(cfg => {
        const el = document.getElementById(cfg.id);
        if (!el) return;
        el.innerHTML = `<option value="">${cfg.placeholder}</option>`;
        sorted.forEach(item => {
            const opt = document.createElement("option");
            opt.value = item.id;
            opt.textContent = `[${item.category}] ${item.name}`;
            el.appendChild(opt);
        });
    });
}

/**
 * Mencari fitur GeoJSON berdasarkan ID atributnya.
 */
function findFeatureById(targetId) {
    if (!state.rawSchoolTourismData || !Array.isArray(state.rawSchoolTourismData.features)) {
        return null;
    }
    return (
        state.rawSchoolTourismData.features.find(
            (feature, idx) =>
                (feature.properties && String(feature.properties.ID) === String(targetId)) ||
                String(idx) === String(targetId)
        ) || null
    );
}

/**
 * Mengatur mode interaksi klik peta untuk analisis (buffer / nearest / measure / normal).
 */
export function setAnalysisMapTool(mode) {
    state.activeMapTool = mode;
    const mapEl = document.getElementById("map");
    const banner = document.getElementById("analysis-mode-banner");
    const bannerText = document.getElementById("analysis-mode-text");
    const bufferPickBtn = document.getElementById("buffer-pick-btn");
    const nearestPickBtn = document.getElementById("nearest-pick-btn");
    const measurePickBtn = document.getElementById("measure-pick-btn");

    if (mapEl) mapEl.classList.toggle("map-crosshair", mode !== null);
    if (bufferPickBtn) bufferPickBtn.classList.toggle("active", mode === "buffer");
    if (nearestPickBtn) nearestPickBtn.classList.toggle("active", mode === "nearest");
    if (measurePickBtn) measurePickBtn.classList.toggle("active", mode === "measure");

    if (banner && bannerText) {
        if (mode === "buffer") {
            bannerText.textContent = "Mode Buffer: Klik titik pada peta sebagai pusat radius...";
            banner.hidden = false;
        } else if (mode === "nearest") {
            bannerText.textContent = "Mode Jarak Terdekat: Klik titik asal pada peta...";
            banner.hidden = false;
        } else if (mode === "measure") {
            state.measureTempPointA = null;
            bannerText.textContent = "Mode Ukur Jarak: Klik Titik A (awal) pada peta...";
            banner.hidden = false;
        } else {
            state.measureTempPointA = null;
            banner.hidden = true;
        }
    }
}

/**
 * Menyinkronkan tampilan slider, label, dan chip preset radius Buffer pada panel Analisis GIS.
 */
export function syncBufferRadiusUI(radiusVal) {
    const parsedRadius = Number(radiusVal) || 1000;
    state.currentBufferRadius = parsedRadius;

    const radiusRange = document.getElementById("buffer-radius-range");
    const radiusLabel = document.getElementById("buffer-radius-label");
    const presetChips = document.querySelectorAll(".preset-chip");

    if (radiusRange) radiusRange.value = String(parsedRadius);
    if (radiusLabel) radiusLabel.textContent = formatDistance(parsedRadius);
    presetChips.forEach(chip => {
        chip.classList.toggle("active", Number(chip.getAttribute("data-radius")) === parsedRadius);
    });
}

/**
 * Menjalankan analisis Buffer (radius jangkauan) dan menampilkan objek di dalam radius.
 */
export function runBufferAnalysis(latlng, centerLabel, radiusMeters) {
    if (!state.rawSchoolTourismData || !latlng) {
        return;
    }

    state.currentBufferCenter = { latlng: L.latLng(latlng), label: centerLabel };
    state.currentBufferRadius = radiusMeters;

    if (!map.hasLayer(analysisLayerGroup)) {
        analysisLayerGroup.addTo(map);
    }

    bufferLayerGroup.clearLayers();

    const circle = L.circle(state.currentBufferCenter.latlng, {
        radius: radiusMeters,
        color: "#7c3aed",
        weight: 2,
        dashArray: "6 4",
        fillColor: "#8b5cf6",
        fillOpacity: 0.16,
        interactive: false
    }).addTo(bufferLayerGroup);

    const centerIcon = L.divIcon({
        className: "custom-point-marker",
        html: `<div class="analysis-pin">P</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        popupAnchor: [0, -14]
    });

    L.marker(state.currentBufferCenter.latlng, { icon: centerIcon })
        .bindPopup(`
            <div class="popup-content">
                <div class="popup-header">
                    <span class="popup-badge badge-default">Pusat Buffer</span>
                    <h3 class="popup-title">${escapeHtml(centerLabel)}</h3>
                </div>
                <div class="popup-body">
                    <table class="popup-table">
                        <tr><th>Radius</th><td>${formatDistance(radiusMeters)}</td></tr>
                        <tr><th>Koordinat</th><td>${state.currentBufferCenter.latlng.lat.toFixed(5)}, ${state.currentBufferCenter.latlng.lng.toFixed(5)}</td></tr>
                    </table>
                </div>
            </div>
        `)
        .addTo(bufferLayerGroup);

    const insideObjects = [];
    state.rawSchoolTourismData.features.forEach(feature => {
        const coords = feature.geometry && feature.geometry.coordinates;
        if (!coords || coords.length < 2) return;
        const featureLatLng = L.latLng(coords[1], coords[0]);
        const dist = map.distance(state.currentBufferCenter.latlng, featureLatLng);
        if (dist <= radiusMeters) {
            insideObjects.push({ feature, distance: dist, latlng: featureLatLng });
        }
    });

    insideObjects.sort((a, b) => a.distance - b.distance);

    const sekolahInRadius = insideObjects.filter(
        item => item.feature.properties && item.feature.properties.KATEGORI === "Sekolah"
    ).length;
    const wisataInRadius = insideObjects.filter(
        item => item.feature.properties && item.feature.properties.KATEGORI === "Pariwisata"
    ).length;

    state.lastBufferSummary = {
        centerLabel,
        lat: state.currentBufferCenter.latlng.lat,
        lng: state.currentBufferCenter.latlng.lng,
        radiusMeters,
        total: insideObjects.length,
        sekolah: sekolahInRadius,
        pariwisata: wisataInRadius,
        items: insideObjects.map(item => ({
            nama: item.feature.properties.NAMA_OBJ,
            kategori: item.feature.properties.KATEGORI,
            subkategori: item.feature.properties.SUB_KAT,
            kecamatan: item.feature.properties.KECAMATAN,
            distance: item.distance
        }))
    };

    const resultBox = document.getElementById("buffer-result");
    const summaryEl = document.getElementById("buffer-summary");
    const listEl = document.getElementById("buffer-list");
    const clearBtn = document.getElementById("buffer-clear-btn");

    if (summaryEl) {
        summaryEl.innerHTML = `
            <strong>${escapeHtml(centerLabel)}</strong><br>
            Radius: <strong>${formatDistance(radiusMeters)}</strong><br>
            Ditemukan <strong>${insideObjects.length} objek</strong> (${sekolahInRadius} Sekolah, ${wisataInRadius} Pariwisata)
        `;
    }

    if (listEl) {
        listEl.innerHTML = "";
        if (insideObjects.length === 0) {
            listEl.hidden = true;
        } else {
            insideObjects.forEach(item => {
                const p = item.feature.properties || {};
                const dotClass =
                    p.KATEGORI === "Sekolah"
                        ? "dot-sekolah"
                        : p.KATEGORI === "Pariwisata"
                            ? "dot-pariwisata"
                            : "";

                const li = document.createElement("li");
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "search-result-btn";
                btn.innerHTML = `
                    <span class="filter-dot ${dotClass}" aria-hidden="true"></span>
                    <span class="search-result-text">
                        <span class="search-result-name">${formatValue(p.NAMA_OBJ)}</span>
                        <span class="search-result-meta">${formatDistance(item.distance)} &bull; ${formatValue(p.SUB_KAT)}</span>
                    </span>
                `;
                btn.addEventListener("click", function () {
                    const matchedEntry = state.renderedEntries.find(
                        entry => entry.feature.properties && entry.feature.properties.ID === p.ID
                    );
                    if (matchedEntry) {
                        focusObjectOnMap(matchedEntry);
                    } else {
                        openStandaloneFeaturePopup(item.feature, item.latlng);
                    }
                });
                li.appendChild(btn);
                listEl.appendChild(li);
            });
            listEl.hidden = false;
        }
    }

    if (resultBox) resultBox.hidden = false;
    if (clearBtn) clearBtn.hidden = false;

    const circleBounds = circle.getBounds();
    if (circleBounds.isValid()) {
        map.fitBounds(circleBounds, { padding: [35, 35], animate: true });
    }
}

/**
 * Menghapus hasil analisis Buffer dari peta dan panel.
 */
export function clearBufferAnalysis() {
    bufferLayerGroup.clearLayers();
    state.currentBufferCenter = null;
    state.lastBufferSummary = null;

    const resultBox = document.getElementById("buffer-result");
    const clearBtn = document.getElementById("buffer-clear-btn");
    const objSelect = document.getElementById("buffer-object-select");

    if (resultBox) resultBox.hidden = true;
    if (clearBtn) clearBtn.hidden = true;
    if (objSelect) objSelect.value = "";
}

/**
 * Menjalankan analisis pengukuran jarak garis lurus antara Titik A dan Titik B.
 */
export function runDistanceAnalysis(pointA, pointB) {
    if (!pointA || !pointB) return;

    if (!map.hasLayer(analysisLayerGroup)) {
        analysisLayerGroup.addTo(map);
    }

    distanceLayerGroup.clearLayers();

    const latlngA = L.latLng(pointA.latlng);
    const latlngB = L.latLng(pointB.latlng);
    const distanceMeters = map.distance(latlngA, latlngB);

    const walkMinutes = Math.max(1, Math.round((distanceMeters / 1000 / 5) * 60));
    const driveMinutes = Math.max(1, Math.round((distanceMeters / 1000 / 30) * 60));

    const line = L.polyline([latlngA, latlngB], {
        color: "#dc2626",
        weight: 3,
        dashArray: "8 6",
        opacity: 0.9
    }).addTo(distanceLayerGroup);

    const midLatLng = L.latLng(
        (latlngA.lat + latlngB.lat) / 2,
        (latlngA.lng + latlngB.lng) / 2
    );

    L.circleMarker(midLatLng, { radius: 0, opacity: 0, fillOpacity: 0 })
        .bindTooltip(formatDistance(distanceMeters), {
            permanent: true,
            direction: "center",
            className: "distance-label-tooltip"
        })
        .addTo(distanceLayerGroup);

    const createPin = label =>
        L.divIcon({
            className: "custom-point-marker",
            html: `<div class="analysis-pin analysis-pin-distance">${label}</div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
            popupAnchor: [0, -14]
        });

    L.marker(latlngA, { icon: createPin("A") })
        .bindPopup(`<strong>Titik A:</strong><br>${escapeHtml(pointA.label)}`)
        .addTo(distanceLayerGroup);

    L.marker(latlngB, { icon: createPin("B") })
        .bindPopup(`<strong>Titik B:</strong><br>${escapeHtml(pointB.label)}`)
        .addTo(distanceLayerGroup);

    state.lastDistanceSummary = {
        fromLabel: pointA.label,
        toLabel: pointB.label,
        distanceMeters,
        walkMinutes,
        driveMinutes
    };

    const resultBox = document.getElementById("distance-result");
    const summaryEl = document.getElementById("distance-summary");
    const clearBtn = document.getElementById("distance-clear-btn");

    if (summaryEl) {
        summaryEl.innerHTML = `
            <strong>A:</strong> ${escapeHtml(pointA.label)}<br>
            <strong>B:</strong> ${escapeHtml(pointB.label)}<br>
            Jarak Lurus: <strong>${formatDistance(distanceMeters)}</strong> (${Math.round(distanceMeters).toLocaleString("id-ID")} m)<br>
            Estimasi: ~${driveMinutes} mnt berkendara &bull; ~${walkMinutes} mnt jalan kaki
        `;
    }

    if (resultBox) resultBox.hidden = false;
    if (clearBtn) clearBtn.hidden = false;

    const lineBounds = line.getBounds();
    if (lineBounds.isValid()) {
        map.fitBounds(lineBounds, { padding: [55, 55], maxZoom: 15, animate: true });
    }
}

/**
 * Menjalankan Analisis Jarak Terdekat (5 objek terdekat + link Rute Google Maps).
 */
export function runNearestAnalysis(originLatLng, originLabel, targetCategory = "Semua", excludeId = null) {
    if (!state.rawSchoolTourismData || !originLatLng) {
        return;
    }

    const origin = L.latLng(originLatLng);

    if (!map.hasLayer(analysisLayerGroup)) {
        analysisLayerGroup.addTo(map);
    }

    nearestLayerGroup.clearLayers();

    const candidates = [];
    state.rawSchoolTourismData.features.forEach(feature => {
        const p = feature.properties || {};
        const coords = feature.geometry && feature.geometry.coordinates;
        if (!coords || coords.length < 2) return;
        if (excludeId && String(p.ID) === String(excludeId)) return;
        if (targetCategory !== "Semua" && p.KATEGORI !== targetCategory) return;

        const targetLatLng = L.latLng(coords[1], coords[0]);
        const distance = map.distance(origin, targetLatLng);
        candidates.push({ feature, distance, latlng: targetLatLng });
    });

    candidates.sort((a, b) => a.distance - b.distance);
    const topFive = candidates.slice(0, 5);

    if (topFive.length === 0) {
        showToast("Tidak ditemukan objek yang cocok untuk analisis terdekat.");
        return;
    }

    const closest = topFive[0];
    const driveMin = Math.max(1, Math.round((closest.distance / 1000 / 30) * 60));

    L.marker(origin, {
        icon: L.divIcon({
            className: "custom-point-marker",
            html: `<div class="analysis-pin">O</div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        })
    })
        .bindPopup(`<strong>Titik Asal:</strong><br>${escapeHtml(originLabel)}`)
        .addTo(nearestLayerGroup);

    const line = L.polyline([origin, closest.latlng], {
        color: "#059669",
        weight: 3,
        dashArray: "6 5",
        opacity: 0.92
    }).addTo(nearestLayerGroup);

    const midLatLng = L.latLng(
        (origin.lat + closest.latlng.lat) / 2,
        (origin.lng + closest.latlng.lng) / 2
    );
    L.circleMarker(midLatLng, { radius: 0, opacity: 0, fillOpacity: 0 })
        .bindTooltip(`Terdekat: ${formatDistance(closest.distance)}`, {
            permanent: true,
            direction: "center",
            className: "distance-label-tooltip"
        })
        .addTo(nearestLayerGroup);

    state.lastNearestSummary = {
        originLabel,
        targetCategory,
        closestName: closest.feature.properties.NAMA_OBJ,
        closestDistance: closest.distance,
        driveMinutes: driveMin
    };

    const resultBox = document.getElementById("nearest-result");
    const summaryEl = document.getElementById("nearest-summary");
    const listEl = document.getElementById("nearest-list");
    const clearBtn = document.getElementById("nearest-clear-btn");

    if (summaryEl) {
        summaryEl.innerHTML = `
            <strong>Terdekat dari ${escapeHtml(originLabel)}:</strong><br>
            #1 <strong>${formatValue(closest.feature.properties.NAMA_OBJ)}</strong> (${formatDistance(closest.distance)}, &plusmn;${driveMin} mnt)
        `;
    }

    if (listEl) {
        listEl.innerHTML = "";
        topFive.forEach((item, idx) => {
            const p = item.feature.properties || {};
            const dotClass =
                p.KATEGORI === "Sekolah"
                    ? "dot-sekolah"
                    : p.KATEGORI === "Pariwisata"
                        ? "dot-pariwisata"
                        : "";
            const routeUrl = buildGoogleMapsRouteUrl(item.latlng.lat, item.latlng.lng);

            const li = document.createElement("li");
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "search-result-btn";
            btn.innerHTML = `
                <span class="filter-dot ${dotClass}" aria-hidden="true"></span>
                <span class="nearest-item-wrap">
                    <span class="search-result-text">
                        <span class="search-result-name">#${idx + 1} ${formatValue(p.NAMA_OBJ)}</span>
                        <span class="search-result-meta">${formatDistance(item.distance)} &bull; ${formatValue(p.SUB_KAT)}</span>
                    </span>
                    <a href="${routeUrl}" target="_blank" rel="noopener noreferrer" class="mini-route-link" title="Buka rute di Google Maps">Rute</a>
                </span>
            `;

            const routeLink = btn.querySelector(".mini-route-link");
            if (routeLink) {
                routeLink.addEventListener("click", function (ev) {
                    ev.stopPropagation();
                });
            }

            btn.addEventListener("click", function () {
                const matchedEntry = state.renderedEntries.find(
                    entry => entry.feature.properties && entry.feature.properties.ID === p.ID
                );
                if (matchedEntry) {
                    focusObjectOnMap(matchedEntry);
                } else {
                    openStandaloneFeaturePopup(item.feature, item.latlng);
                }
            });

            li.appendChild(btn);
            listEl.appendChild(li);
        });
        listEl.hidden = false;
    }

    if (resultBox) resultBox.hidden = false;
    if (clearBtn) clearBtn.hidden = false;

    const lineBounds = line.getBounds();
    if (lineBounds.isValid()) {
        map.fitBounds(lineBounds, { padding: [60, 60], maxZoom: 15, animate: true });
    }
}

/**
 * Menghapus hasil Analisis Jarak Terdekat dari peta dan panel.
 */
export function clearNearestAnalysis() {
    nearestLayerGroup.clearLayers();
    state.lastNearestSummary = null;

    const resultBox = document.getElementById("nearest-result");
    const clearBtn = document.getElementById("nearest-clear-btn");
    const objSelect = document.getElementById("nearest-object-select");

    if (resultBox) resultBox.hidden = true;
    if (clearBtn) clearBtn.hidden = true;
    if (objSelect) objSelect.value = "";
}

/**
 * Menghapus hasil pengukuran jarak dari peta dan panel.
 */
export function clearDistanceAnalysis() {
    distanceLayerGroup.clearLayers();
    state.measureTempPointA = null;
    state.lastDistanceSummary = null;

    const resultBox = document.getElementById("distance-result");
    const clearBtn = document.getElementById("distance-clear-btn");
    const fromSelect = document.getElementById("distance-from-select");
    const toSelect = document.getElementById("distance-to-select");

    if (resultBox) resultBox.hidden = true;
    if (clearBtn) clearBtn.hidden = true;
    if (fromSelect) fromSelect.value = "";
    if (toSelect) toSelect.value = "";
}

/**
 * Menginisialisasi seluruh kontrol pada panel Analisis Spasial GIS.
 */
export function initSpatialAnalysisTools() {
    const bufferObjSelect = document.getElementById("buffer-object-select");
    const bufferPickBtn = document.getElementById("buffer-pick-btn");
    const bufferClearBtn = document.getElementById("buffer-clear-btn");
    const radiusRange = document.getElementById("buffer-radius-range");
    const presetChips = document.querySelectorAll(".preset-chip");

    const measurePickBtn = document.getElementById("measure-pick-btn");
    const nearestCatSelect = document.getElementById("nearest-category-select");
    const nearestObjSelect = document.getElementById("nearest-object-select");
    const nearestPickBtn = document.getElementById("nearest-pick-btn");
    const nearestGpsBtn = document.getElementById("nearest-gps-btn");
    const nearestClearBtn = document.getElementById("nearest-clear-btn");
    const distanceFromSelect = document.getElementById("distance-from-select");
    const distanceToSelect = document.getElementById("distance-to-select");
    const distanceCalcBtn = document.getElementById("distance-calc-btn");
    const distanceClearBtn = document.getElementById("distance-clear-btn");
    const bannerCancelBtn = document.getElementById("analysis-mode-cancel");

    const runDebouncedBufferUpdate = debounce(function (radiusVal) {
        if (state.currentBufferCenter) {
            runBufferAnalysis(
                state.currentBufferCenter.latlng,
                state.currentBufferCenter.label,
                radiusVal
            );
        }
    }, 140);

    function updateRadiusUI(radiusVal, immediate = false) {
        syncBufferRadiusUI(radiusVal);
        if (state.currentBufferCenter) {
            if (immediate) {
                runBufferAnalysis(
                    state.currentBufferCenter.latlng,
                    state.currentBufferCenter.label,
                    state.currentBufferRadius
                );
            } else {
                runDebouncedBufferUpdate(state.currentBufferRadius);
            }
        }
    }

    if (radiusRange) {
        radiusRange.addEventListener("input", function () {
            updateRadiusUI(this.value, false);
        });
    }

    presetChips.forEach(chip => {
        chip.addEventListener("click", function () {
            updateRadiusUI(this.getAttribute("data-radius"), true);
        });
    });

    if (bufferObjSelect) {
        bufferObjSelect.addEventListener("change", function () {
            const feature = findFeatureById(this.value);
            if (!feature) return;
            setAnalysisMapTool(null);
            const coords = feature.geometry.coordinates;
            runBufferAnalysis(
                L.latLng(coords[1], coords[0]),
                feature.properties.NAMA_OBJ || "Objek Terpilih",
                state.currentBufferRadius
            );
        });
    }

    if (bufferPickBtn) {
        bufferPickBtn.addEventListener("click", function () {
            setAnalysisMapTool(state.activeMapTool === "buffer" ? null : "buffer");
        });
    }

    if (bufferClearBtn) {
        bufferClearBtn.addEventListener("click", function () {
            setAnalysisMapTool(null);
            clearBufferAnalysis();
        });
    }

    if (measurePickBtn) {
        measurePickBtn.addEventListener("click", function () {
            setAnalysisMapTool(state.activeMapTool === "measure" ? null : "measure");
        });
    }

    if (nearestObjSelect) {
        nearestObjSelect.addEventListener("change", function () {
            const feature = findFeatureById(this.value);
            if (!feature) return;
            setAnalysisMapTool(null);
            const coords = feature.geometry.coordinates;
            const targetCat = nearestCatSelect ? nearestCatSelect.value : "Semua";
            runNearestAnalysis(
                L.latLng(coords[1], coords[0]),
                feature.properties.NAMA_OBJ || "Objek Terpilih",
                targetCat,
                feature.properties.ID
            );
        });
    }

    if (nearestCatSelect) {
        nearestCatSelect.addEventListener("change", function () {
            if (nearestObjSelect && nearestObjSelect.value) {
                nearestObjSelect.dispatchEvent(new Event("change"));
            }
        });
    }

    if (nearestPickBtn) {
        nearestPickBtn.addEventListener("click", function () {
            setAnalysisMapTool(state.activeMapTool === "nearest" ? null : "nearest");
        });
    }

    if (nearestGpsBtn) {
        nearestGpsBtn.addEventListener("click", function () {
            const targetCat = nearestCatSelect ? nearestCatSelect.value : "Semua";
            if (state.lastUserLocation) {
                if (nearestObjSelect) nearestObjSelect.value = "";
                runNearestAnalysis(state.lastUserLocation, "Lokasi Saya (GPS)", targetCat);
                return;
            }
            if (!navigator.geolocation) {
                showToast("Browser tidak mendukung Geolocation.");
                return;
            }
            showToast("Mendeteksi lokasi Anda untuk mencari objek terdekat...");
            navigator.geolocation.getCurrentPosition(
                function (pos) {
                    state.lastUserLocation = L.latLng(pos.coords.latitude, pos.coords.longitude);
                    if (nearestObjSelect) nearestObjSelect.value = "";
                    runNearestAnalysis(state.lastUserLocation, "Lokasi Saya (GPS)", targetCat);
                },
                function () {
                    showToast("Gagal mendeteksi lokasi GPS. Coba pilih titik langsung di peta.");
                },
                { enableHighAccuracy: true, timeout: 10000 }
            );
        });
    }

    if (nearestClearBtn) {
        nearestClearBtn.addEventListener("click", function () {
            setAnalysisMapTool(null);
            clearNearestAnalysis();
        });
    }

    if (distanceCalcBtn) {
        distanceCalcBtn.addEventListener("click", function () {
            const fromFeature = findFeatureById(distanceFromSelect ? distanceFromSelect.value : "");
            const toFeature = findFeatureById(distanceToSelect ? distanceToSelect.value : "");
            if (!fromFeature || !toFeature) {
                const resultBox = document.getElementById("distance-result");
                const summaryEl = document.getElementById("distance-summary");
                if (summaryEl) {
                    summaryEl.textContent = "Silakan pilih Objek Asal (A) dan Objek Tujuan (B) terlebih dahulu.";
                }
                if (resultBox) resultBox.hidden = false;
                return;
            }
            setAnalysisMapTool(null);
            runDistanceAnalysis(
                {
                    latlng: L.latLng(fromFeature.geometry.coordinates[1], fromFeature.geometry.coordinates[0]),
                    label: fromFeature.properties.NAMA_OBJ
                },
                {
                    latlng: L.latLng(toFeature.geometry.coordinates[1], toFeature.geometry.coordinates[0]),
                    label: toFeature.properties.NAMA_OBJ
                }
            );
        });
    }

    if (distanceClearBtn) {
        distanceClearBtn.addEventListener("click", function () {
            setAnalysisMapTool(null);
            clearDistanceAnalysis();
        });
    }

    if (bannerCancelBtn) {
        bannerCancelBtn.addEventListener("click", function () {
            setAnalysisMapTool(null);
        });
    }

    map.on("click", function (event) {
        if (state.activeMapTool === "buffer") {
            if (bufferObjSelect) bufferObjSelect.value = "";
            runBufferAnalysis(
                event.latlng,
                `Titik Peta (${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)})`,
                state.currentBufferRadius
            );
            setAnalysisMapTool(null);
            return;
        }

        if (state.activeMapTool === "nearest") {
            if (nearestObjSelect) nearestObjSelect.value = "";
            const targetCat = nearestCatSelect ? nearestCatSelect.value : "Semua";
            runNearestAnalysis(
                event.latlng,
                `Titik Peta (${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)})`,
                targetCat
            );
            setAnalysisMapTool(null);
            return;
        }

        if (state.activeMapTool === "measure") {
            if (!state.measureTempPointA) {
                state.measureTempPointA = {
                    latlng: event.latlng,
                    label: `Titik A (${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)})`
                };
                if (!map.hasLayer(analysisLayerGroup)) {
                    analysisLayerGroup.addTo(map);
                }
                distanceLayerGroup.clearLayers();
                L.marker(event.latlng, {
                    icon: L.divIcon({
                        className: "custom-point-marker",
                        html: `<div class="analysis-pin analysis-pin-distance">A</div>`,
                        iconSize: [24, 24],
                        iconAnchor: [12, 12]
                    })
                }).addTo(distanceLayerGroup);

                const bannerText = document.getElementById("analysis-mode-text");
                if (bannerText) {
                    bannerText.textContent = "Titik A dipilih. Sekarang klik Titik B (tujuan) pada peta...";
                }
            } else {
                const pointB = {
                    latlng: event.latlng,
                    label: `Titik B (${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)})`
                };
                if (distanceFromSelect) distanceFromSelect.value = "";
                if (distanceToSelect) distanceToSelect.value = "";
                runDistanceAnalysis(state.measureTempPointA, pointB);
                setAnalysisMapTool(null);
            }
        }
    });
}
