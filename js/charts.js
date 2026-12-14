/**
 * Modul Dashboard Statistik (KPI Interaktif, 3 Grafik Chart.js dengan lazy-render,
 * sinkronisasi Dark Mode, dan Ranking Kecamatan #1-#8).
 */

import {
    COLORS,
    state,
    appHooks,
    getSubCategoryStyle,
    escapeHtml,
    showToast
} from "./config.js";

/**
 * Mengubah ukuran ulang grafik Chart.js saat halaman Statistik terlihat.
 */
export function resizeDashboardCharts() {
    Object.values(state.dashboardCharts).forEach(chart => {
        if (chart) {
            chart.resize();
        }
    });
}

/**
 * Memperbarui KPI, Ranking Kecamatan, dan 3 grafik interaktif berdasarkan fitur terfilter.
 */
export function updateDashboardStatistics(features) {
    const list = Array.isArray(features) ? features : [];
    const total = list.length;

    let sekolahCount = 0;
    let pariwisataCount = 0;
    const kecMap = new Map();
    const subMap = new Map();

    list.forEach(feature => {
        const p = feature.properties || {};
        const kategori = p.KATEGORI || "Lainnya";
        const kecamatan = p.KECAMATAN ? String(p.KECAMATAN).trim() : "Tidak diketahui";
        const subkat = p.SUB_KAT ? String(p.SUB_KAT).trim() : "Lainnya";

        if (kategori === "Sekolah") {
            sekolahCount += 1;
        } else if (kategori === "Pariwisata") {
            pariwisataCount += 1;
        }

        if (!kecMap.has(kecamatan)) {
            kecMap.set(kecamatan, { sekolah: 0, pariwisata: 0, total: 0 });
        }
        const kecEntry = kecMap.get(kecamatan);
        if (kategori === "Sekolah") kecEntry.sekolah += 1;
        if (kategori === "Pariwisata") kecEntry.pariwisata += 1;
        kecEntry.total += 1;

        if (!subMap.has(subkat)) {
            subMap.set(subkat, { count: 0, kategori });
        }
        subMap.get(subkat).count += 1;
    });

    const scopeBanner = document.getElementById("stats-scope-banner");
    if (scopeBanner) {
        const parts = [];
        if (state.currentFilter !== "Semua") parts.push(`Kategori: ${state.currentFilter}`);
        if (state.currentSubCategory !== "Semua") parts.push(`Subkategori: ${state.currentSubCategory}`);
        if (state.currentKecamatan !== "Semua") parts.push(`Kec. ${state.currentKecamatan}`);
        if (state.currentSearchQuery.trim() !== "") parts.push(`Cari: "${state.currentSearchQuery.trim()}"`);

        scopeBanner.textContent =
            parts.length > 0
                ? `Statistik terfilter (${parts.join(" • ")})`
                : "Menampilkan statistik seluruh dataset Kota Bitung";
    }

    const pctSekolah = total > 0 ? ((sekolahCount / total) * 100).toFixed(1) : "0.0";
    const pctPariwisata = total > 0 ? ((pariwisataCount / total) * 100).toFixed(1) : "0.0";

    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    setVal("kpi-total", total);
    setVal("kpi-kecamatan", kecMap.size);
    setVal("kpi-pct-sekolah", `${pctSekolah}%`);
    setVal("kpi-pct-pariwisata", `${pctPariwisata}%`);

    renderKecamatanRanking(kecMap);

    const chartPayload = { total, sekolahCount, pariwisataCount, kecMap, subMap };
    state.latestChartPayload = chartPayload;
    if (!state.isStatsTabVisible) {
        state.pendingChartData = chartPayload;
        return;
    }

    state.pendingChartData = null;
    renderDashboardCharts(chartPayload);
}

/**
 * Merender daftar Ranking Kecamatan (#1 - #8) yang dapat diklik untuk memfilter peta.
 */
function renderKecamatanRanking(kecMap) {
    const listEl = document.getElementById("kecamatan-ranking-list");
    if (!listEl) return;

    const sorted = Array.from(kecMap.entries()).sort((a, b) => b[1].total - a[1].total);
    listEl.innerHTML = "";

    if (sorted.length === 0) {
        listEl.innerHTML = `<li class="search-empty">Tidak ada data kecamatan untuk ditampilkan.</li>`;
        return;
    }

    const maxTotal = sorted[0][1].total || 1;

    sorted.forEach(([kecName, stat], index) => {
        const rank = index + 1;
        const rankClass = rank <= 3 ? `rank-${rank}` : "";
        const sekolahPct = (stat.sekolah / maxTotal) * 100;
        const wisataPct = (stat.pariwisata / maxTotal) * 100;

        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ranking-item-btn";
        btn.title = `Klik untuk memfilter Kecamatan ${kecName}`;
        btn.innerHTML = `
            <div class="ranking-row-top">
                <span class="ranking-left">
                    <span class="ranking-badge ${rankClass}">#${rank}</span>
                    <span class="ranking-name">Kec. ${escapeHtml(kecName)}</span>
                </span>
                <span class="ranking-counts">${stat.total} (${stat.sekolah}S / ${stat.pariwisata}W)</span>
            </div>
            <div class="ranking-bar-track" aria-hidden="true">
                <div class="ranking-bar-sekolah" style="width:${sekolahPct.toFixed(1)}%;"></div>
                <div class="ranking-bar-pariwisata" style="width:${wisataPct.toFixed(1)}%;"></div>
            </div>
        `;

        btn.addEventListener("click", function () {
            const kecSelect = document.getElementById("filter-kecamatan");
            if (kecSelect) {
                kecSelect.value = kecName;
                appHooks.switchMainView("peta", { skipInitialFitBounds: true });
                kecSelect.dispatchEvent(new Event("change"));
                showToast(`Filter Kecamatan ${kecName} aktif (${stat.total} objek).`);
            }
        });

        li.appendChild(btn);
        listEl.appendChild(li);
    });
}

