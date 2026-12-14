/**
 * Modul Pencarian, Filter Multi-Atribut, Render Layer Titik,
 * Drawer Daftar Lokasi, dan Kartu Statistik Interaktif.
 */

import {
    state,
    appHooks,
    debounce,
    getSubCategoryStyle,
    formatValue,
    showToast
} from "./config.js";
import {
    map,
    schoolTourismGroup,
    batasKecamatanGroup,
    createPopupContent,
    createPointMarkerIcon,
    createClusterGroup,
    focusObjectOnMap,
    openObjectDetailPanel,
    closeObjectDetailPanel,
    renderKecamatanThematicLayer
} from "./map.js";

/**
 * Memperbarui informasi ringkasan dataset pada navbar, Beranda, drawer, dan Metadata.
 */
export function updateAdditionalInfo(data) {
    const features = Array.isArray(data.features) ? data.features : [];
    let totalSekolah = 0;
    let totalPariwisata = 0;
    const sumberSet = new Set();
    const tahunSet = new Set();

    features.forEach(feature => {
        const p = feature.properties || {};
        if (p.KATEGORI === "Sekolah") {
            totalSekolah += 1;
        } else if (p.KATEGORI === "Pariwisata") {
            totalPariwisata += 1;
        }
        if (p.SUMBER && String(p.SUMBER).trim() !== "") {
            sumberSet.add(String(p.SUMBER).trim());
        }
        if (p.TAHUN !== undefined && p.TAHUN !== null && String(p.TAHUN).trim() !== "") {
            tahunSet.add(String(p.TAHUN).trim());
        }
    });

    const headerBadge = document.getElementById("header-total-badge");
    if (headerBadge) {
        headerBadge.textContent = `${features.length} Objek Kota Bitung`;
    }

    const setElText = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    };

    setElText("home-count-total", features.length);
    setElText("home-count-sekolah", totalSekolah);
    setElText("home-count-pariwisata", totalPariwisata);
    setElText("badge-semua", features.length);
    setElText("badge-sekolah", totalSekolah);
    setElText("badge-pariwisata", totalPariwisata);
    setElText("count-sekolah", totalSekolah);
    setElText("count-pariwisata", totalPariwisata);
    setElText("count-total", `${features.length} objek`);
    setElText("info-rincian", `${totalSekolah} Sekolah & ${totalPariwisata} Pariwisata`);
    setElText("info-sumber", sumberSet.size > 0 ? Array.from(sumberSet).join(", ") : "Tidak tersedia");
    setElText("info-tahun", tahunSet.size > 0 ? Array.from(tahunSet).join(", ") : "Tidak tersedia");
}

/**
 * Menampilkan daftar hasil pencarian instan pada dropdown toolbar.
 */
export function renderSearchResults() {
    const resultsList = document.getElementById("search-results");
    const emptyMsg = document.getElementById("search-empty");
    const searchDropdown = document.getElementById("search-dropdown");

    if (!resultsList || !emptyMsg) {
        return;
    }

    const trimmedQuery = state.currentSearchQuery.trim();
    resultsList.innerHTML = "";

    if (trimmedQuery === "") {
        resultsList.hidden = true;
        emptyMsg.hidden = true;
        if (searchDropdown) searchDropdown.hidden = true;
        return;
    }

    if (state.renderedEntries.length === 0) {
        resultsList.hidden = true;
        emptyMsg.hidden = false;
        if (searchDropdown) searchDropdown.hidden = false;
        return;
    }

    emptyMsg.hidden = true;

    state.renderedEntries.forEach(entry => {
        const props = entry.feature.properties || {};
        const subStyle = getSubCategoryStyle(props.SUB_KAT, props.KATEGORI);

        const li = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "search-result-btn";
        button.innerHTML = `
            <span class="filter-dot" style="background-color:${subStyle.color};" aria-hidden="true"></span>
            <span class="search-result-text">
                <span class="search-result-name">${formatValue(props.NAMA_OBJ)}</span>
                <span class="search-result-meta">${formatValue(props.SUB_KAT)} &bull; ${formatValue(props.DESA_KEL)}, Kec. ${formatValue(props.KECAMATAN)}</span>
            </span>
        `;

        button.addEventListener("click", function () {
            focusObjectOnMap(entry);
            if (searchDropdown) searchDropdown.hidden = true;
        });

        li.appendChild(button);
        resultsList.appendChild(li);
    });

    resultsList.hidden = false;
    if (searchDropdown) searchDropdown.hidden = false;
}

/**
 * Merender daftar seluruh objek terfilter ke dalam Drawer Slide-Over Daftar Lokasi.
 */
