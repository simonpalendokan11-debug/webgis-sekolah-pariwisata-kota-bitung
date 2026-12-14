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

/**
 * Menghitung bounding box [minLng, minLat, maxLng, maxLat] dari geometri Polygon / MultiPolygon.
 */
function computeGeometryBBox(geometry) {
    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;

    const polygons =
        geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;

    for (const polygon of polygons) {
        if (!Array.isArray(polygon) || polygon.length === 0) continue;
        const outerRing = polygon[0];
        if (!Array.isArray(outerRing)) continue;
        for (const coord of outerRing) {
            const lng = coord[0];
            const lat = coord[1];
            if (lng < minLng) minLng = lng;
            if (lng > maxLng) maxLng = lng;
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
        }
    }

    return [minLng, minLat, maxLng, maxLat];
}

/**
 * Memeriksa apakah titik (lng, lat) berada di dalam satu ring poligon (algoritma ray-casting).
 */
function isPointInRing(lng, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0];
        const yi = ring[i][1];
        const xj = ring[j][0];
        const yj = ring[j][1];

        const intersects =
            yi > lat !== yj > lat &&
            lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
        if (intersects) {
            inside = !inside;
        }
    }
    return inside;
}

/**
 * Memeriksa apakah titik (lng, lat) berada di dalam sebuah poligon (termasuk lubang/holes).
 */
function isPointInPolygon(lng, lat, rings) {
    if (!Array.isArray(rings) || rings.length === 0) return false;
    if (!isPointInRing(lng, lat, rings[0])) return false;
    for (let i = 1; i < rings.length; i += 1) {
        if (isPointInRing(lng, lat, rings[i])) return false;
    }
    return true;
}

/**
 * Memeriksa apakah titik (lng, lat) berada di dalam geometri Polygon atau MultiPolygon.
 */
function isPointInGeometry(lng, lat, geometry) {
    if (!geometry || !Array.isArray(geometry.coordinates)) return false;
    if (geometry.type === "Polygon") {
        return isPointInPolygon(lng, lat, geometry.coordinates);
    }
    if (geometry.type === "MultiPolygon") {
        return geometry.coordinates.some(poly => isPointInPolygon(lng, lat, poly));
    }
    return false;
}

/**
 * Menghitung jarak Haversine (meter) antara dua koordinat WGS84.
 */