/**
 * Merender 3 grafik Chart.js (Donut Kategori, Bar Kecamatan, Bar Subkategori).
 */
export function renderDashboardCharts(payload) {
    if (typeof Chart !== "function" || !payload) {
        return;
    }

    const { sekolahCount, pariwisataCount, kecMap, subMap } = payload;
    const commonFont = { family: "'Plus Jakarta Sans', 'Segoe UI', sans-serif" };
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const chartTextColor = isDark ? "#cbd5e1" : "#334155";
    const chartGridColor = isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(15, 23, 42, 0.08)";
    const chartBorderColor = isDark ? "#111827" : "#ffffff";

    // 1. Grafik Donut: Proporsi Sekolah vs Pariwisata
    const catCanvas = document.getElementById("chart-category");
    if (catCanvas) {
        if (state.dashboardCharts.category) {
            state.dashboardCharts.category.destroy();
        }
        state.dashboardCharts.category = new Chart(catCanvas, {
            type: "doughnut",
            data: {
                labels: ["Sekolah", "Pariwisata"],
                datasets: [
                    {
                        data: [sekolahCount, pariwisataCount],
                        backgroundColor: [COLORS.sekolah, COLORS.pariwisata],
                        borderColor: chartBorderColor,
                        borderWidth: 2,
                        hoverOffset: 6
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "60%",
                plugins: {
                    legend: {
                        position: "bottom",
                        labels: {
                            boxWidth: 12,
                            padding: 12,
                            color: chartTextColor,
                            font: { ...commonFont, size: 11, weight: "600" }
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function (ctx) {
                                const val = ctx.parsed || 0;
                                const sum = sekolahCount + pariwisataCount;
                                const pct = sum > 0 ? ((val / sum) * 100).toFixed(1) : "0.0";
                                return ` ${ctx.label}: ${val} objek (${pct}%)`;
                            }
                        }
                    }
                }
            }
        });
    }

    // 2. Grafik Batang Bertumpuk Horizontal: Sebaran per Kecamatan
    const kecCanvas = document.getElementById("chart-kecamatan");
    if (kecCanvas) {
        const sortedKec = Array.from(kecMap.entries()).sort((a, b) => b[1].total - a[1].total);
        const kecLabels = sortedKec.map(item => item[0]);
        const kecSekolah = sortedKec.map(item => item[1].sekolah);
        const kecWisata = sortedKec.map(item => item[1].pariwisata);

        if (state.dashboardCharts.kecamatan) {
            state.dashboardCharts.kecamatan.destroy();
        }
        state.dashboardCharts.kecamatan = new Chart(kecCanvas, {
            type: "bar",
            data: {
                labels: kecLabels,
                datasets: [
                    {
                        label: "Sekolah",
                        data: kecSekolah,
                        backgroundColor: COLORS.sekolah,
                        borderRadius: 4
                    },
                    {
                        label: "Pariwisata",
                        data: kecWisata,
                        backgroundColor: COLORS.pariwisata,
                        borderRadius: 4
                    }
                ]
            },
            options: {
                indexAxis: "y",
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: {
                        stacked: true,
                        beginAtZero: true,
                        ticks: { precision: 0, color: chartTextColor, font: { ...commonFont, size: 10 } },
                        grid: { color: chartGridColor }
                    },
                    y: {
                        stacked: true,
                        ticks: { color: chartTextColor, font: { ...commonFont, size: 10 } },
                        grid: { display: false }
                    }
                },
                plugins: {
                    legend: {
                        position: "bottom",
                        labels: {
                            boxWidth: 10,
                            padding: 10,
                            color: chartTextColor,
                            font: { ...commonFont, size: 10 }
                        }
                    }
                }
            }
        });
    }

    // 3. Grafik Batang Horizontal: Rincian Subkategori
    const subCanvas = document.getElementById("chart-subkategori");
    if (subCanvas) {
        const sortedSub = Array.from(subMap.entries()).sort((a, b) => b[1].count - a[1].count);
        const subLabels = sortedSub.map(item => item[0]);
        const subValues = sortedSub.map(item => item[1].count);
        const subColors = sortedSub.map(item => getSubCategoryStyle(item[0], item[1].kategori).color);

        if (state.dashboardCharts.subkategori) {
            state.dashboardCharts.subkategori.destroy();
        }
        state.dashboardCharts.subkategori = new Chart(subCanvas, {
            type: "bar",
            data: {
                labels: subLabels,
                datasets: [
                    {
                        label: "Jumlah Objek",
                        data: subValues,
                        backgroundColor: subColors,
                        borderRadius: 4
                    }
                ]
            },
            options: {
                indexAxis: "y",
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: {
                        beginAtZero: true,
                        ticks: { precision: 0, color: chartTextColor, font: { ...commonFont, size: 10 } },
                        grid: { color: chartGridColor }
                    },
                    y: {
                        ticks: { color: chartTextColor, font: { ...commonFont, size: 10 } },
                        grid: { display: false }
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: function (ctx) {
                                return ` ${ctx.parsed.x} objek`;
                            }
                        }
                    }
                }
            }
        });
    }
}