export function renderLocationDrawerList() {
    const listEl = document.getElementById("location-drawer-list");
    const countSpan = document.getElementById("toolbar-list-count");
    if (countSpan) {
        countSpan.textContent = state.renderedEntries.length;
    }
    if (!listEl) {
        return;
    }

    listEl.innerHTML = "";
    if (state.renderedEntries.length === 0) {
        listEl.innerHTML = `<li class="search-empty">Tidak ada lokasi yang sesuai dengan filter.</li>`;
        return;
    }

    state.renderedEntries.forEach(entry => {
        const props = entry.feature.properties || {};
        const subStyle = getSubCategoryStyle(props.SUB_KAT, props.KATEGORI);

        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "search-result-btn";
        btn.innerHTML = `
            <span class="filter-dot" style="background-color:${subStyle.color};" aria-hidden="true"></span>
            <span class="search-result-text">
                <span class="search-result-name">${formatValue(props.NAMA_OBJ)}</span>
                <span class="search-result-meta">${formatValue(props.SUB_KAT)} &bull; Kec. ${formatValue(props.KECAMATAN)}</span>
            </span>
        `;
        btn.addEventListener("click", function () {
            focusObjectOnMap(entry);
            if (window.innerWidth <= 768) {
                const drawer = document.getElementById("location-list-drawer");
                const toggleBtn = document.getElementById("toggle-location-list-btn");
                if (drawer) drawer.hidden = true;
                if (toggleBtn) {
                    toggleBtn.classList.remove("is-open");
                    toggleBtn.setAttribute("aria-expanded", "false");
                }
            }
        });
        li.appendChild(btn);
        listEl.appendChild(li);
    });
}

/**
 * Mengisi ulang opsi dropdown Subkategori sesuai kategori utama yang sedang aktif.
 */
export function populateSubCategoryOptions(selectedCategory = state.currentFilter) {
    const subSelect = document.getElementById("filter-subkategori");
    if (!subSelect || !state.rawSchoolTourismData) {
        return;
    }

    const counts = new Map();
    const features = Array.isArray(state.rawSchoolTourismData.features)
        ? state.rawSchoolTourismData.features
        : [];

    features.forEach(feature => {
        const p = feature.properties || {};
        if (selectedCategory !== "Semua" && p.KATEGORI !== selectedCategory) {
            return;
        }
        const sub = p.SUB_KAT ? String(p.SUB_KAT).trim() : "";
        if (sub !== "") {
            counts.set(sub, (counts.get(sub) || 0) + 1);
        }
    });

    const sortedSubs = Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], "id"));

    subSelect.innerHTML = `<option value="Semua">Semua Subkategori</option>`;
    sortedSubs.forEach(([sub, count]) => {
        const option = document.createElement("option");
        option.value = sub;
        option.textContent = `${sub} (${count})`;
        subSelect.appendChild(option);
    });

    if (state.currentSubCategory !== "Semua" && !counts.has(state.currentSubCategory)) {
        state.currentSubCategory = "Semua";
    }
    subSelect.value = state.currentSubCategory;
}

/**
 * Mengisi opsi dropdown Kecamatan berdasarkan data GeoJSON.
 */
export function populateKecamatanOptions() {
    const kecSelect = document.getElementById("filter-kecamatan");
    if (!kecSelect || !state.rawSchoolTourismData) {
        return;
    }

    const counts = new Map();
    const features = Array.isArray(state.rawSchoolTourismData.features)
        ? state.rawSchoolTourismData.features
        : [];

    features.forEach(feature => {
        const p = feature.properties || {};
        const kec = p.KECAMATAN ? String(p.KECAMATAN).trim() : "";
        if (kec !== "") {
            counts.set(kec, (counts.get(kec) || 0) + 1);
        }
    });

    const sortedKec = Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], "id"));

    kecSelect.innerHTML = `<option value="Semua">Semua Kecamatan</option>`;
    sortedKec.forEach(([kec, count]) => {
        const option = document.createElement("option");
        option.value = kec;
        option.textContent = `${kec} (${count})`;
        kecSelect.appendChild(option);
    });

    kecSelect.value = state.currentKecamatan;
}

/**
 * Menampilkan atau menyembunyikan tombol Reset Filter sesuai kondisi filter aktif.
 */
