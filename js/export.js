/**
 * Modul Export Laporan & Data:
 * - Export Data Terfilter ke CSV (UTF-8 BOM, siap buka di Microsoft Excel)
 * - Export Hasil Analisis Buffer ke CSV
 * - Export Peta & Laporan WebGIS Lengkap ke PDF (html2canvas + jsPDF + AutoTable)
 */

import {
    state,
    appHooks,
    formatDistance,
    showToast
} from "./config.js";
import { map, closeObjectDetailPanel } from "./map.js";

/**
 * Mengembalikan deskripsi ringkas filter aktif untuk laporan PDF / tabel.
 */
export function getActiveFilterDescription() {
    const parts = [];
    if (state.currentFilter !== "Semua") parts.push(`Kategori: ${state.currentFilter}`);
    if (state.currentSubCategory !== "Semua") parts.push(`Subkategori: ${state.currentSubCategory}`);
    if (state.currentKecamatan !== "Semua") parts.push(`Kecamatan: ${state.currentKecamatan}`);
    if (state.currentSearchQuery.trim() !== "") parts.push(`Kata kunci: "${state.currentSearchQuery.trim()}"`);
    return parts.length > 0 ? parts.join(" | ") : "Semua data (tanpa filter)";
}

/**
 * Mengamankan nilai sel CSV agar kompatibel dengan Microsoft Excel.
 */