function haversineMeters(lng1, lat1, lng2, lat2) {
    const R = 6371000;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Menghitung jarak terdekat (meter) dari titik (lng, lat) ke segmen garis (ax, ay)-(bx, by).
 */
function distancePointToSegmentMeters(lng, lat, ax, ay, bx, by) {
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const px = lng * cosLat;
    const py = lat;
    const x1 = ax * cosLat;
    const y1 = ay;
    const x2 = bx * cosLat;
    const y2 = by;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;

    let t = 0;
    if (lenSq > 0) {
        t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
        t = Math.max(0, Math.min(1, t));
    }

    const closestLng = ax + t * (bx - ax);
    const closestLat = ay + t * (by - ay);
    return haversineMeters(lng, lat, closestLng, closestLat);
}

/**
 * Menghitung jarak terdekat (meter) dari titik (lng, lat) ke tepi geometri Polygon / MultiPolygon.
 */
function minDistanceToGeometryMeters(lng, lat, geometry) {
    if (!geometry || !Array.isArray(geometry.coordinates)) return null;
    const polygons =
        geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;

    let minDist = Infinity;
    for (const poly of polygons) {
        if (!Array.isArray(poly)) continue;
        for (const ring of poly) {
            if (!Array.isArray(ring) || ring.length < 2) continue;
            for (let i = 0; i < ring.length - 1; i += 1) {
                const d = distancePointToSegmentMeters(
                    lng,
                    lat,
                    ring[i][0],
                    ring[i][1],
                    ring[i + 1][0],
                    ring[i + 1][1]
                );
                if (d < minDist) {
                    minDist = d;
                }
            }
        }
    }

    return Number.isFinite(minDist) ? Math.round(minDist) : null;
}

/**
 * Memvalidasi kesesuaian spasial (point-in-polygon) antara koordinat titik objek
 * dan atribut KECAMATAN terhadap poligon batas administrasi kecamatan,
 * sekaligus menyematkan metadata spasial (_spatialMeta) ke tiap fitur.
 */
export function validatePointsAgainstKecamatan(pointData, kecamatanData) {
    const pointFeatures = Array.isArray(pointData && pointData.features)
        ? pointData.features
        : [];
    const kecFeatures = Array.isArray(kecamatanData && kecamatanData.features)
        ? kecamatanData.features
        : [];

    if (pointFeatures.length === 0 || kecFeatures.length === 0) {
        return {
            totalChecked: 0,
            matchedCount: 0,
            mismatchCount: 0,
            outsideCount: 0,
            mismatches: [],
            outsidePolygons: [],
            warnings: []
        };
    }

    const indexedPolygons = kecFeatures
        .filter(f => f && f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon"))
        .map(f => ({
            name: String((f.properties && f.properties.NAMOBJ) || "").trim(),
            geometry: f.geometry,
            bbox: computeGeometryBBox(f.geometry)
        }));

    const polygonByNameLower = new Map();
    indexedPolygons.forEach(poly => {
        if (poly.name) {
            polygonByNameLower.set(poly.name.toLowerCase(), poly);
        }
    });

    let matchedCount = 0;
    const mismatches = [];
    const outsidePolygons = [];
    const warnings = [];

    pointFeatures.forEach((feature, idx) => {
        const coords = feature && feature.geometry && feature.geometry.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return;

        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

        const props = feature.properties || {};
        const id = props.ID ? String(props.ID).trim() : `#${idx + 1}`;
        const nama = props.NAMA_OBJ ? String(props.NAMA_OBJ).trim() : "Tanpa Nama";
        const attrKec = props.KECAMATAN ? String(props.KECAMATAN).trim() : "";
        const attrPoly = attrKec ? polygonByNameLower.get(attrKec.toLowerCase()) : null;

        const containingNames = [];
        for (const poly of indexedPolygons) {
            const [minLng, minLat, maxLng, maxLat] = poly.bbox;
            if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) {
                continue;
            }
            if (isPointInGeometry(lng, lat, poly.geometry)) {
                containingNames.push(poly.name);
            }
        }

        if (containingNames.length === 0) {
            const distMeters = attrPoly
                ? minDistanceToGeometryMeters(lng, lat, attrPoly.geometry)
                : null;
            feature._spatialMeta = {
                status: "outside",
                attrKecamatan: attrKec,
                spatialKecamatan: null,
                distanceToAttrMeters: distMeters
            };
            outsidePolygons.push({
                id,
                nama,
                attrKecamatan: attrKec,
                distanceToAttrMeters: distMeters,
                coordinates: [lng, lat]
            });
            warnings.push(
                `${id} (${nama}): koordinat berada di luar poligon daratan batas kecamatan (atribut: ${attrKec || "kosong"}).`
            );
            return;
        }

        const isMatch = containingNames.some(
            polyName => polyName.toLowerCase() === attrKec.toLowerCase()
        );

        if (isMatch) {
            matchedCount += 1;
            feature._spatialMeta = {
                status: "match",
                attrKecamatan: attrKec,
                spatialKecamatan: attrKec,
                distanceToAttrMeters: 0
            };
        } else {
            const spatialKec = containingNames.join(", ");
            const distMeters = attrPoly
                ? minDistanceToGeometryMeters(lng, lat, attrPoly.geometry)
                : null;
            feature._spatialMeta = {
                status: "border_offset",
                attrKecamatan: attrKec,
                spatialKecamatan: spatialKec,
                distanceToAttrMeters: distMeters
            };
            mismatches.push({
                id,
                nama,
                attrKecamatan: attrKec,
                spatialKecamatan: spatialKec,
                distanceToAttrMeters: distMeters,
                coordinates: [lng, lat]
            });
            const distLabel = distMeters !== null ? ` (~${distMeters} m dari batas ${attrKec})` : "";
            warnings.push(
                `${id} (${nama}): atribut KECAMATAN "${attrKec || "kosong"}" berbeda dengan poligon RBI "${spatialKec}"${distLabel}.`
            );
        }
    });

    return {
        totalChecked: pointFeatures.length,
        matchedCount,
        mismatchCount: mismatches.length,
        outsideCount: outsidePolygons.length,
        mismatches,
        outsidePolygons,
        warnings
    };
}
