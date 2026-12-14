/**
 * Titik Masuk Utama (Entry Point) Aplikasi WebGIS Sekolah & Pariwisata Kota Bitung.
 * Mengoordinasikan seluruh modul (config, validator, map, filters, charts, analysis, export, ui)
 * serta memuat dan memvalidasi 3 dataset GeoJSON secara paralel.
 */

import { COLORS, state, appHooks, debounce } from "./config.js";
import {
    validatePointGeoJSON,
    validateBoundaryGeoJSON,
    validatePointsAgainstKecamatan
} from "./validator.js";
import {
    map,
    batasKabupatenGroup,
    schoolTourismGroup,
    setLoadingState,
    showMapError,
    addLegendControl,
    buildKecamatanStats,
    renderKecamatanThematicLayer,
    loadBoundaryLayer,
    initHeroBackgroundMap
} from "./map.js";
import {
    updateAdditionalInfo,
    populateSubCategoryOptions,
    populateKecamatanOptions,
    renderSchoolTourismLayer,
    initCategoryFilter,
    initObjectSearch,
    initInteractiveStatCards
} from "./filters.js";
import {
    updateDashboardStatistics,
    renderDashboardCharts,
    resizeDashboardCharts
} from "./charts.js";
import {
    populateAnalysisObjectSelects,
    syncBufferRadiusUI,
    runBufferAnalysis,
    runNearestAnalysis,
    initSpatialAnalysisTools
} from "./analysis.js";
import {
    getActiveFilterDescription,
    exportFilteredDataToCSV,
    exportBufferResultToCSV,
    exportReportToPDF,
    initExportTools
} from "./export.js";
import {
    switchMainView,
    renderDataTable,
    initPortalNavigation,
    initInteractiveMapPortalTools,
    initModernUIControls,
    initDetailPanelAndPrintTools,
    initDarkMode,
    initGeolocationControl,
    initFullscreenControl
} from "./ui.js";

// Daftarkan callback lintas modul (menjaga arsitektur bebas circular dependency)
appHooks.switchMainView = switchMainView;
appHooks.renderDashboardCharts = renderDashboardCharts;
appHooks.resizeDashboardCharts = resizeDashboardCharts;
appHooks.updateDashboardStatistics = updateDashboardStatistics;
appHooks.renderDataTable = renderDataTable;
appHooks.runBufferAnalysis = runBufferAnalysis;
appHooks.runNearestAnalysis = runNearestAnalysis;
appHooks.syncBufferRadiusUI = syncBufferRadiusUI;
appHooks.exportReportToPDF = exportReportToPDF;
appHooks.exportFilteredDataToCSV = exportFilteredDataToCSV;
appHooks.exportBufferResultToCSV = exportBufferResultToCSV;
appHooks.getActiveFilterDescription = getActiveFilterDescription;

// Inisialisasi seluruh kontrol antarmuka portal & peta
initHeroBackgroundMap();
initPortalNavigation();
initInteractiveMapPortalTools();
addLegendControl();
initCategoryFilter();
initObjectSearch();
initModernUIControls();
initInteractiveStatCards();
initDarkMode();
initGeolocationControl();
initFullscreenControl();
initSpatialAnalysisTools();
initDetailPanelAndPrintTools();
initExportTools();

// Penyesuaian ukuran peta & grafik saat jendela diubah ukurannya (debounced)
window.addEventListener(
    "resize",
    debounce(function () {
        map.invalidateSize();
        if (state.isStatsTabVisible) {
            resizeDashboardCharts();
        }
    }, 150)
);

// Memuat & memvalidasi seluruh file GeoJSON secara paralel
setLoadingState(true);

const fetchJson = (url, errMsg) =>
    fetch(url).then(response => {
        if (!response.ok) {
            throw new Error(errMsg);
        }
        return response.json();
    });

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

Promise.allSettled([
    fetchJson("data/sekolah_pariwisata.geojson", "Gagal memuat file GeoJSON sekolah dan pariwisata."),
    fetchJson("data/batas_kecamatan.geojson", "Gagal memuat Batas Kecamatan.")
])
    .then(([spResult, kecResult]) => {
        if (kecResult.status === "fulfilled") {
            const kecValidation = validateBoundaryGeoJSON(kecResult.value, "Batas Kecamatan");
            if (kecValidation.warnings.length > 0) {
                console.warn("[GeoJSON Validator]", kecValidation.warnings.join("; "));
            }
            state.rawKecamatanData = kecValidation.cleanData;
        } else {
            console.error(kecResult.reason);
        }

        if (spResult.status === "fulfilled") {
            const spValidation = validatePointGeoJSON(spResult.value);
            state.validationReport = spValidation;

            if (spValidation.warnings.length > 0) {
                console.warn("[GeoJSON Validator]", spValidation.warnings);
            } else {
                console.info(
                    `[GeoJSON Validator] Dataset valid: ${spValidation.validCount}/${spValidation.totalInput} objek terverifikasi.`
                );
            }

            const data = spValidation.cleanData;

            if (state.rawKecamatanData) {
                const spatialValidation = validatePointsAgainstKecamatan(
                    data,
                    state.rawKecamatanData
                );
                state.validationReport = {
                    ...spValidation,
                    spatial: spatialValidation
                };

                if (spatialValidation.mismatchCount > 0 || spatialValidation.outsideCount > 0) {
                    console.warn(
                        `[GeoJSON Spatial Validator] ${spatialValidation.matchedCount}/${spatialValidation.totalChecked} objek sesuai poligon kecamatan (${spatialValidation.mismatchCount} berbeda kecamatan, ${spatialValidation.outsideCount} di luar poligon daratan).`,
                        spatialValidation.warnings
                    );
                } else {
                    console.info(
                        `[GeoJSON Spatial Validator] Seluruh ${spatialValidation.matchedCount}/${spatialValidation.totalChecked} objek sesuai poligon batas kecamatan.`
                    );
                }
            }

            // Pre-index teks pencarian satu kali untuk performa filter instan
            data.features.forEach(feature => {
                const p = feature.properties || {};
                feature._searchIndex = [
                    p.NAMA_OBJ,
                    p.SUB_KAT,
                    p.ALAMAT,
                    p.DESA_KEL,
                    p.KECAMATAN
                ]
                    .filter(Boolean)
                    .join(" ")
                    .toLowerCase();
            });

            state.rawSchoolTourismData = data;
            buildKecamatanStats(data);
            renderKecamatanThematicLayer();
            updateAdditionalInfo(data);
            populateSubCategoryOptions("Semua");
            populateKecamatanOptions();
            populateAnalysisObjectSelects(data);
            renderSchoolTourismLayer(
                state.currentFilter,
                state.currentSearchQuery,
                state.currentSubCategory,
                state.currentKecamatan
            );

            const bounds = schoolTourismGroup.getBounds();
            if (bounds.isValid()) {
                state.initialBounds = bounds;
                map.fitBounds(bounds, { padding: [30, 30] });
            }
        } else {
            console.error(spResult.reason);
            const statusEl = document.getElementById("filter-status");
            if (statusEl) {
                statusEl.textContent = "Gagal memuat data GeoJSON.";
            }
            showMapError(
                "Data GeoJSON gagal dimuat. Pastikan aplikasi dijalankan melalui server lokal (seperti Live Server)."
            );
            if (state.rawKecamatanData) {
                renderKecamatanThematicLayer();
            }
        }
    })
    .finally(() => {
        setLoadingState(false);
    });