export function updateResetFilterButton() {
    const resetBtn = document.getElementById("reset-filters-btn");
    const dataResetBtn = document.getElementById("data-reset-filters-btn");
    const hasActiveFilter =
        state.currentFilter !== "Semua" ||
        state.currentSubCategory !== "Semua" ||
        state.currentKecamatan !== "Semua" ||
        state.currentSearchQuery.trim() !== "";

    if (resetBtn) {
        resetBtn.hidden = !hasActiveFilter;
    }
    if (dataResetBtn) {
        dataResetBtn.hidden = !hasActiveFilter;
    }
}

/**
 * Memperbarui sorotan aktif pada kartu statistik interaktif sesuai filter kategori.
 */
export function updateInteractiveStatCardsUI() {
    const cards = document.querySelectorAll("[data-quick-category]");
    cards.forEach(card => {
        const cat = card.getAttribute("data-quick-category");
        const isActive = cat !== "Semua" && state.currentFilter === cat;
        card.classList.toggle("is-active", isActive);
    });
}

/**
 * Merender marker Sekolah dan Pariwisata sesuai seluruh filter aktif & pencarian multi-field.
 */
export function renderSchoolTourismLayer(
    categoryFilter = state.currentFilter,
    searchQuery = state.currentSearchQuery,
    subCategoryFilter = state.currentSubCategory,
    kecamatanFilter = state.currentKecamatan
) {
    if (!state.rawSchoolTourismData) {
        return;
    }

    state.currentFilter = categoryFilter;
    state.currentSearchQuery = searchQuery;
    state.currentSubCategory = subCategoryFilter;
    state.currentKecamatan = kecamatanFilter;
    const normalizedQuery = searchQuery.trim().toLowerCase();

    schoolTourismGroup.clearLayers();
    state.activeClusterGroup = null;
    state.renderedEntries = [];

    let displayedCount = 0;

    const geoJsonLayer = L.geoJSON(state.rawSchoolTourismData, {
        filter: function (feature) {
            const props = feature.properties || {};
            if (categoryFilter !== "Semua" && props.KATEGORI !== categoryFilter) {
                return false;
            }
            if (
                subCategoryFilter !== "Semua" &&
                String(props.SUB_KAT || "").trim() !== subCategoryFilter
            ) {
                return false;
            }
            if (
                kecamatanFilter !== "Semua" &&
                String(props.KECAMATAN || "").trim() !== kecamatanFilter
            ) {
                return false;
            }
            if (normalizedQuery === "") {
                return true;
            }
            if (typeof feature._searchIndex === "string") {
                return feature._searchIndex.includes(normalizedQuery);
            }
            const searchableText = [
                props.NAMA_OBJ,
                props.SUB_KAT,
                props.ALAMAT,
                props.DESA_KEL,
                props.KECAMATAN
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();

            return searchableText.includes(normalizedQuery);
        },

        pointToLayer: function (feature, latlng) {
            const category = feature.properties ? feature.properties.KATEGORI : "";
            const subCategory = feature.properties ? feature.properties.SUB_KAT : "";
            return L.marker(latlng, {
                icon: createPointMarkerIcon(category, subCategory),
                category: category,
                subCategory: subCategory
            });
        },

        onEachFeature: function (feature, layer) {
            displayedCount += 1;
            state.renderedEntries.push({ feature, layer });

            layer.bindPopup(
                function () {
                    return createPopupContent(
                        feature.properties,
                        layer.getLatLng(),
                        feature._spatialMeta
                    );
                },
                { maxWidth: 315 }
            );

            layer.on("click", function () {
                if (state.activeMapTool === null) {
                    closeObjectDetailPanel();
                }
            });

            layer.on("popupopen", function (ev) {
                state.activePopupObject = { feature, latlng: layer.getLatLng() };
                const popupEl = ev.popup && ev.popup.getElement();
                if (!popupEl) return;
                const detailBtn = popupEl.querySelector("[data-open-detail-btn]");
                if (detailBtn) {
                    detailBtn.addEventListener("click", function () {
                        map.closePopup();
                        openObjectDetailPanel(feature, layer.getLatLng());
                    });
                }
            });

            layer.on("popupclose", function () {
                if (state.activePopupObject && state.activePopupObject.feature === feature) {
                    state.activePopupObject = null;
                }
            });
        }
    });

    if (state.isClusteringEnabled && typeof L.markerClusterGroup === "function") {
        state.activeClusterGroup = createClusterGroup();
        state.activeClusterGroup.addLayer(geoJsonLayer);
        state.activeClusterGroup.addTo(schoolTourismGroup);
    } else {
        geoJsonLayer.addTo(schoolTourismGroup);
    }

    const filteredFeatures = state.renderedEntries.map(entry => entry.feature);
    renderSearchResults();
    renderLocationDrawerList();
    updateResetFilterButton();
    updateInteractiveStatCardsUI();
    appHooks.updateDashboardStatistics(filteredFeatures);
    appHooks.renderDataTable(filteredFeatures);

    const statusEl = document.getElementById("filter-status");
    if (statusEl) {
        const activeLabels = [];
        if (categoryFilter !== "Semua") activeLabels.push(categoryFilter);
        if (subCategoryFilter !== "Semua") activeLabels.push(subCategoryFilter);
        if (kecamatanFilter !== "Semua") activeLabels.push(`Kec. ${kecamatanFilter}`);
        if (normalizedQuery !== "") activeLabels.push(`"${searchQuery.trim()}"`);

        const detailText = activeLabels.length > 0 ? activeLabels.join(" • ") : "semua data";
        statusEl.textContent = `Menampilkan ${displayedCount} objek (${detailText})`;
    }
}

/**
 * Mengatur interaksi tombol filter kategori, subkategori, kecamatan, tematik, cluster, dan reset.
 */
export function initCategoryFilter() {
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

            if (!map.hasLayer(schoolTourismGroup)) {
                schoolTourismGroup.addTo(map);
            }

            populateSubCategoryOptions(selectedCategory);
            renderSchoolTourismLayer(
                selectedCategory,
                state.currentSearchQuery,
                state.currentSubCategory,
                state.currentKecamatan
            );
        });
    });

    const subSelect = document.getElementById("filter-subkategori");
    if (subSelect) {
        subSelect.addEventListener("change", function () {
            if (!map.hasLayer(schoolTourismGroup)) {
                schoolTourismGroup.addTo(map);
            }
            renderSchoolTourismLayer(
                state.currentFilter,
                state.currentSearchQuery,
                this.value,
                state.currentKecamatan
            );
        });
    }

    const kecSelect = document.getElementById("filter-kecamatan");
    if (kecSelect) {
        kecSelect.addEventListener("change", function () {
            if (!map.hasLayer(schoolTourismGroup)) {
                schoolTourismGroup.addTo(map);
            }
            renderSchoolTourismLayer(
                state.currentFilter,
                state.currentSearchQuery,
                state.currentSubCategory,
                this.value
            );
            renderKecamatanThematicLayer();

            if (this.value !== "Semua") {
                const bounds = schoolTourismGroup.getBounds();
                if (bounds.isValid()) {
                    map.fitBounds(bounds, { padding: [45, 45], maxZoom: 14, animate: true });
                }
            } else if (state.initialBounds && state.initialBounds.isValid()) {
                map.fitBounds(state.initialBounds, { padding: [30, 30], animate: true });
            }
        });
    }

    const thematicSelect = document.getElementById("thematic-mode");
    if (thematicSelect) {
        state.currentThematicMode = thematicSelect.value;
        thematicSelect.addEventListener("change", function () {
            state.currentThematicMode = this.value;
            if (state.currentThematicMode !== "none" && !map.hasLayer(batasKecamatanGroup)) {
                batasKecamatanGroup.addTo(map);
            }
            renderKecamatanThematicLayer();
        });
    }

    const clusterToggle = document.getElementById("cluster-toggle");
    const clusterPillLabel = document.getElementById("cluster-pill-label");
    if (clusterToggle) {
        state.isClusteringEnabled = clusterToggle.checked;
        if (clusterPillLabel) {
            clusterPillLabel.classList.toggle("is-checked", state.isClusteringEnabled);
        }
        clusterToggle.addEventListener("change", function () {
            state.isClusteringEnabled = this.checked;
            if (clusterPillLabel) {
                clusterPillLabel.classList.toggle("is-checked", state.isClusteringEnabled);
            }
            if (!map.hasLayer(schoolTourismGroup)) {
                schoolTourismGroup.addTo(map);
            }
            renderSchoolTourismLayer(
                state.currentFilter,
                state.currentSearchQuery,
                state.currentSubCategory,
                state.currentKecamatan
            );
        });
    }

    const resetBtn = document.getElementById("reset-filters-btn");
    if (resetBtn) {
        resetBtn.addEventListener("click", function () {
            state.currentFilter = "Semua";
            state.currentSubCategory = "Semua";
            state.currentKecamatan = "Semua";
            state.currentSearchQuery = "";

            filterButtons.forEach(btn => {
                const isAll = btn.getAttribute("data-category") === "Semua";
                btn.classList.toggle("active", isAll);
                btn.setAttribute("aria-pressed", String(isAll));
            });

            const searchInput = document.getElementById("search-input");
            const clearButton = document.getElementById("search-clear");
            if (searchInput) searchInput.value = "";
            if (clearButton) clearButton.hidden = true;

            populateSubCategoryOptions("Semua");
            if (kecSelect) kecSelect.value = "Semua";

            if (!map.hasLayer(schoolTourismGroup)) {
                schoolTourismGroup.addTo(map);
            }

            renderSchoolTourismLayer("Semua", "", "Semua", "Semua");
            renderKecamatanThematicLayer();

            if (state.initialBounds && state.initialBounds.isValid()) {
                map.fitBounds(state.initialBounds, { padding: [30, 30], animate: true });
            }
        });
    }

    const dataResetBtn = document.getElementById("data-reset-filters-btn");
    if (dataResetBtn && resetBtn) {
        dataResetBtn.addEventListener("click", function () {
            resetBtn.click();
            showToast("Filter peta direset — menampilkan seluruh 126 objek.");
        });
    }
}