function escapeCsvCell(value) {
    const str = value === null || value === undefined ? "" : String(value);
    if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

/**
 * Memicu unduhan file Blob di browser.
 */
function triggerBlobDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Format cap tanggal file unduhan (YYYYMMDD).
 */
function getExportDateStamp() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}${m}${d}`;
}

/**
 * Mengekspor seluruh objek terfilter ke file CSV (UTF-8 BOM).
 */
export function exportFilteredDataToCSV() {
    const features = state.renderedEntries.map(entry => entry.feature);
    if (features.length === 0) {
        showToast("Tidak ada data untuk diekspor ke CSV.");
        return;
    }

    const headers = [
        "No",
        "ID",
        "Nama Objek",
        "Kategori",
        "Subkategori",
        "Alamat",
        "Desa/Kelurahan",
        "Kecamatan",
        "Kabupaten/Kota",
        "Latitude",
        "Longitude",
        "Sumber",
        "Tahun"
    ];

    const rows = features.map((feature, index) => {
        const p = feature.properties || {};
        const coords = (feature.geometry && feature.geometry.coordinates) || [];
        return [
            index + 1,
            p.ID || "",
            p.NAMA_OBJ || "",
            p.KATEGORI || "",
            p.SUB_KAT || "",
            p.ALAMAT || "",
            p.DESA_KEL || "",
            p.KECAMATAN || "",
            p.KABUPATEN_ || p.KABUPATEN || "",
            coords[1] !== undefined ? coords[1] : p.LATITUDE || "",
            coords[0] !== undefined ? coords[0] : p.LONGITUDE || "",
            p.SUMBER || "",
            p.TAHUN || ""
        ]
            .map(escapeCsvCell)
            .join(",");
    });

    const csvContent = "\uFEFF" + [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");
    const filename = `Data_WebGIS_Kota_Bitung_${getExportDateStamp()}.csv`;
    triggerBlobDownload(csvContent, filename, "text/csv;charset=utf-8;");
    showToast(`File CSV berhasil diunduh (${features.length} objek).`);
}

/**
 * Mengekspor hasil Analisis Buffer aktif ke file CSV.
 */
export function exportBufferResultToCSV() {
    if (!state.lastBufferSummary || state.lastBufferSummary.items.length === 0) {
        showToast("Belum ada hasil analisis buffer untuk diekspor.");
        return;
    }

    const headers = [
        "No",
        "Nama Objek",
        "Kategori",
        "Subkategori",
        "Kecamatan",
        "Jarak (m)",
        "Jarak (km)",
        "Pusat Buffer",
        "Radius Buffer (m)"
    ];

    const rows = state.lastBufferSummary.items.map((item, index) =>
        [
            index + 1,
            item.nama || "",
            item.kategori || "",
            item.subkategori || "",
            item.kecamatan || "",
            Math.round(item.distance),
            (item.distance / 1000).toFixed(3),
            state.lastBufferSummary.centerLabel,
            state.lastBufferSummary.radiusMeters
        ]
            .map(escapeCsvCell)
            .join(",")
    );

    const csvContent = "\uFEFF" + [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");
    const filename = `Hasil_Buffer_Kota_Bitung_${getExportDateStamp()}.csv`;
    triggerBlobDownload(csvContent, filename, "text/csv;charset=utf-8;");
    showToast(`Hasil buffer CSV berhasil diunduh (${state.lastBufferSummary.items.length} objek).`);
}

/**
 * Mengekspor Laporan & Peta WebGIS lengkap ke file PDF.
 */
export async function exportReportToPDF() {
    const features = state.renderedEntries.map(entry => entry.feature);
    if (features.length === 0) {
        showToast("Tidak ada data untuk dicetak ke laporan PDF.");
        return;
    }

    if (!window.jspdf || typeof window.jspdf.jsPDF !== "function") {
        showToast("Pustaka PDF tidak tersedia offline; membuka dialog cetak browser...");
        window.print();
        return;
    }

    showToast("Menyiapkan tangkapan peta & laporan PDF...");

    let mapImageDataUrl = null;
    let capturedAspect = 0.56;
    const mapEl = document.getElementById("map");
    const previousView = state.currentMainView;
    const neededTempMapView = previousView !== "peta" && previousView !== "analisis";

    closeObjectDetailPanel();
    const drawer = document.getElementById("location-list-drawer");
    const wasDrawerOpen = drawer ? !drawer.hidden : false;
    if (drawer) drawer.hidden = true;

    if (mapEl && typeof window.html2canvas === "function") {
        try {
            if (neededTempMapView) {
                appHooks.switchMainView("peta");
                await new Promise(resolve => setTimeout(resolve, 750));
                map.invalidateSize();
                await new Promise(resolve => setTimeout(resolve, 200));
            }
            if (mapEl.offsetWidth > 0 && mapEl.offsetHeight > 0) {
                capturedAspect = mapEl.clientHeight / mapEl.clientWidth;
                const canvas = await window.html2canvas(mapEl, {
                    useCORS: true,
                    allowTaint: false,
                    scale: 1.4,
                    logging: false,
                    ignoreElements: el =>
                        el.classList &&
                        (el.classList.contains("leaflet-control-zoom") ||
                            el.classList.contains("leaflet-control-layers") ||
                            el.classList.contains("leaflet-tooltip") ||
                            el.classList.contains("leaflet-tooltip-pane") ||
                            el.classList.contains("map-floating-tools") ||
                            el.classList.contains("basemap-quick-switcher") ||
                            el.classList.contains("map-coords") ||
                            el.classList.contains("analysis-mode-banner"))
                });
                mapImageDataUrl = canvas.toDataURL("image/jpeg", 0.85);
            }
        } catch (err) {
            console.warn("Tangkapan peta dilewati karena pembatasan CORS tile:", err);
            mapImageDataUrl = null;
        } finally {
            if (neededTempMapView) {
                appHooks.switchMainView(previousView);
            } else if (drawer && wasDrawerOpen) {
                drawer.hidden = false;
            }
        }
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const marginX = 14;
    let cursorY = 16;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text("Laporan & Peta WebGIS Sekolah dan Pariwisata Kota Bitung", marginX, cursorY);
    cursorY += 6;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    const tanggalStr = new Date().toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric"
    });
    doc.text(`Wilayah: Kota Bitung, Sulawesi Utara  |  Tanggal Cetak: ${tanggalStr}`, marginX, cursorY);
    cursorY += 5;

    const filterLine = doc.splitTextToSize(`Filter Aktif: ${getActiveFilterDescription()}`, pageWidth - marginX * 2);
    doc.text(filterLine, marginX, cursorY);
    cursorY += filterLine.length * 4.5 + 2;

    doc.setDrawColor(203, 213, 225);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    cursorY += 5;

    if (mapImageDataUrl) {
        const contentW = pageWidth - marginX * 2;
        const imgH = Math.min(82, Math.max(54, contentW * capturedAspect));
        doc.addImage(mapImageDataUrl, "JPEG", marginX, cursorY, contentW, imgH);
        doc.setDrawColor(148, 163, 184);
        doc.rect(marginX, cursorY, contentW, imgH);
        cursorY += imgH + 4;
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text("Tampilan Peta Interaktif Kota Bitung (sesuai filter, tematik, dan lapisan aktif)", marginX, cursorY);
        cursorY += 6;
    }

    const total = features.length;
    const sekolahCount = features.filter(f => f.properties && f.properties.KATEGORI === "Sekolah").length;
    const wisataCount = features.filter(f => f.properties && f.properties.KATEGORI === "Pariwisata").length;

    const kecSummaryMap = new Map();
    features.forEach(f => {
        const p = f.properties || {};
        const k = p.KECAMATAN ? String(p.KECAMATAN).trim() : "Tidak diketahui";
        if (!kecSummaryMap.has(k)) {
            kecSummaryMap.set(k, { sekolah: 0, pariwisata: 0, total: 0 });
        }
        const entry = kecSummaryMap.get(k);
        if (p.KATEGORI === "Sekolah") entry.sekolah += 1;
        if (p.KATEGORI === "Pariwisata") entry.pariwisata += 1;
        entry.total += 1;
    });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("1. Ringkasan Statistik", marginX, cursorY);
    cursorY += 5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(
        `Total Objek: ${total}  |  Sekolah: ${sekolahCount} (${((sekolahCount / total) * 100).toFixed(1)}%)  |  Pariwisata: ${wisataCount} (${((wisataCount / total) * 100).toFixed(1)}%)  |  Kecamatan Tercakup: ${kecSummaryMap.size}`,
        marginX,
        cursorY
    );
    cursorY += 4;

    const kecRows = Array.from(kecSummaryMap.entries())
        .sort((a, b) => b[1].total - a[1].total)
        .map(([kecName, s], idx) => [idx + 1, kecName, s.sekolah, s.pariwisata, s.total]);

    if (typeof doc.autoTable === "function") {
        doc.autoTable({
            startY: cursorY,
            head: [["No", "Kecamatan", "Sekolah", "Pariwisata", "Total"]],
            body: kecRows,
            theme: "grid",
            styles: { fontSize: 8.5, cellPadding: 2.2, textColor: [15, 23, 42] },
            headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: "bold" },
            margin: { left: marginX, right: marginX }
        });
        cursorY = doc.lastAutoTable.finalY + 7;
    }

    if (state.lastBufferSummary || state.lastDistanceSummary || state.lastNearestSummary) {
        if (cursorY > 245) {
            doc.addPage();
            cursorY = 16;
        }
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text("2. Hasil Analisis Spasial Aktif", marginX, cursorY);
        cursorY += 5;

        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);

        if (state.lastBufferSummary) {
            const b = state.lastBufferSummary;
            const bufText = `Analisis Buffer: Pusat "${b.centerLabel}" (${b.lat.toFixed(5)}, ${b.lng.toFixed(5)}), Radius ${formatDistance(b.radiusMeters)} -> Ditemukan ${b.total} objek (${b.sekolah} Sekolah, ${b.pariwisata} Pariwisata).`;
            const bufLines = doc.splitTextToSize(bufText, pageWidth - marginX * 2);
            doc.text(bufLines, marginX, cursorY);
            cursorY += bufLines.length * 4.5 + 2;
        }

        if (state.lastNearestSummary) {
            const n = state.lastNearestSummary;
            const nearText = `Analisis Jarak Terdekat (${n.targetCategory}): Dari "${n.originLabel}", objek terdekat adalah "${n.closestName}" (${formatDistance(n.closestDistance)}, estimasi ~${n.driveMinutes} menit).`;
            const nearLines = doc.splitTextToSize(nearText, pageWidth - marginX * 2);
            doc.text(nearLines, marginX, cursorY);
            cursorY += nearLines.length * 4.5 + 2;
        }

        if (state.lastDistanceSummary) {
            const d = state.lastDistanceSummary;
            const distText = `Analisis Jarak: Dari "${d.fromLabel}" ke "${d.toLabel}" = ${formatDistance(d.distanceMeters)} (${Math.round(d.distanceMeters)} m), estimasi ~${d.driveMinutes} menit berkendara / ~${d.walkMinutes} menit jalan kaki.`;
            const distLines = doc.splitTextToSize(distText, pageWidth - marginX * 2);
            doc.text(distLines, marginX, cursorY);
            cursorY += distLines.length * 4.5 + 3;
        }
    }

    if (cursorY > 240) {
        doc.addPage();
        cursorY = 16;
    }
    const tableSectionNo =
        state.lastBufferSummary || state.lastDistanceSummary || state.lastNearestSummary ? "3" : "2";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`${tableSectionNo}. Daftar Objek (${total} Objek)`, marginX, cursorY);
    cursorY += 4;

    const objectRows = features.map((f, idx) => {
        const p = f.properties || {};
        return [
            idx + 1,
            p.NAMA_OBJ || "-",
            p.KATEGORI || "-",
            p.SUB_KAT || "-",
            p.KECAMATAN || "-",
            p.ALAMAT || "-"
        ];
    });

    if (typeof doc.autoTable === "function") {
        doc.autoTable({
            startY: cursorY,
            head: [["No", "Nama Objek", "Kategori", "Subkategori", "Kecamatan", "Alamat"]],
            body: objectRows,
            theme: "grid",
            styles: { fontSize: 7.5, cellPadding: 2, textColor: [15, 23, 42], overflow: "linebreak" },
            headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: "bold" },
            columnStyles: {
                0: { cellWidth: 9 },
                1: { cellWidth: 38 },
                2: { cellWidth: 19 },
                3: { cellWidth: 23 },
                4: { cellWidth: 24 },
                5: { cellWidth: "auto" }
            },
            margin: { left: marginX, right: marginX }
        });
    }

    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i += 1) {
        doc.setPage(i);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(
            `Kelompok 5 - WebGIS Kota Bitung  |  Halaman ${i} dari ${pageCount}`,
            pageWidth / 2,
            doc.internal.pageSize.getHeight() - 8,
            { align: "center" }
        );
    }

    const filename = `Laporan_WebGIS_Kota_Bitung_${getExportDateStamp()}.pdf`;
    doc.save(filename);
    showToast(`Laporan PDF berhasil diunduh (${total} objek).`);
}

/**
 * Menginisialisasi tombol-tombol Export Laporan (PDF, CSV Data, CSV Buffer).
 */
export function initExportTools() {
    const headerPdfBtn = document.getElementById("header-export-pdf-btn");
    const statsPdfBtn = document.getElementById("export-pdf-btn");
    const statsCsvBtn = document.getElementById("export-csv-btn");
    const bufferCsvBtn = document.getElementById("export-buffer-csv-btn");

    if (headerPdfBtn) headerPdfBtn.addEventListener("click", exportReportToPDF);
    if (statsPdfBtn) statsPdfBtn.addEventListener("click", exportReportToPDF);
    if (statsCsvBtn) statsCsvBtn.addEventListener("click", exportFilteredDataToCSV);
    if (bufferCsvBtn) bufferCsvBtn.addEventListener("click", exportBufferResultToCSV);
}
