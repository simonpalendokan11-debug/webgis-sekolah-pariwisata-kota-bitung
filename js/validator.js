/**
 * Modul Validasi Data GeoJSON untuk memastikan struktur FeatureCollection,
 * geometri, rentang koordinat, dan kelengkapan atribut aman sebelum dirender ke peta.
 */

import { BITUNG_BOUNDS } from "./config.js";

/**
 * Memvalidasi dataset titik Sekolah & Pariwisata (Point FeatureCollection).
 * Mengembalikan dataset bersih yang hanya memuat fitur valid serta laporan validasi.
 */
export function validatePointGeoJSON(rawData) {
    const warnings = [];

    if (!rawData || typeof rawData !== "object" || rawData.type !== "FeatureCollection") {
        return {
            isValid: false,
            cleanData: { type: "FeatureCollection", features: [] },
            totalInput: 0,
            validCount: 0,
            invalidCount: 0,
            warnings: ["Root GeoJSON bukan FeatureCollection yang valid."]
        };
    }

    const inputFeatures = Array.isArray(rawData.features) ? rawData.features : [];
    const validFeatures = [];
    const seenIds = new Set();
    let invalidCount = 0;

    inputFeatures.forEach((feature, idx) => {
        if (!feature || feature.type !== "Feature" || !feature.geometry) {
            invalidCount += 1;
            warnings.push(`Fitur #${idx + 1}: struktur Feature atau geometry tidak valid.`);
            return;
        }

        const { type, coordinates } = feature.geometry;
        if (type !== "Point" || !Array.isArray(coordinates) || coordinates.length < 2) {
            invalidCount += 1;
            warnings.push(`Fitur #${idx + 1}: tipe geometri bukan Point atau koordinat tidak lengkap.`);
            return;
        }

        const lng = Number(coordinates[0]);
        const lat = Number(coordinates[1]);

        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            invalidCount += 1;
            warnings.push(`Fitur #${idx + 1}: koordinat di luar rentang WGS84 (${lat}, ${lng}).`);
            return;
        }

        if (
            lat < BITUNG_BOUNDS.minLat ||
            lat > BITUNG_BOUNDS.maxLat ||
            lng < BITUNG_BOUNDS.minLng ||
            lng > BITUNG_BOUNDS.maxLng
        ) {
            warnings.push(
                `Fitur #${idx + 1} (${(feature.properties && feature.properties.NAMA_OBJ) || "Tanpa Nama"}): koordinat di luar rentang wilayah Kota Bitung.`
            );
        }

        const props = feature.properties && typeof feature.properties === "object" ? feature.properties : {};
        if (!props.NAMA_OBJ || String(props.NAMA_OBJ).trim() === "") {
            warnings.push(`Fitur #${idx + 1}: atribut NAMA_OBJ kosong.`);
        }
        if (!props.KATEGORI || (props.KATEGORI !== "Sekolah" && props.KATEGORI !== "Pariwisata")) {
            warnings.push(`Fitur #${idx + 1}: KATEGORI tidak standar (${props.KATEGORI || "kosong"}).`);
        }

        if (props.ID !== undefined && props.ID !== null && String(props.ID).trim() !== "") {
            const idStr = String(props.ID).trim();
            if (seenIds.has(idStr)) {
                warnings.push(`Fitur #${idx + 1}: ditemukan ID duplikat (${idStr}).`);
            }
            seenIds.add(idStr);
        }

        validFeatures.push(feature);
    });

    return {
        isValid: validFeatures.length > 0 && invalidCount === 0,
        cleanData: {
            ...rawData,
            type: "FeatureCollection",
            features: validFeatures
        },
        totalInput: inputFeatures.length,
        validCount: validFeatures.length,
        invalidCount,
        warnings
    };
}

/**
 * Memvalidasi dataset batas administrasi (Polygon / MultiPolygon FeatureCollection).
 */
export function validateBoundaryGeoJSON(rawData, label = "Batas Administrasi") {
    if (!rawData || rawData.type !== "FeatureCollection" || !Array.isArray(rawData.features)) {
        return {
            isValid: false,
            cleanData: { type: "FeatureCollection", features: [] },
            validCount: 0,
            invalidCount: 0,
            warnings: [`${label}: bukan FeatureCollection yang valid.`]
        };
    }

    const validFeatures = [];
    let invalidCount = 0;

    rawData.features.forEach(feature => {
        const geom = feature && feature.geometry;
        const isPoly =
            geom &&
            (geom.type === "Polygon" || geom.type === "MultiPolygon") &&
            Array.isArray(geom.coordinates) &&
            geom.coordinates.length > 0;

        if (isPoly) {
            validFeatures.push(feature);
        } else {
            invalidCount += 1;
        }
    });

    return {
        isValid: validFeatures.length > 0 && invalidCount === 0,
        cleanData: {
            ...rawData,
            type: "FeatureCollection",
            features: validFeatures
        },
        validCount: validFeatures.length,
        invalidCount,
        warnings:
            invalidCount > 0
                ? [`${label}: ${invalidCount} fitur geometri non-poligon dilewati.`]
                : []
    };
}