/**
 * Mengatur fitur pencarian cepat di toolbar peta (debounced + buka ulang saat fokus).
 */
export function initObjectSearch() {
    const searchInput = document.getElementById("search-input");
    const clearButton = document.getElementById("search-clear");

    if (!searchInput || !clearButton) {
        return;
    }

    const runDebouncedSearch = debounce(function (query) {
        if (!map.hasLayer(schoolTourismGroup)) {
            schoolTourismGroup.addTo(map);
        }
        renderSchoolTourismLayer(state.currentFilter, query);
    }, 180);

    searchInput.addEventListener("input", function () {
        const query = this.value;
        clearButton.hidden = query.trim() === "";
        runDebouncedSearch(query);
    });

    searchInput.addEventListener("focus", function () {
        const searchDropdown = document.getElementById("search-dropdown");
        if (searchDropdown && this.value.trim() !== "") {
            searchDropdown.hidden = false;
        }
    });

    searchInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && state.renderedEntries.length > 0) {
            event.preventDefault();
            const searchDropdown = document.getElementById("search-dropdown");
            if (searchDropdown) searchDropdown.hidden = true;
            focusObjectOnMap(state.renderedEntries[0]);
        }
    });

    clearButton.addEventListener("click", function () {
        searchInput.value = "";
        clearButton.hidden = true;
        renderSchoolTourismLayer(state.currentFilter, "");
        searchInput.focus();
    });
}

/**
 * Mengatur interaksi klik pada kartu statistik interaktif (Beranda, Drawer, dan Statistik).
 */
export function initInteractiveStatCards() {
    const cards = document.querySelectorAll("[data-quick-category]");
    const filterButtons = document.querySelectorAll(".filter-btn");

    cards.forEach(card => {
        card.addEventListener("click", function () {
            const requested = this.getAttribute("data-quick-category");
            const isFromHome = this.classList.contains("home-metric-card");
            const nextCategory =
                !isFromHome && requested !== "Semua" && state.currentFilter === requested
                    ? "Semua"
                    : requested;

            filterButtons.forEach(btn => {
                const match = btn.getAttribute("data-category") === nextCategory;
                btn.classList.toggle("active", match);
                btn.setAttribute("aria-pressed", String(match));
            });

            if (!map.hasLayer(schoolTourismGroup)) {
                schoolTourismGroup.addTo(map);
            }

            if (isFromHome) {
                state.currentSearchQuery = "";
                state.currentSubCategory = "Semua";
                state.currentKecamatan = "Semua";

                const searchInput = document.getElementById("search-input");
                const clearButton = document.getElementById("search-clear");
                const kecSelect = document.getElementById("filter-kecamatan");
                if (searchInput) searchInput.value = "";
                if (clearButton) clearButton.hidden = true;
                if (kecSelect) kecSelect.value = "Semua";

                populateSubCategoryOptions(nextCategory);
                renderSchoolTourismLayer(nextCategory, "", "Semua", "Semua");
                renderKecamatanThematicLayer();

                setTimeout(function () {
                    const bounds = schoolTourismGroup.getBounds();
                    if (bounds.isValid()) {
                        map.fitBounds(bounds, { padding: [30, 30], animate: true });
                    }
                }, 120);
            } else {
                populateSubCategoryOptions(nextCategory);
                renderSchoolTourismLayer(
                    nextCategory,
                    state.currentSearchQuery,
                    state.currentSubCategory,
                    state.currentKecamatan
                );
            }

            showToast(
                nextCategory === "Semua"
                    ? "Menampilkan seluruh kategori objek."
                    : `Filter cepat aktif: ${nextCategory}.`
            );
        });
    });
}
