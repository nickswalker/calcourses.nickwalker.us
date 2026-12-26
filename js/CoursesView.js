import {LitElement, html, css} from 'lit';
import {map} from 'lit-html/directives/map.js';
import * as maplibregl from 'maplibre-gl';
import {MaplibreMeasureControl} from '@watergis/maplibre-gl-terradraw';
import {
    Tabulator,
    EditModule,
    FormatModule,
    InteractionModule,
    MutatorModule,
    ResizeColumnsModule,
    ResizeTableModule,
    SortModule,
    SelectRowModule,
    FilterModule,
    GroupRowsModule
} from 'tabulator-tables';

Tabulator.registerModule([
    EditModule,
    FormatModule,
    InteractionModule,
    MutatorModule,
    ResizeColumnsModule,
    ResizeTableModule,
    SortModule,
    SelectRowModule,
    FilterModule,
    GroupRowsModule
]);

import {ExpirationChart} from "./ExpirationChart.js";
import {MeasurerStats} from "./MeasurerStats.js";
import {FrameControl} from "./FrameControl.js";
import {MapTheme} from "./mapTheme.js";
import {CoordinateOverlayControl} from "./CoordinateOverlayControl.js";


/**
 * Underlines text like the course's line on the map, tying a length to the line's endpoints
 */
function markMeasuredLine(text, expired) {
    return `<span class="measured-line${expired ? ' measured-line-expired' : ''}" title="Measured line shown on the map">${text}</span>`;
}

/**
 * Convert a map feature to HTML description for the popup
 */
function featureToDescription(feature, line, {heading = true} = {}) {
    const properties = feature.properties;
    const [lng, lat] = feature.geometry.coordinates;
    const endpoints = line
        ? [line.geometry.coordinates[0], line.geometry.coordinates.at(-1)]
            .map(([lng, lat]) => `${lat.toFixed(6)}, ${lng.toFixed(6)}`)
        : [];
    const length = `${properties.courseLength} ${properties.units}`;
    return `
    ${heading ? `
      <h5 class="lh-1 mb-2 pe-3">${escapeHtml(properties.name)}</h5>
      <div class="d-flex align-items-center gap-2 mb-2">
        <span>${line ? markMeasuredLine(length, properties.expired) : length}</span>
        ${properties.expired
            ? '<span class="badge expired-badge"><span class="course-expired"></span>Expired</span>'
            : ''}
      </div>` : ''}
      <dl class="course-facts">
        <dt>Certificate</dt>
        <dd><a href="${escapeHtml(properties.certificateLink)}" target="_blank" data-goatcounter-click="ext-cert-${escapeHtml(properties.certificateId)}">${escapeHtml(properties.certificateId)}</a></dd>
        <dt>Location</dt><dd>${escapeHtml(formatPlace(properties))}</dd>
        <dt>Measurer</dt><dd>${escapeHtml(properties.measurer)}</dd>
        ${properties.year ? `
        <dt>Certified</dt>
        <dd>${properties.year}, ${properties.expired ? 'expired' : 'expires'} ${properties.expiresYear}</dd>` : ''}
        ${line ? `
        <dt>${markMeasuredLine('Endpoints', properties.expired)}<br>
          <button type="button" class="course-copy" data-copy="${endpoints.join('\n')}" title="Copy endpoint coordinates">Copy</button></dt>
        <dd>${endpoints.join('<br>')}</dd>` : ''}
      </dl>
      ${properties.approximate
        ? '<span class="badge badge-subtle theme-warning">Approximate location</span> <span class="fg-2 small">See the certificate for the exact spot.</span>'
        : `<div class="d-flex gap-2">
        <a class="btn btn-sm btn-solid theme-primary" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving">Directions</a>
        <a class="btn btn-sm btn-outline theme-secondary" target="_blank" href="https://www.google.com/maps/place/${lat},${lng}">Google Maps</a>
      </div>`}
  `;
}

const legendButtonClass = "map-legend-toggle btn btn-sm btn-outline theme-secondary rounded-pill";
const geography = ['country', 'state', 'city'];
const tableFields = ['certificateId', 'nameAbbreviated', 'measurer', 'year'];

const COUNTRY_NAMES = {
    US: "United States",
    CA: "Canada",
    AW: "Aruba",
    BS: "Bahamas",
    BM: "Bermuda",
    CR: "Costa Rica",
    DO: "Dominican Republic",
    IN: "India",
    JM: "Jamaica",
    KR: "South Korea"
};

const REGION_NAMES = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
    CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
    HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
    KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts",
    MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
    NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
    NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
    OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
    SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
    VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
    AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick",
    NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories",
    NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec",
    SK: "Saskatchewan", YT: "Yukon"
};

// Athletics Canada also certifies courses abroad. The data has no state for these, and
// lists some of them under Canada, but the certificate prefix identifies the country.
const FOREIGN_CERTIFICATE_COUNTRIES = {ARU: "AW", BAH: "BS", CRC: "CR", DOM: "DO"};

// Courses outside the US and Canada go by country
function regionName(state, country) {
    return REGION_NAMES[state] ?? COUNTRY_NAMES[country] ?? (state || country || 'Other');
}

function formatPlace({city, state, country}) {
    if (state) return `${city}, ${state}`;
    const countryName = COUNTRY_NAMES[country];
    return !countryName || city.includes(countryName) ? city : `${city}, ${countryName}`;
}

// Matches the breakpoint in the styles below
const phoneQuery = window.matchMedia('(width < 576px)');
const splitQuery = window.matchMedia('(width >= 1200px)');
// The popup covers whatever the narrower layouts leave out
const tableLayouts = {
    phone: {
        // The city goes under the course name
        hidden: ['Certificate', 'City', 'Measurer', 'Issued', 'Actions'],
        widths: {'Course Name': '49%'}
    },
    split: {
        hidden: ['Measurer', 'Issued', 'Actions'],
        widths: {'Certificate': 132, 'Course Name': 175, 'City': 105, 'Expires': 88}
    },
    full: {
        hidden: [],
        widths: {'Certificate': 165, 'Course Name': 225, 'City': 160, 'Expires': 115}
    }
};
const responsiveColumns = tableLayouts.phone.hidden;
// Views reached by link that narrow the courses, keyed by URL parameter
const viewFilters = {
    linesOnly: {field: 'properties.hasLine', label: 'Measured lines only'},
    approximateOnly: {field: 'properties.approximate', label: 'Approximate only'}
};
const tableFieldLabels = {certificateId: 'Certificate', nameAbbreviated: 'Name', measurer: 'Measurer', year: 'Issued'};

function escapeHtml(value) {
    const element = document.createElement('div');
    element.textContent = value ?? '';
    // Quotes matter too, since some values are used inside attributes
    return element.innerHTML.replaceAll('"', '&quot;');
}

/**
 * Compact list for courses that share a location. Each entry expands to its full description.
 */
function courseListToDescription(features, lines) {
    const items = features.map((feature, index) => {
        const {name, courseLength, units, year, expired} = feature.properties;
        const length = `${courseLength} ${units}`;
        const facts = [lines[index] ? markMeasuredLine(length, expired) : length, year, expired ? '<span class="expired-text">Expired</span>' : ''].filter(Boolean);
        return `
      <details>
        <summary>${escapeHtml(name)}<br><span class="fg-2 small">${facts.join(' · ')}</span></summary>
        <div class="course-list-details">${featureToDescription(feature, lines[index], {heading: false})}</div>
      </details>`;
    });
    return `
    <h5 class="lh-1">${features.length} courses here</h5>
    <div class="course-list" tabindex="0" role="group" aria-label="Courses at this location">${items.join('')}</div>`;
}

 function formatDisplacement(distanceMeters) {
    return distanceMeters < 1000
        ? `${distanceMeters} m`
        : `${(distanceMeters / 1000).toFixed(1)} km`;
}

function reviewFeatureToDescription(feature) {
    const properties = feature.properties;
    const proposed = feature.geometry.type === 'Point'
        ? feature.geometry.coordinates
        : properties.reviewCoordinates;
    const original = typeof properties.originalCoordinates === 'string'
        ? JSON.parse(properties.originalCoordinates)
        : properties.originalCoordinates;
    const hasOriginal = Array.isArray(original) && original.length === 2;
    const displacement = hasOriginal
        ? `moved ${formatDisplacement(properties.distanceMeters)}`
        : 'no imported location';
    const proposedLabel = feature.geometry.type === 'Point' ? 'Proposed' : 'Line midpoint';
    const status = properties.reviewStatus === 'accepted' ? 'Accepted' : 'Pending review';
    return `
      <h5>${escapeHtml(properties.name)}</h5>
      <div class="d-flex flex-column gap-1">
        <a href="${properties.certificateLink}" target="_blank">${properties.certificateId}</a>
        <span>${escapeHtml(properties.city)}, ${escapeHtml(properties.state)}</span>
        <span><strong>${status}</strong> · ${escapeHtml(properties.confidence)} confidence · ${displacement}</span>
        ${hasOriginal ? `<span>Original: ${original[1].toFixed(6)}, ${original[0].toFixed(6)}</span>` : ''}
        <span>${proposedLabel}: ${proposed[1].toFixed(6)}, ${proposed[0].toFixed(6)}</span>
        <p class="mb-0 mt-1">${escapeHtml(properties.evidence)}</p>
      </div>`;
}

export class CoursesView extends LitElement {
    static styles = css`
        courses-view {
            display: block;
        }

        .maplibregl-map {
            height: 100%;
            font-family: inherit;
        }

        #courses-table .tabulator-row.tabulator-group {
            position: sticky;
            top: 0;
            z-index: 3;
            background-color: var(--bs-bg-2);
            border-color: var(--divider);
        }

        #courses-table .tabulator-group .fg-2 {
            color: var(--bs-fg-2);
        }

        .filter-bar .map-legend {
            border-color: var(--divider) !important;
        }

        .course-popup {
            max-width: 300px;
        }

        .review-popup.maplibregl-popup .maplibregl-popup-content {
            max-height: min(70vh, 420px);
            overflow-y: auto;
        }

        /* Short enough to fit above or below a point in the middle of the 600px map */
        .course-list {
            max-height: min(35vh, 220px);
            overflow-y: auto;
            overscroll-behavior: contain;
        }

        .course-list details {
            padding: .4rem 0;
            border-top: 1px solid var(--divider);
        }

        .course-list summary {
            cursor: pointer;
            line-height: 1.2;
        }

        .course-list-details {
            padding: .5rem 0 .25rem .75rem;
        }

        /* With the popup's padding and tip, fits above or below a point centered in the map */
        .maplibregl-popup-content > .course-popup {
            max-height: 262px;
            overflow-y: auto;
        }

        .course-facts {
            display: grid;
            grid-template-columns: auto 1fr;
            gap: .15rem .6rem;
            margin: 0 0 .5rem;
            font-size: .875rem;
            line-height: 1.25;
        }

        .course-facts dt {
            font-weight: normal;
            color: var(--bs-fg-2);
        }

        .course-facts dd {
            margin: 0;
            overflow-wrap: anywhere;
        }

        .course-copy {
            padding: 0;
            border: 0;
            background: none;
            text-decoration: underline;
            cursor: pointer;
        }

        /* City and state are filtered with the controls above the map. The inputs stay in
           the DOM because those controls work through Tabulator's header filters. */
        #courses-table .tabulator-col:is([tabulator-field="properties.city"], [tabulator-field="properties.state"]) .tabulator-header-filter {
            display: none;
        }

        #courses-table .tabulator-row.tabulator-selected,
        #courses-table .tabulator-row.tabulator-selected:hover {
            background-color: var(--selected-row-bg);
            color: inherit;
            box-shadow: inset 4px 0 var(--course-color);
        }

        /* Matches the course's dot on the map */
        #courses-table .tabulator-row.tabulator-selected:has(.course-expired) {
            background-color: var(--selected-expired-row-bg);
            box-shadow: inset 4px 0 var(--expired-color);
        }

        /* Tabulator's dark theme colors cells, which would cover the row's color */
        #courses-table .tabulator-row .tabulator-cell {
            background-color: transparent;
        }

        #courses-table .tabulator-row-even:not(.tabulator-group, .tabulator-selected, :hover) {
            background-color: transparent;
        }

        /* Lines the values up with the heading, which leaves room for the sort arrow */
        #courses-table .tabulator-cell.length-column {
            padding-right: 25px !important; /* over Tabulator's table-sm padding */
        }

        #courses-table .course-expired,
        .filters-toggle,
        .course-city,
        .hint-phone,
        .hint-done .select-hint {
            display: none;
        }

        .select-hint {
            font-weight: normal;
            color: var(--bs-fg-2);
        }

        #courses-table .tabulator-row:not(.tabulator-group) {
            cursor: pointer;
        }

        .course-search {
            width: auto;
            min-width: 0;
            flex: 1.3 1 17rem;
        }

        .filter-bar > .input-group {
            width: auto;
            flex: 1 1 15rem;
        }

        .map-legend-toggle[aria-pressed="true"],
        .map-legend-toggle[aria-pressed="true"]:hover {
            background-color: var(--bs-bg-body, #fff);
            border-color: var(--bs-fg-2);
            color: var(--bs-fg-body, #212529);
        }

        .map-legend-toggle[aria-pressed="false"] {
            border-style: dashed;
            text-decoration: line-through;
        }

        .map-legend-toggle[aria-pressed="false"] > span {
            opacity: .45;
        }

        .map-legend .map-legend-toggle[aria-pressed="true"]::after {
            content: '✓' / '';
            font-weight: bold;
        }

        .map-legend-label {
            display: inline-flex;
            align-items: center;
            white-space: nowrap;
            padding: .25rem .5rem;
            color: var(--bs-fg-2);
        }

        .map-legend .course-circle,
        .map-legend .course-circle-outline,
        .map-legend .course-expired {
            width: 14px;
            height: 14px;
            margin-right: 0;
        }

        .map-legend .course-expired::before {
            font-size: 10px;
        }

        .expired-text,
        .expired-badge {
            color: var(--expired-text-color);
        }

        .expired-badge {
            display: inline-flex;
            align-items: center;
            gap: .3em;
            background: var(--selected-expired-row-bg);
        }

        .expired-badge .course-expired {
            width: 12px;
            height: 12px;
            margin: 0;
        }

        .expired-badge .course-expired::before {
            font-size: 9px;
        }

        .measured-line {
            text-decoration: underline 2px var(--course-color);
            text-underline-offset: 3px;
        }

        .measured-line-expired {
            text-decoration-color: var(--expired-color);
        }

        .course-line-key {
            display: inline-block;
            width: 20px;
            border-top: 3px solid var(--course-color);
            margin-right: 5px;
        }

        @media (width < 576px) {
            .filters-toggle {
                display: inline-flex;
            }

            .course-search {
                flex-basis: 60%; /* leaves room for the Filters button, and wraps any pills */
            }

            /* The search box covers this */
            #courses-table .tabulator-header-filter {
                display: none;
            }

            .filter-bar:not(.filters-open) > .location-filter {
                display: none;
            }

            .filter-bar, #map, #courses-table {
                border-radius: 0;
                border-inline: 0;
            }

            courses-view {
                --phone-map-height: max(360px, 50svh);
            }

            #map {
                height: var(--phone-map-height);
            }

            .hint-wide {
                display: none;
            }

            .hint-phone {
                display: inline;
            }

            /* Shows that rows can be tapped */
            #courses-table .tabulator-cell[tabulator-field="properties.expiresYear"]::after {
                content: '›' / '';
                margin-left: auto;
                font-size: 1.25rem;
                line-height: 1;
                color: var(--bs-fg-2);
            }

            /* Nearly fills the screen, leaving some page to scroll by */
            #courses-table {
                height: max(400px, 85svh) !important; /* Tabulator sets its own inline */
                font-size: .875rem;
            }

            /* Two lines, tall enough to tap */
            #courses-table .course-name,
            #courses-table .course-city {
                display: block;
                overflow: hidden;
                text-overflow: ellipsis;
                line-height: 1.3;
            }

            #courses-table .course-name {
                font-size: 1rem;
            }

            #courses-table .tabulator-cell:is(.length-column, [tabulator-field="properties.expiresYear"]) {
                display: inline-flex;
                align-items: center;
            }

            #courses-table .tabulator-cell.length-column {
                justify-content: flex-end;
            }

            .maplibregl-popup-content > .course-popup {
                /* Half the map, plus courseOffset, less the popup's padding, tip and offset */
                max-height: min(262px, calc(var(--phone-map-height) / 2 + 32px));
            }

            #courses-table .tabulator-cell.length-column {
                padding-right: 8px !important;
            }

            .expired-year {
                display: none;
            }
        }

        /* Table beside the map, filling the window */
        @media (width >= 1200px) {
            body:has(.split-layout) > header,
            .split-layout {
                max-width: none !important;
                padding-inline: 1.5rem !important;
            }

            body:has(.split-layout) > header > div {
                margin-bottom: .75rem !important;
            }

            body:has(.split-layout) > header h1 {
                font-size: 1.75rem;
            }

            .split-layout {
                /* What's left below the title and filters */
                --split-height: max(480px, calc(100dvh - 197px));
            }

            .split-layout .filter-bar > .input-group {
                flex-basis: 12rem;
            }

            .split-layout .map-table-container {
                display: grid;
                grid-template: "table map" var(--split-height) / clamp(615px, 42%, 640px) minmax(0, 1fr);
                column-gap: .75rem;
            }

            .split-layout #map {
                grid-area: map;
                height: 100%;
            }

            .split-layout #courses-table {
                grid-area: table;
                height: 100% !important; /* Tabulator sets its own inline */
                min-width: 0;
                margin: 0;
            }

            .split-layout .tabulator-cell[tabulator-field="properties.certificateId"] {
                font-family: "Roboto Condensed", "Arial Narrow", sans-serif;
                font-size: 15px;
            }

            /* Safari can use the system font's own condensed width, which runs slightly wider */
            @supports (font: -apple-system-body) {
                .split-layout .tabulator-cell[tabulator-field="properties.certificateId"] {
                    font-family: system-ui, -apple-system, sans-serif;
                    font-stretch: condensed;
                    font-size: 14px;
                }
            }

            /* The map key's symbol takes less room than the word, which stays for screen readers */
            .split-layout #courses-table .course-expired {
                display: inline-block;
                width: 14px;
                height: 14px;
                margin: -2px 0 0 6px;
            }

            .split-layout #courses-table .course-expired::before {
                font-size: 10px;
            }

            .split-layout #courses-table .expired-label {
                position: absolute;
                width: 1px;
                height: 1px;
                overflow: hidden;
                clip-path: inset(50%);
            }

            /* The search box covers these */
            .split-layout .tabulator-header-filter {
                display: none;
            }

            .split-layout .maplibregl-popup-content > .course-popup {
                max-height: min(262px, calc(var(--split-height) / 2 - 38px));
            }

            .split-layout .course-list {
                max-height: min(35vh, 220px, calc(var(--split-height) / 2 - 80px));
            }
        }

    `;

    static properties = {
        coursesUrl: {type: String},
        courseLinesUrl: {type: String},
        reviewUrl: {type: String},
        styleUrl: {type: String},
        initialBounds: {type: Array},
        calibrationCourses: {type: Array, state: true},
        filteredCourses: {type: Array, state: true},
        countries: {type: Array, state: true},
        states: {type: Array, state: true},
        locations: {type: Array, state: true},
        features: {type: Array, state: true},
        mapLoaded: {type: Boolean, state: true},
        filters: {type: Array, state: true},
        headerFilters: {type: Array, state: true},
        searchText: {type: String, state: true},
        sorts: {type: Array, state: true},
        openCourse: {type: String, state: true},
        approximateOnly: {type: Boolean, state: true},
        locationReviewEnabled: {type: Boolean, state: true},
        linesOnly: {type: Boolean, state: true},
        reviewMode: {type: Boolean, state: true},
        reviewData: {type: Array, state: true},
        showProposedReviews: {type: Boolean, state: true},
        showAcceptedReviews: {type: Boolean, state: true},
        showStreetLocations: {type: Boolean, state: true},
        showApproximateLocations: {type: Boolean, state: true},
        showExpiredCourses: {type: Boolean, state: true},
        filtersOpen: {type: Boolean, state: true},
        dataLoading: {type: Boolean, state: true},
        geolocationCoordinates: {type: Array, state: true},
        isGeolocationEnabled: {type: Boolean, state: true},
    };

    constructor() {
        super();
        this.calibrationCourses = null;
        this.calibrationCourseLines = null;
        this.reviewData = [];
        this.reviewMode = false;
        this.showProposedReviews = true;
        this.showAcceptedReviews = true;
        this.locationReviewEnabled = false;
        this.linesOnly = false;
        this.showStreetLocations = true;
        this.showApproximateLocations = true;
        this.showExpiredCourses = true;
        this.countries = [];
        this.states = [];
        this.stateCountry = {};
        this.cityStates = {};
        this.filters = [];
        this.headerFilters = [];
        this.searchText = '';
        this.filteredCourses = [];
        this.sorts = [{column: "properties.city", dir: "asc"},
            {column: "properties.region", dir: "asc"}];
        this.locations = [];
        this.mapLoaded = false;
        this.openCourse = undefined;
        this.filtersOpen = false; // only matters on phones, where the location filters collapse
        this.dataLoading = true;
        this.dataLoadingPromise = new Promise(resolve => {
            this.dataLoadingResolve = resolve;
        });
        this.tableLoadingPromise = new Promise(resolve => {
            this.tableLoadingResolve = resolve;
        });
        this.mapLoadingPromise = new Promise(resolve => {
            this.mapLoadingResolve = resolve;
        });
        this.tableContainer = document.createElement("div")
        this.tableContainer.id = "courses-table";
        this.tableContainer.classList.add("table-sm")
        this.tableContainer.classList.toggle('hint-done', sessionStorage.getItem('hintDone') === 'true');
        this.geolocationCoordinates = null;
    }

    createRenderRoot() {
        // LightDOM
        return this;
    }

    connectedCallback() {
        super.connectedCallback()
        const urlParams = new URLSearchParams(window.location.search);
        const visibleByDefault = name => urlParams.get(name) !== 'false';
        this.locationReviewEnabled = urlParams.get('locationReview') === 'true';
        this.reviewMode = this.locationReviewEnabled;
        this.showProposedReviews = visibleByDefault('proposed');
        this.showAcceptedReviews = visibleByDefault('accepted');
        this.showStreetLocations = visibleByDefault('street');
        this.showApproximateLocations = visibleByDefault('approximate');
        this.showExpiredCourses = visibleByDefault('expired');
        this.linesOnly = urlParams.get('linesOnly') === 'true';

        const savedSorts = JSON.parse(sessionStorage.getItem('tableSorts'));
        // Older sessions saved sorts without a column, which can't be restored
        const validSorts = savedSorts?.filter(sort => sort.column) ?? [];
        if (validSorts.length) {
            this.sorts = validSorts;
        }
        const savedFilters = JSON.parse(sessionStorage.getItem('tableFilters'));
        if (savedFilters) {
            this.filters = savedFilters;
        }
        const savedHeaderFilters = JSON.parse(sessionStorage.getItem('tableHeaderFilters'));
        if (savedHeaderFilters) {
            this.headerFilters = savedHeaderFilters;
        }
        this.searchText = sessionStorage.getItem('tableSearch') ?? '';
        // Shared links override session filters. Keep older links' session behavior.
        if (urlParams.has('q') || tableFields.some(name => urlParams.has(name))) {
            this.searchText = urlParams.get('q') ?? '';
            this.headerFilters = tableFields.flatMap(name => {
                const value = urlParams.get(name);
                return value ? [{field: 'properties.' + name, value}] : [];
            });
        }
        this.headerFilters = this.headerFilters.filter(f => !geography.some(name => f.field === "properties." + name));
        for (const name of geography) {
            const value = urlParams.get(name);
            if (value) this.headerFilters.push({field: 'properties.' + name, value});
        }
        const urlHash = location.hash;
        if (urlHash) {
            this.openCourse = urlHash.substring(1);
        }

        this.loadData().then(() => {
            this.dataLoadingResolve(true);
            this.dataLoading = false;
        });
        window.addEventListener("hashchange", () => {
            const urlHash = location.hash;
            if (urlHash !== this.openCourse) {
                this.openCourse = urlHash.substring(1);
            }
        })
        this.approximateOnly = urlParams.get('approximateOnly') === 'true';
        this.filters = this.filters.filter(filter => filter.field !== "properties.approximate");
        if (this.approximateOnly) {
            this.filters.push({field: "properties.approximate", type: "=", value: true});
        }
        this.filters = this.filters.filter(filter =>
            filter.field !== "properties.hasLine" && filter.field !== "properties.expired"
        );
        if (this.linesOnly) {
            this.filters.push({field: "properties.hasLine", type: "=", value: true});
        }
    }

    firstUpdated() {
        // These need the DOM to be fully initialized, which happens sometime after connectedCallback (DOM connection)
        this.initializeMap();
        this.initializeTable();
        Promise.all([this.tableLoadingPromise, this.dataLoadingPromise]).then(() => {
            return this.table.replaceData(this.calibrationCourses)
        }).then(() => {
            this.tableReady = true;
            this.selectOpenCourseRow();
        })
        this.querySelector('#map').addEventListener('click', e => {
            const button = e.target.closest('[data-copy]');
            if (button) this.copyFromButton(button);
        });
        for (const query of [phoneQuery, splitQuery]) {
            query.addEventListener('change', () => this.updateColumnLayout());
        }
        Promise.all([this.mapLoadingPromise, this.tableLoadingPromise, this.dataLoadingPromise]).then(() => {
          this.matchMapToTableData(this.table.getRows("active"))
        })

    }

    async loadData() {
        try {
            const [coursesResponse, courseLinesResponse, reviewResponse] = await Promise.all([
                fetch(this.coursesUrl),
                fetch(this.courseLinesUrl),
                this.locationReviewEnabled && this.reviewUrl ? fetch(this.reviewUrl) : Promise.resolve(null)
            ]);

            if (!coursesResponse.ok) {
                throw new Error(`Failed to fetch course data: ${coursesResponse.status} ${coursesResponse.statusText}`);
            }

            if (!courseLinesResponse.ok) {
                throw new Error(`Failed to fetch course lines data: ${courseLinesResponse.status} ${courseLinesResponse.statusText}`);
            }

            const [coursesData, courseLinesData, reviewData] = await Promise.all([
                coursesResponse.json(),
                courseLinesResponse.json(),
                reviewResponse?.ok ? reviewResponse.json() : Promise.resolve({features: []})
            ]);

            this.calibrationCourses = coursesData.features;
            this.calibrationCourseLines = courseLinesData.features;
            this.reviewData = reviewData.features;

            // Some approximate catalog rows have no imported coordinate and are therefore
            // absent from calibration_courses.geojson. Once map review finds a candidate,
            // include a lightweight course row so the review table can display and filter it.
            if (this.reviewMode) {
                const courseIds = new Set(this.calibrationCourses.map(
                    feature => feature.properties.certificateId
                ));
                const reviewOnlyCourses = this.reviewData
                    .filter(feature => feature.properties.role === 'review')
                    .filter(feature => !courseIds.has(feature.properties.certificateId))
                    .map(feature => ({
                        type: 'Feature',
                        geometry: {
                            type: 'Point',
                            coordinates: feature.properties.reviewCoordinates,
                        },
                        properties: {
                            ...feature.properties,
                            nameAbbreviated: feature.properties.name,
                            approximate: true,
                        },
                    }));
                this.calibrationCourses.push(...reviewOnlyCourses);
            }

            this.processData();
        } catch (error) {
            console.error('Error loading calibration courses data:', error);
            this.renderError(error);
        } finally {
            this.filteredCourses = this.calibrationCourses;
            this.dataLoading = false;
        }
    }

    processData() {
        const countriesSet = new Set();
        const statesSet = new Set();
        const locationsSet = new Set();
        const stateCountry = {};
        const cityStates = {};
        const currentYear = new Date().getFullYear();
        const coursesWithLines = new Set(
            this.calibrationCourseLines.map(line => line.properties.certificateId)
        );

        for (const [id, course] of Object.entries(this.calibrationCourses)) {
            // Extract state and location information for dropdowns
            const properties = course.properties;
            if (!properties.state) {
                const prefix = properties.certificateId.split('-')[0];
                properties.country = FOREIGN_CERTIFICATE_COUNTRIES[prefix] ?? properties.country;
            }
            properties.region = regionName(properties.state, properties.country);
            if (properties.country) {
                countriesSet.add(properties.country);
            }
            if (properties.state) {
                statesSet.add(properties.state);
                if (properties.country) {
                    stateCountry[properties.state] = properties.country;
                }
            }

            if (properties.city) {
                locationsSet.add(properties.city);
                if (properties.state) {
                    (cityStates[properties.city] ??= new Set()).add(properties.state);
                }
            }

            // Prefer a server-computed year (all new data, US and Canadian).
            // Otherwise fall back to parsing it out of the certificateId:
            // US-style ids start with letters then a 2-digit year (AK13003FW),
            // Canadian ids start with a province code then a 4-digit year (ON-2025-017-LJJL).
            let courseYear = properties.year;
            if (courseYear == null) {
                const usYearMatch = properties.certificateId.match(/^[A-Za-z]+(\d{2})/);
                if (usYearMatch && usYearMatch[1]) {
                    courseYear = parseInt("20" + usYearMatch[1]);
                } else {
                    const caYearMatch = properties.certificateId.match(/^[A-Z]{2}-(\d{4})-/);
                    if (caYearMatch && caYearMatch[1]) {
                        courseYear = parseInt(caYearMatch[1]);
                    } else {
                        // Handle the case where no matching pattern is found
                        console.warn("Could not extract year from certificateId:", properties.certificateId);
                    }
                }
            }
            if (courseYear != null) {
                course.properties.year = courseYear;
                course.properties.expiresYear = properties.expires ?? courseYear + 10;
                course.properties.expired = currentYear > course.properties.expiresYear;
            }
            course.properties.courseLengthMeters = course.properties.courseLength
            if (course.properties.units === "ft") {
                course.properties.courseLengthMeters = course.properties.courseLength * .3048
            }
            course.properties.hasLine = coursesWithLines.has(properties.certificateId);
        }

        // Lets the map style draw expired lines like expired points
        const expiredIds = new Set(this.calibrationCourses
            .filter(course => course.properties.expired)
            .map(course => course.properties.certificateId));
        for (const line of this.calibrationCourseLines) {
            line.properties.expired = expiredIds.has(line.properties.certificateId);
        }

        this.countries = [...countriesSet].sort((a, b) =>
            (COUNTRY_NAMES[a] ?? a).localeCompare(COUNTRY_NAMES[b] ?? b));
        this.states = [...statesSet].sort((a, b) =>
            regionName(a, stateCountry[a]).localeCompare(regionName(b, stateCountry[b])));
        this.stateCountry = stateCountry;
        this.cityStates = cityStates;
        this.locations = [...locationsSet].sort();
    }

    initializeMap() {
        // Get saved map state or use defaults
        const savedCenter = JSON.parse(sessionStorage.getItem('mapCenter'));
        const view = savedCenter
            ? {center: savedCenter, zoom: Number(sessionStorage.getItem('mapZoom')) || 2}
            : {bounds: this.initialBounds};
        const pitch = Number(sessionStorage.getItem('mapPitch')) || 0;
        const bearing = Number(sessionStorage.getItem('mapBearing')) || 0;

        const container = this.querySelector('#map');
        try {
            this.map = new maplibregl.Map({
                container,
                style: this.styleUrl,
                ...view,
                pitch,
                bearing,
                maxZoom: 18
            });
        } catch (error) {
            // MapLibre throws without WebGL2. The table and filters still work without a map.
            console.error('Error creating map:', error);
            const message = document.createElement('p');
            message.className = 'd-flex h-100 align-items-center justify-content-center text-center bg-2 rounded p-4 mb-0';
            message.setAttribute('role', 'status');
            message.textContent = "The map couldn't be displayed. It needs WebGL2, which may be turned off or unsupported in this browser.";
            container.replaceChildren(message);
            this.tableContainer.classList.add('hint-done'); // Course details open on the map
            return;
        }

        this.map.addControl(new maplibregl.NavigationControl(), 'top-right');
        this.map.addControl(new maplibregl.FullscreenControl(), 'top-right');
        const coordinateOverlay = new CoordinateOverlayControl(()=> {
            return this.geolocationCoordinates
        })
        this.map.addControl(coordinateOverlay, 'bottom-left');
        const geolocateControl = new maplibregl.GeolocateControl({
            positionOptions: {enableHighAccuracy: true},
            trackUserLocation: true
        })
        this.map.addControl(geolocateControl, 'top-right');

        // Line measure tool. Courses are a few hundred meters, which is the length that
        // matters here, so stay in meters until the line is long enough that the digits
        // stop being readable.
        const measureControl = new MaplibreMeasureControl({
            modes: ['render', 'linestring', 'select', 'delete'],
            measureUnitType: 'metric',
            distanceUnit: (meters) => meters < 2000
                ? {distance: Math.round(meters * 10) / 10, unit: 'm'}
                : {distance: Math.round(meters / 10) / 100, unit: 'km'},
            distancePrecision: 1
        });
        // The plugin's label layers carry no text-font, so they fall back to Open Sans,
        // which the OpenFreeMap glyph endpoint used by our style doesn't serve.
        measureControl.fontGlyphs = ['Noto Sans Regular'];
        this.map.addControl(measureControl, 'top-right');

        // Terra Draw sits on the same canvas as the course layers, so a click meant for a
        // measurement vertex also hits whatever course is underneath. Suppress the course
        // popups and hover cursor whenever a draw mode is active ('static' means idle).
        this.isMeasuring = () => {
            const terraDraw = measureControl.getTerraDrawInstance();
            return !!terraDraw && terraDraw.enabled && terraDraw.getMode() !== 'static';
        };

        this.frameControl = new FrameControl();
        this.map.addControl(this.frameControl);

        const mapTheme = new MapTheme(this.map);
        this.map.once('style.load', () => {
            mapTheme.apply();
            new MutationObserver(() => mapTheme.apply())
                .observe(document.documentElement, {attributeFilter: ['data-bs-theme']});
        });

        // Set up event listeners after map loads
        this.map.on('load', () => {
            // Create popup for displaying course information
            this.popup = new maplibregl.Popup({
                closeButton: true,
                closeOnClick: false,
                className: 'course-popup',
                focusAfterOpen: false,
                offset: 12,
                maxWidth: '280px'
            });
            this.popup.on("close", () => {
                this.openCourse = undefined;
            })

            // Separate popup for review proposals: evidence text can be long, so this one
            // scrolls internally (see .review-popup CSS) and lets maplibre auto-pick an anchor
            // that keeps it inside the map instead of the fixed left anchor used for course popups.
            this.reviewPopup = new maplibregl.Popup({
                closeButton: true,
                closeOnClick: false,
                className: 'course-popup review-popup',
                focusAfterOpen: false,
                maxWidth: '320px'
            });

            const pointLayerIds = ['overview-point', 'overview-point-expired', 'unclustered-point'];

            this.map.addSource('location-review', {
                type: 'geojson',
                data: {type: 'FeatureCollection', features: []}
            });
            this.map.addLayer({
                id: 'location-review-connectors',
                type: 'line',
                source: 'location-review',
                filter: ['==', ['get', 'role'], 'connector'],
                paint: {
                    'line-color': '#F59E0B',
                    'line-width': 2,
                    'line-dasharray': [2, 2],
                    'line-opacity': 0.85
                }
            });
            this.map.addLayer({
                id: 'location-review-originals',
                type: 'circle',
                source: 'location-review',
                filter: ['==', ['get', 'role'], 'original-marker'],
                paint: {
                    'circle-color': '#AB2129',
                    'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 4, 10, 7],
                    'circle-opacity': ['case',
                        ['==', ['get', 'originalApproximate'], true], 0, 1],
                    'circle-stroke-color': '#AB2129',
                    'circle-stroke-width': ['case',
                        ['==', ['get', 'originalApproximate'], true], 2, 0],
                    'circle-stroke-opacity': 1
                }
            });
            this.map.addLayer({
                id: 'location-review-proposal-lines',
                type: 'line',
                source: 'location-review',
                filter: ['all', ['==', ['get', 'role'], 'review'], ['==', ['geometry-type'], 'LineString']],
                paint: {
                    'line-color': ['match', ['get', 'reviewStatus'], 'accepted', '#198754', '#087EA4'],
                    'line-width': 4,
                    'line-opacity': 0.9
                }
            });
            this.map.addLayer({
                id: 'location-review-proposals',
                type: 'circle',
                source: 'location-review',
                filter: ['any',
                    ['==', ['get', 'role'], 'review'],
                    ['==', ['get', 'role'], 'review-marker']],
                paint: {
                    'circle-color': ['match', ['get', 'reviewStatus'], 'accepted', '#198754', '#087EA4'],
                    'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 4, 10, 7],
                    'circle-opacity': ['case',
                        ['==', ['get', 'proposedApproximate'], true], 0, 1],
                    'circle-stroke-color': ['match', ['get', 'reviewStatus'], 'accepted', '#198754', '#087EA4'],
                    'circle-stroke-width': ['case',
                        ['==', ['get', 'proposedApproximate'], true], 2, 0],
                    'circle-stroke-opacity': 1
                }
            });
            this.map.addLayer({
                id: 'location-review-expired-labels',
                type: 'symbol',
                source: 'location-review',
                filter: ['all',
                    ['any',
                        ['==', ['get', 'role'], 'review'],
                        ['==', ['get', 'role'], 'review-marker']],
                    ['==', ['geometry-type'], 'Point'],
                    ['==', ['get', 'expired'], true]],
                layout: {
                    'text-field': 'X',
                    'text-line-height': 1,
                    'text-allow-overlap': true,
                    'text-ignore-placement': true,
                    'text-font': ['Noto Sans Bold'],
                    'text-size': ['interpolate', ['linear'], ['zoom'], 2, 7, 10, 12]
                },
                paint: {
                    'text-color': ['case',
                        ['==', ['get', 'proposedApproximate'], true],
                        ['match', ['get', 'reviewStatus'], 'accepted', '#198754', '#087EA4'],
                        '#FFFFFF']
                }
            });

            mapTheme.apply(); // to the review layers

            const reviewProposalLayerIds = ['location-review-proposals', 'location-review-proposal-lines'];
            reviewProposalLayerIds.forEach(layerId => this.map.on('mouseenter', layerId, () => {
                this.map.getCanvas().style.cursor = 'pointer';
            }));
            reviewProposalLayerIds.forEach(layerId => this.map.on('mouseleave', layerId, () => {
                this.map.getCanvas().style.cursor = '';
            }));
            const showReviewProposal = (e) => {
                if (this.isMeasuring()) return;
                const feature = e.features[0];
                const popupNode = document.createElement('div');
                popupNode.className = 'course-popup';
                popupNode.innerHTML = reviewFeatureToDescription(feature);
                this.reviewPopup
                    .setLngLat(feature.geometry.type === 'Point'
                        ? feature.geometry.coordinates
                        : feature.properties.reviewCoordinates)
                    .setDOMContent(popupNode)
                    .addTo(this.map);
            };
            reviewProposalLayerIds.forEach(layerId => this.map.on('click', layerId, showReviewProposal));

            // Show popup on hover
            const showPointPopup = (e) => {
                if (this.isMeasuring()) return;
                this.map.getCanvas().style.cursor = 'pointer';
                if (this.openCourse) return;

                const feature = e.features[0];
                const coordinates = feature.geometry.coordinates.slice();

                const popupNode = document.createElement('div');
                popupNode.className = 'course-popup';
                const matchingLine = this.calibrationCourseLines.find(line => line.properties.certificateId === feature.properties.certificateId);
                // Render the HTML description into the node
                const description = featureToDescription(feature, matchingLine);
                popupNode.innerHTML = description;

                this.popup
                    .setLngLat(coordinates)
                    .setDOMContent(popupNode)
                if (!this.popup.isOpen()) {
                    this.popup.addTo(this.map)
                }
            };

            // Hide popup on mouse leave
            const hidePointPopup = () => {
                if (this.isMeasuring()) return;
                this.map.getCanvas().style.cursor = '';
                if (this.openCourse) return;
                this.popup.remove();
            };

            // Pin popup on click
            const pinPointPopup = (e) => {
                if (this.isMeasuring()) return;
                const clickedId = e.features[0].properties.certificateId;
                if (this.openCourse === clickedId) return;
                // updated() opens the popup. The point is already in view, so leave the camera alone.
                this.keepCameraForCourse = clickedId;
                this.openCourse = clickedId;
            };

            // Listening to the layers together makes the topmost point win where they overlap
            this.map.on('mouseenter', pointLayerIds, showPointPopup);
            this.map.on('mouseleave', pointLayerIds, hidePointPopup);
            this.map.on('click', pointLayerIds, pinPointPopup);

            // Handle cluster clicks
            this.map.on('click', 'clusters', (e) => {
                if (this.isMeasuring()) return;
                this.openCourse = undefined;
                const features = this.map.queryRenderedFeatures(e.point, {
                    layers: ['clusters']
                });

                const clusterId = features[0].properties.cluster_id;
                const coursesSource = this.map.getSource('course-points')
                coursesSource.getClusterExpansionZoom(
                    clusterId
                ).then((clusterExpansionZoom) => {
                    this.map.easeTo({
                        center: features[0].geometry.coordinates,
                        zoom: clusterExpansionZoom
                    });
                    if (clusterExpansionZoom <= this.map.getMaxZoom()) {
                        return
                    }
                    // The default limit is 10 leaves
                    coursesSource.getClusterLeaves(clusterId, features[0].properties.point_count, 0).then((leaves) => {
                        const coordinates = features[0].geometry.coordinates;

                        leaves = leaves.sort((a, b) => b.properties.year - a.properties.year)
                        const courseLines = leaves.map(leave => {
                            return this.calibrationCourseLines.find(line => line.properties.certificateId === leave.properties.certificateId);
                        });
                        const popupNode = document.createElement('div');
                        popupNode.className = 'course-popup';
                        popupNode.innerHTML = courseListToDescription(leaves, courseLines);

                        this.popup
                            .setLngLat(coordinates)
                            .setDOMContent(popupNode)
                        if (!this.popup.isOpen()) {
                            this.popup.addTo(this.map)
                        }
                    })

                });
            });

            // Change cursor on cluster hover
            this.map.on('mouseenter', 'clusters', () => {
                this.map.getCanvas().style.cursor = 'pointer';
            });

            this.map.on('mouseleave', 'clusters', () => {
                this.map.getCanvas().style.cursor = '';
            });

            geolocateControl.on('geolocate', (e) => {
                this.geolocationCoordinates = e.coords
                coordinateOverlay.update(e.coords);
            })


            this.frameControl.container.addEventListener('click', () => {
                this.zoomToFilteredFeatures();
            });

            // Right-click / Long-press GPS popup
            this.map.on('contextmenu', (e) => {
                const coordinates = e.lngLat;
                const popupNode = document.createElement('div');
                popupNode.innerHTML = this._formatCoordsForPopup(coordinates);

                new maplibregl.Popup()
                    .setLngLat(coordinates)
                    .setDOMContent(popupNode)
                    .addTo(this.map);
            });

            // Long-press detection for mobile
            let touchTimer;
            this.map.on('touchstart', (e) => {
                if (e.points.length !== 1) return;
                touchTimer = setTimeout(() => {
                    const coordinates = e.lngLat;
                    const popupNode = document.createElement('div');
                    popupNode.innerHTML = this._formatCoordsForPopup(coordinates);

                    new maplibregl.Popup()
                        .setLngLat(coordinates)
                        .setDOMContent(popupNode)
                        .addTo(this.map);
                }, 600);
            });

            this.map.on('touchend', () => {
                clearTimeout(touchTimer);
            });

            this.map.on('touchmove', () => {
                clearTimeout(touchTimer);
            });
        });

        // Save map state on move
        this.map.on('moveend', () => {
            sessionStorage.setItem('mapCenter', JSON.stringify(this.map.getCenter()));
            sessionStorage.setItem('mapZoom', JSON.stringify(this.map.getZoom()));
            sessionStorage.setItem('mapPitch', JSON.stringify(this.map.getPitch()));
            sessionStorage.setItem('mapBearing', JSON.stringify(this.map.getBearing()));
        });

        this.map.once('idle', () => {
            this.mapLoaded = true;
            this.mapLoadingResolve(true);
        })
    }

    _formatCoordsForPopup(lngLat) {
        const lat = lngLat.lat;
        const lng = lngLat.lng;
        return `
            <div class="p-2">
                <strong>GPS Coordinates</strong><br>
                ${lat.toFixed(6)}, ${lng.toFixed(6)}<br>
                <span class="fg-2 small">
                    ${this._toDMS(lat, 'NS')} ${this._toDMS(lng, 'EW')}
                </span>
            </div>
        `;
    }

    _toDMS(deg, axis) {
        const abs = Math.abs(deg);
        const d = Math.floor(abs);
        const mFloat = (abs - d) * 60;
        const m = Math.floor(mFloat);
        const sFloat = (mFloat - m) * 60;
        const s = sFloat.toFixed(1);

        const dir = deg >= 0 ? axis[0] : axis[1];
        return `${d}° ${m}' ${s}" ${dir}`;
    }

    initializeTable() {
        // Tabulator ellipsizes overflowing cells; the title keeps the full value available
        const truncatedText = cell => {
            const text = escapeHtml(cell.getValue());
            return `<span title="${text}">${text}</span>`;
        };
        const {hidden, widths} = tableLayouts[this.tableLayout];
        // Widths are explicit because Tabulator only measures the rows it has rendered so far
        this.table = new Tabulator(this.tableContainer, {
            index: "properties.certificateId",
            data: [],
            pagination: true,
            paginationSize: 15,
            height: "500px",
            layout: "fitDataStretch",
            paginationSizeSelector: [10, 15, 25, 50, 100],
            placeholder: "No Data Available",
            groupBy: this.reviewMode ? undefined : "properties.region", // Group by state, except when reviewing proposals
            groupHeader: function (value, count) {
                return `${escapeHtml(value)} <span class="fg-2">(${count} ${count === 1 ? 'course' : 'courses'})</span>`;
            },
            groupToggleElement: "header",
            initialSort: this.sorts,
            initialFilter: this.filters,
            initialHeaderFilter: this.headerFilters,
            footerElement: "<footer class='tabulator-footer fg-2 fw-normal'><span>Showing <span id='after-filter-count'></span> of <span id='course-count'></span> courses</span> <span class='select-hint'>· <span class='hint-wide'>Select one</span><span class='hint-phone'>Tap</span> for details</span></footer>",
            columns: [
                {
                    title: "Certificate",
                    width: widths['Certificate'],
                    visible: !hidden.includes('Certificate'),
                    field: "properties.certificateId",
                    sorter: "string",
                    headerSort: true,
                    headerFilter: true,
                    formatter: function (cell) {
                        const data = cell.getRow().getData();
                        const id = data.properties.certificateId;
                        const link = data.properties.certificateLink || `https://www.certifiedroadraces.com/certificate?type=c&id=${id}`;
                        return id ? `<a href="${link}" target="_blank" data-goatcounter-click="ext-cert-${data.properties.certificateId}">${id}</a>` : "";
                    }
                },
                {
                    title: "Course Name",
                    field: "properties.nameAbbreviated",
                    sorter: "string",
                    headerSort: false,
                    headerFilter: true,
                    formatter: function (cell) {
                        const {name, nameAbbreviated, city} = cell.getRow().getData().properties;
                        return `<span class="course-name" title="${escapeHtml(name)}">${escapeHtml(nameAbbreviated)}</span>` +
                            `<span class="course-city fg-2">${escapeHtml(city)}</span>`;
                    },
                    width: widths['Course Name']
                },
                ...(this.reviewMode ? [{
                    title: "Status",
                    field: "properties.certificateId",
                    sorter: (_a, _b, aRow, bRow) => this.getReviewStatus(
                        aRow.getData().properties.certificateId
                    ).localeCompare(this.getReviewStatus(bRow.getData().properties.certificateId)),
                    headerSort: true,
                    formatter: (cell) => this.getReviewStatus(
                        cell.getRow().getData().properties.certificateId
                    ) === 'accepted' ? 'Accepted' : 'Proposed'
                }, {
                    title: "Pre",
                    field: "properties.certificateId",
                    sorter: false,
                    headerSort: false,
                    formatter: (cell) => {
                        const review = this.getReviewFeature(
                            cell.getRow().getData().properties.certificateId
                        );
                        const expired = Boolean(cell.getRow().getData().properties.expired);
                        return review?.properties.originalCoordinates
                            ? `<span class='review-key ${review.properties.originalApproximate ? 'review-key-original-approximate review-key-approximate' : 'review-key-original'} ${expired ? 'review-key-expired' : ''}' title='Original ${review.properties.originalApproximate ? 'approximate' : 'precise'} location${expired ? ' (expired)' : ''}' aria-label='Original ${review.properties.originalApproximate ? 'approximate' : 'precise'} location${expired ? ' (expired)' : ''}'></span>`
                            : "";
                    }
                }, {
                    title: "Post",
                    field: "properties.certificateId",
                    sorter: false,
                    headerSort: false,
                    formatter: (cell) => {
                        const review = this.getReviewFeature(
                            cell.getRow().getData().properties.certificateId
                        );
                        if (!review) return "";
                        const accepted = review.properties.reviewStatus === 'accepted';
                        const approximate = Boolean(review.properties.proposedApproximate);
                        const expired = Boolean(cell.getRow().getData().properties.expired);
                        const label = `${accepted ? 'Accepted' : 'Proposed'} ${approximate ? 'approximate' : 'precise'} location${expired ? ' (expired)' : ''}`;
                        return `<span class='review-key ${accepted ? 'review-key-accepted' : 'review-key-proposed'} ${approximate ? 'review-key-approximate' : ''} ${expired ? 'review-key-expired' : ''}' title='${label}' aria-label='${label}'></span>`;
                    }
                }, {
                    title: "Displacement",
                    field: "properties.certificateId",
                    sorter: (_a, _b, aRow, bRow) => {
                        const aMeters = this.getDisplacementMeters(aRow.getData().properties.certificateId);
                        const bMeters = this.getDisplacementMeters(bRow.getData().properties.certificateId);
                        return (aMeters ?? -1) - (bMeters ?? -1);
                    },
                    headerSort: true,
                    formatter: (cell) => {
                        const meters = this.getDisplacementMeters(cell.getRow().getData().properties.certificateId);
                        return meters === null ? "" : formatDisplacement(meters);
                    }
                }, {
                    title: "Line",
                    field: "properties.certificateId",
                    sorter: (_a, _b, aRow, bRow) => Number(
                        this.hasReviewLine(aRow.getData().properties.certificateId)
                    ) - Number(this.hasReviewLine(bRow.getData().properties.certificateId)),
                    headerSort: true,
                    formatter: (cell) => this.hasReviewLine(
                        cell.getRow().getData().properties.certificateId
                    ) ? "Yes" : ""
                }] : []),
                {
                    title: "City", field: "properties.city", headerSort: false, width: widths['City'],
                    visible: !hidden.includes('City'),
                    formatter: truncatedText,
                    headerFilter: true, headerFilterFunc: "="
                },
                {
                    title: "State/Province", field: "properties.state", headerSort: false,
                    headerFilter: true, headerFilterFunc: "=",
                    visible: this.reviewMode // otherwise shown by the group headings
                },
                {
                    title: "Region",
                    field: "properties.region",
                    sorter: "string",
                    visible: false
                }, // just for grouping and sorting
                {
                    title: "Country",
                    field: "properties.country",
                    sorter: "string",
                    headerSort: false,
                    headerFilter: true,
                    headerFilterFunc: "=",
                    visible: false
                }, // just for filtering on
                {
                    title: "Length",
                    field: "properties.courseLengthMeters",
                    sorter: "number",
                    headerSort: true,
                    hozAlign: "right",
                    headerHozAlign: "right",
                    cssClass: "length-column",
                    formatter: function (cell) {
                        const {courseLength, units, hasLine, expired} = cell.getRow().getData().properties;
                        const length = `${courseLength} ${units}`;
                        return hasLine ? markMeasuredLine(length, expired) : length;
                    }
                },
                {
                    title: "Measurer",
                    visible: !hidden.includes('Measurer'),
                    field: "properties.measurer",
                    sorter: "string",
                    width: 180,
                    formatter: truncatedText,
                    headerSort: true,
                    headerFilter: true
                },
                {
                    title: "Expires",
                    minWidth: 85,
                    width: widths['Expires'],
                    field: "properties.expiresYear",
                    sorter: "number",
                    headerSort: true,
                    formatter: cell => cell.getRow().getData().properties.expired
                        ? `<span class="fg-2"><span class="expired-label">Expired </span><span class="expired-year">${cell.getValue()}</span><span class="course-expired" title="Expired"></span></span>`
                        : cell.getValue() ?? ''
                },
                {
                    title: "Expired",
                    field: "properties.expired",
                    sorter: "string",
                    headerSort: true,
                    headerFilter: true,
                    visible: false
                }, // just for filtering on
                {
                    title: "Approximate",
                    field: "properties.approximate",
                    sorter: "string",
                    headerSort: false,
                    headerFilter: true,
                    visible: false
                }, // just for filtering on
                {
                    title: "Has Line",
                    field: "properties.hasLine",
                    sorter: "boolean",
                    visible: false
                }, // query-param filter only
                {
                    title: "Issued",
                    field: "properties.year",
                    sorter: "string",
                    headerSort: true,
                    headerFilter: true,
                    visible: !hidden.includes('Issued')
                },
                {
                    title: "Actions",
                    minWidth: 145,
                    visible: !hidden.includes('Actions'),
                    formatter: function (cell) {
                        const data = cell.getRow().getData();
                        if (data.properties.approximate) {
                            return ''
                        }
                        return `
                <div class="d-flex gap-2">
                <a href="https://www.google.com/maps/place/${data.geometry.coordinates[1]},${data.geometry.coordinates[0]}" target="_blank" class="fg-2">
                   Map
                </a>
                <a href="https://www.google.com/maps/dir/?api=1&destination=${data.geometry.coordinates[1]},${data.geometry.coordinates[0]}&travelmode=driving" target="_blank" class="fg-2">
                   Directions
                </a>
                </div>
             `;
                    },
                    headerSort: false,
                    hozAlign: "center"
                }
            ]
        });

        // Handle row clicks to fly map to location
        this.table.on("rowClick", (e, row) => {
            if (e.target.closest('a')) return; // Let certificate and map links just be links
            this.map?.getContainer().scrollIntoView({behavior: 'smooth', block: 'nearest'});
            const rowData = row.getData();
            const center = rowData.geometry.coordinates;
            this.openCourse = rowData.properties.certificateId;
            this.map?.flyTo({
                center: center,
                zoom: 15,
                offset: this.courseOffset,
                duration: 2500
            });
        });

        // Update map when table is filtered
        this.table.on("dataFiltered", (filters, rows) => {
            this.table.footerManager.element.querySelector("#course-count").innerText = this.table.getData().length.toLocaleString();
            this.table.footerManager.element.querySelector("#after-filter-count").innerText = rows.length.toLocaleString();
            this.scheduleMapToTableData()

            const activeHeaderFilters = this.table.getHeaderFilters();
            const previousState = this.selectedState;
            const previousCity = this.selectedLocation;
            const previousCountry = this.selectedCountry;
            this.headerFilters = activeHeaderFilters;
            const stateChanged = previousState !== this.selectedState;
            if (stateChanged && previousCity && this.selectedLocation === previousCity) {
                // Wait for Tabulator to finish replacing the active rows before filtering again.
                queueMicrotask(() => this.table.setHeaderFilterValue("properties.city", ""));
                return;
            }
            if (this.mapLoaded && (stateChanged || previousCity !== this.selectedLocation ||
                    previousCountry !== this.selectedCountry)) {
                this.pendingFilterZoom = true;
            }

            sessionStorage.setItem('tableFilters', JSON.stringify(this.filters));
            sessionStorage.setItem('tableHeaderFilters', JSON.stringify(this.headerFilters));
            sessionStorage.setItem('tableSearch', this.searchText);
            this.syncFilterSearchParams();
        });

        this.table.on('dataSorted', (sorters) => {
            // Review-only columns share one field, so their sorts can't be told apart when restored
            if (this.reviewMode) return;
            sessionStorage.setItem('tableSorts', JSON.stringify(
                sorters.map(({field, dir}) => ({column: field, dir}))
            ));
        });

        this.table.on("tableBuilt", () => {
            this.legendFilter = data => {
                const properties = data.properties;
                const locationTypeVisible = properties.approximate
                    ? this.showApproximateLocations
                    : this.showStreetLocations;
                return locationTypeVisible && (this.showExpiredCourses || !properties.expired);
            };
            this.table.addFilter(this.legendFilter);
            this.table.addFilter(data => this.matchesSearch(data.properties));

            if (this.reviewMode) {
                this.table.addFilter(data => this.getReviewFeature(data.properties.certificateId) !== undefined);
                this.applyReviewVisibilityFilter();
            }

            this.tableLoadingResolve(true);
        })
    }

    get tableLayout() {
        if (phoneQuery.matches) return 'phone';
        // Reviewing needs the extra columns, so its table stays full width below the map
        return splitQuery.matches && !this.reviewMode ? 'split' : 'full';
    }

    updateColumnLayout() {
        const {hidden, widths} = tableLayouts[this.tableLayout];
        for (const column of this.table.getColumns()) {
            const {title} = column.getDefinition();
            if (widths[title]) column.setWidth(widths[title]);
            if (!responsiveColumns.includes(title)) continue;
            if (hidden.includes(title)) column.hide();
            else column.show();
        }
        this.table.redraw(true);
    }

    // The shorter phone map needs the course below center so the popup fits above it
    get courseOffset() {
        return phoneQuery.matches ? [0, 88] : [0, 0];
    }

    selectOpenCourseRow() {
        if (!this.tableReady) return;
        this.table.deselectRow();
        const row = this.openCourse && this.table.getRows("active").find(row =>
            row.getData().properties.certificateId === this.openCourse);
        if (!row) return;
        row.select();
        // Rejects when the row's group is collapsed, which is fine
        this.table.scrollToRow(row, "center", false).catch(() => {});
    }

    async copyFromButton(button) {
        try {
            await navigator.clipboard.writeText(button.dataset.copy);
            button.textContent = 'Copied';
        } catch {
            button.textContent = 'Failed';
        }
        setTimeout(() => button.textContent = 'Copy', 2000);
    }

    matchMapToTableData(rows) {
        this.filteredCourses = rows.map(row => row.getData());
        // isStyleLoaded() also goes false during tile requests after a zoom.
        // Initial map readiness replays the active rows in firstUpdated().
        if (!this.mapLoaded) return;
        if (!this.calibrationCourses || !this.calibrationCourseLines || !this.map || !this.table) return;
        // Extract the IDs of all visible rows after filtering
        const visibleRowIds = rows.map(row => row.getData().properties.certificateId);
        this.matchMapToCourseIds(visibleRowIds);
    }

    scheduleMapToTableData() {
        clearTimeout(this.mapFilterUpdateTimer);
        this.mapFilterUpdateTimer = setTimeout(() => {
            // Header filters may be applied in several steps. Read the settled table
            // instead of using a transient row set from an earlier dataFiltered event.
            this.matchMapToTableData(this.table.getRows("active"));
            if (this.pendingFilterZoom) {
                this.pendingFilterZoom = false;
                this.zoomToFilteredFeatures(this.filteredCourses);
            }
        }, 0);
    }

    getDisplacementMeters(certificateId) {
        const feature = this.getReviewFeature(certificateId);
        return feature ? feature.properties.distanceMeters : null;
    }

    hasReviewLine(certificateId) {
        return this.reviewData.some(feature =>
            feature.properties.role === 'review' &&
            feature.properties.certificateId === certificateId &&
            feature.geometry.type === 'LineString'
        );
    }

    getReviewFeature(certificateId) {
        return this.reviewData.find(feature =>
            feature.properties.role === 'review' && feature.properties.certificateId === certificateId
        );
    }

    getReviewStatus(certificateId) {
        return this.getReviewFeature(certificateId)?.properties.reviewStatus || '';
    }

    applyReviewVisibilityFilter() {
        if (this.reviewVisibilityFilter) {
            this.table?.removeFilter(this.reviewVisibilityFilter);
            this.reviewVisibilityFilter = undefined;
        }
        this.reviewVisibilityFilter = data => {
            const status = this.getReviewStatus(data.properties.certificateId);
            return (status === 'pending' && this.showProposedReviews) ||
                (status === 'accepted' && this.showAcceptedReviews);
        };
        this.table?.addFilter(this.reviewVisibilityFilter);
    }

    matchMapToCourseIds(visibleRowIds) {
        const reviewIds = new Set(this.reviewData
            .filter(feature => feature.properties.role === 'review')
            .map(feature => feature.properties.certificateId));
        const coursesById = new Map(this.calibrationCourses.map(feature =>
            [feature.properties.certificateId, feature]
        ));
        const mapRowIds = this.reviewMode
            ? visibleRowIds.filter(certificateId => reviewIds.has(certificateId))
            : visibleRowIds;
        // Filter the map features to only show those that match the visible rows
        const filteredFeatures = this.calibrationCourses.filter(feature =>
            mapRowIds.includes(feature.properties.certificateId)
        );
        const mapPointFeatures = this.reviewMode
            ? filteredFeatures.filter(feature => !reviewIds.has(feature.properties.certificateId))
            : filteredFeatures;


        const filteredLineFeatures = this.calibrationCourseLines.filter(feature =>
            mapRowIds.includes(feature.properties.certificateId)
        );

        // Update the map source with the filtered features
        ["course-points", "course-points-overview"].forEach(sourceId => {
            this.map.getSource(sourceId).setData({
                type: 'FeatureCollection',
                features: mapPointFeatures
            });
        });
        this.map.getSource("course-lines").setData({
            type: 'FeatureCollection',
            features: filteredLineFeatures
        });
        this.map.getSource('location-review')?.setData({
            type: 'FeatureCollection',
            features: this.reviewMode
                ? this.reviewData
                    .filter(feature => mapRowIds.includes(feature.properties.certificateId))
                    .map(feature => {
                        const course = coursesById.get(feature.properties.certificateId);
                        return {
                            ...feature,
                            properties: {
                                ...feature.properties,
                                expired: Boolean(course?.properties.expired),
                            },
                        };
                    })
                : []
        });
    }

    zoomToFilteredFeatures(visibleRows = this.table.getData("active")) {
        if (visibleRows.length > 0) {
            const bounds = new maplibregl.LngLatBounds();
            visibleRows.forEach(course => {
                bounds.extend(course.geometry.coordinates);
            });

            this.map.fitBounds(bounds, {
                padding: 50,
                maxZoom: 15 // a single match would otherwise zoom in all the way
            });
        }
    }

    headerValue(name) {
        return this.headerFilters.find(f => f.field === 'properties.' + name)?.value ?? "";
    }

    get selectedCountry() { return this.headerValue('country'); }
    get selectedState() { return this.headerValue('state'); }
    get selectedLocation() { return this.headerValue('city'); }

    get locationFilterCount() {
        return [this.selectedCountry, this.selectedState, this.selectedLocation].filter(Boolean).length;
    }

    get extraFilters() {
        return tableFields.filter(name => this.headerValue(name));
    }

    // Every word has to appear somewhere, so "boling anniston" works
    matchesSearch({name, nameAbbreviated, certificateId, measurer, city}) {
        const words = this.searchText.toLowerCase().split(/\s+/).filter(Boolean);
        if (!words.length) return true;
        const text = [name, nameAbbreviated, certificateId, measurer, city].join(' ').toLowerCase();
        return words.every(word => text.includes(word));
    }

    handleSearchInput(e) {
        this.searchText = e.target.value;
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => {
            this.pendingFilterZoom = this.mapLoaded && Boolean(this.searchText.trim());
            this.table.refreshFilter();
        }, 300);
    }

    handleCountryChange(e) {
        this.table.setHeaderFilterValue("properties.city", "");
        this.table.setHeaderFilterValue("properties.state", "");
        this.table.setHeaderFilterValue("properties.country", e.target.value);
    }

    handleLocationChange(e) {
        const input = e.target;
        const value = input.value.trim().toLowerCase();
        const city = this.visibleCities.find(city => city.toLowerCase() === value);
        input.value = city ?? (value ? this.selectedLocation : "");
        this.table.setHeaderFilterValue("properties.city", input.value);
    }

    removeViewFilter(name) {
        const {field} = viewFilters[name];
        this[name] = false;
        this.filters = this.filters.filter(filter => filter.field !== field);
        this.table.removeFilter(field, '=', true);
    }

    get exitReviewUrl() {
        const url = new URL(window.location.href);
        for (const name of ['locationReview', 'proposed', 'accepted']) url.searchParams.delete(name);
        return url.href;
    }

    clearFilters() {
        this.showStreetLocations = this.showApproximateLocations = this.showExpiredCourses = true;
        this.showProposedReviews = this.showAcceptedReviews = true;
        // Keep review mode and sorting.
        this.pendingFilterZoom = this.mapLoaded;
        clearTimeout(this.searchTimer);
        this.searchText = '';
        for (const name of Object.keys(viewFilters)) {
            if (this[name]) this.removeViewFilter(name);
        }
        this.table.clearHeaderFilter();
    }

    get visibleStates() {
        if (!this.selectedCountry) return this.states;
        return this.states.filter(state => this.stateCountry[state] === this.selectedCountry);
    }

    get visibleCities() {
        if (!this.selectedState && !this.selectedCountry) return this.locations;
        return this.locations.filter(city => {
            const states = this.cityStates[city];
            if (!states) return false;
            if (this.selectedState) return states.has(this.selectedState);
            return [...states].some(state => this.stateCountry[state] === this.selectedCountry);
        });
    }

    renderError(error) {
        const mapElement = this.renderRoot.querySelector('#map');
        if (mapElement) {
            mapElement.innerHTML = `
        <div class="alert d-block theme-danger" role="alert">
          <h4 class="alert-heading">Error loading map data</h4>
          <p>There was a problem loading the calibration courses data: ${error.message}</p>
          <hr>
          <p class="mb-0">Please check that the course data file ${this.dataURL} exists and is properly formatted.</p>
        </div>
      `;
        }
    }

    toggleLegendItem(item) {
        if (item === 'street') this.showStreetLocations = !this.showStreetLocations;
        if (item === 'approximate') this.showApproximateLocations = !this.showApproximateLocations;
        if (item === 'expired') this.showExpiredCourses = !this.showExpiredCourses;
        if (item === 'proposed') this.showProposedReviews = !this.showProposedReviews;
        if (item === 'accepted') this.showAcceptedReviews = !this.showAcceptedReviews;
        if (item === 'proposed' || item === 'accepted') this.applyReviewVisibilityFilter();
        this.table.refreshFilter();
        this.syncFilterSearchParams();
    }

    syncFilterSearchParams() {
        const url = new URL(window.location.href);
        const setNonDefaultBoolean = (name, value) => {
            if (value) url.searchParams.delete(name);
            else url.searchParams.set(name, 'false');
        };

        setNonDefaultBoolean('proposed', this.showProposedReviews);
        setNonDefaultBoolean('accepted', this.showAcceptedReviews);
        setNonDefaultBoolean('street', this.showStreetLocations);
        setNonDefaultBoolean('approximate', this.showApproximateLocations);
        setNonDefaultBoolean('expired', this.showExpiredCourses);

        for (const name of Object.keys(viewFilters)) {
            if (!this[name]) url.searchParams.delete(name);
        }

        const search = this.searchText.trim();
        if (search) url.searchParams.set('q', search);
        else url.searchParams.delete('q');

        for (const name of [...geography, ...tableFields]) {
            const value = this.headerValue(name);
            if (value) url.searchParams.set(name, value);
            else url.searchParams.delete(name);
        }

        window.history.replaceState(window.history.state, '', url);
    }

    isFilterActive(field, operator, value) {
        // Check if the filters array contains a filter matching these criteria
        return this.filters.some(filter =>
            filter.field === field &&
            filter.type === operator &&
            filter.value === value
        );
    }

    openPopupFromHash({moveCamera = true} = {}) {
        if (!this.openCourse || !this.mapLoaded) return;

        // Remove the # from the hash
        const courseId = this.openCourse.replace('#', '');

        // Find the feature with this certificate ID
        const targetFeature = this.calibrationCourses.find(
            feature => feature.properties.certificateId === courseId
        );

        if (!targetFeature) {
            console.warn(`Course with ID ${courseId} not found`);
            return;
        }

        const coordinates = targetFeature.geometry.coordinates.slice();
        if (moveCamera) {
            this.map.flyTo({
                center: coordinates,
                zoom: 15,
                offset: this.courseOffset,
                duration: 1000
            });
        }

        // Create and show popup
        const popupNode = document.createElement('div');
        popupNode.className = 'course-popup';
        const matchingLine = this.calibrationCourseLines.find(line => line.properties.certificateId === targetFeature.properties.certificateId);
        const description = featureToDescription(targetFeature, matchingLine);
        popupNode.innerHTML = description;
        this.popup
            .setLngLat(coordinates)
            .setDOMContent(popupNode);

        if (!this.popup.isOpen()) {
            this.popup.addTo(this.map);
        }
    }

    updated(changedProperties) {
        if (!this.table) {
            return;
        }

        if (changedProperties.has("filters")) {
            this.filters.map(filter => {
                this.table.addFilter(filter.field, filter.type, filter.value);
            })
            this.table.getFilters().map(filter => {
                if (!this.isFilterActive(filter.field, filter.type, filter.value)) {
                    this.table.removeFilter(filter.field, filter.type, filter.value);
                }
            })
        }

        if (changedProperties.has("mapLoaded") && this.mapLoaded && this.openCourse) {
            // Slight delay to ensure the map and popup are ready
            setTimeout(() => this.openPopupFromHash(), 500);
        }

        if (changedProperties.has("openCourse")) {
            if (this.openCourse) {
                location.hash = this.openCourse;
            } else {
                // Assigning an empty hash would scroll the page to the top
                history.replaceState(history.state, '', location.pathname + location.search);
            }
            if (this.mapLoaded && this.openCourse) {
                // Opening a course shows they know how, unless a shared link opened it on load
                sessionStorage.setItem('hintDone', 'true');
                this.tableContainer.classList.add('hint-done');
                this.openPopupFromHash({moveCamera: this.keepCameraForCourse !== this.openCourse});
            }
            this.keepCameraForCourse = undefined;
            this.selectOpenCourseRow();
        }
    }

    render() {
        return html`
            <div class="${this.reviewMode ? '' : 'split-layout'} lg:container px-0 sm:px-4">
                <style>
                    ${this.constructor.styles}
                </style>
                <div class="filter-bar ${this.filtersOpen ? 'filters-open' : ''} d-flex flex-wrap align-items-center gap-3 bg-2 border rounded p-4 mb-2" role="toolbar" aria-label="Course filters and map legend">
                    <input class="course-search form-control" type="search" aria-label="Search courses"
                           placeholder="Search courses or measurers" autocomplete="off"
                           .value=${this.searchText} @input=${this.handleSearchInput}>
                    <button type="button" class="filters-toggle btn btn-outline theme-secondary" aria-expanded=${this.filtersOpen}
                            @click=${() => this.filtersOpen = !this.filtersOpen}>
                        Filters${this.locationFilterCount ? ` (${this.locationFilterCount})` : ''}
                        <span aria-hidden="true">${this.filtersOpen ? '▴' : '▾'}</span>
                    </button>
                    <div class="input-group location-filter">
                        <label class="input-group-text" for="countries-select">Country</label>
                        <select class="form-control form-control-caret" id="countries-select" .value=${this.selectedCountry} @change=${this.handleCountryChange}>
                            <option value="">All</option>
                            ${map(this.countries, country => html`
                                <option value=${country} ?selected=${this.selectedCountry === country}>${COUNTRY_NAMES[country] ?? country}</option>
                            `)}
                        </select>
                    </div>

                    <div class="input-group location-filter">
                        <label class="input-group-text" for="states-select">State/Province</label>
                        <select class="form-control form-control-caret" id="states-select" .value=${this.selectedState} @change=${e => this.table.setHeaderFilterValue("properties.state", e.target.value)}>
                            <option value="">All</option>
                            ${map(this.visibleStates, state => html`
                                <option value=${state} ?selected=${this.selectedState === state}>${regionName(state, this.stateCountry[state])}</option>
                            `)}
                        </select>
                    </div>

                    <div class="input-group location-filter">
                        <label class="input-group-text" for="locations-select">City</label>
                        <input class="form-control" type="search" list="course-cities" id="locations-select"
                               placeholder="All cities" autocomplete="off" .value=${this.selectedLocation}
                               @change=${this.handleLocationChange}>
                        <datalist id="course-cities">
                            ${map(this.visibleCities, city => html`<option value=${city}></option>`)}
                        </datalist>
                    </div>
                    <button type="button" class="location-filter btn btn-outline theme-secondary" @click=${this.clearFilters}>Clear filters</button>
                    ${map(Object.keys(viewFilters).filter(name => this[name]), name => html`
                        <button type="button" class="btn btn-sm btn-outline theme-secondary rounded-pill"
                                title="Remove this filter" @click=${() => this.removeViewFilter(name)}>
                            ${viewFilters[name].label} <span aria-hidden="true">×</span>
                        </button>
                    `)}
                    ${map(this.extraFilters, name => html`
                        <button type="button" class="btn btn-sm btn-outline theme-secondary rounded-pill"
                                title="Remove this filter"
                                @click=${() => this.table.setHeaderFilterValue('properties.' + name, '')}>
                            ${tableFieldLabels[name]}: ${this.headerValue(name)} <span aria-hidden="true">×</span>
                        </button>
                    `)}

                    <div class="map-legend d-flex flex-wrap align-items-center gap-3 w-100 border-top pt-3 fg-2 small" aria-label="Map legend">
                      <span class="fw-semibold fg-1">Map key</span>
                      <button type="button" class=${legendButtonClass} aria-pressed=${this.showStreetLocations}
                              title="Show or hide exact locations" @click=${() => this.toggleLegendItem('street')}>
                        <span class="course-circle"></span>Exact location
                      </button>
                      <button type="button" class=${legendButtonClass} aria-pressed=${this.showApproximateLocations}
                              title="Show or hide approximate locations" @click=${() => this.toggleLegendItem('approximate')}>
                        <span class="course-circle-outline"></span>Approximate
                      </button>
                      <button type="button" class=${legendButtonClass} aria-pressed=${this.showExpiredCourses}
                              title="Show or hide expired courses" @click=${() => this.toggleLegendItem('expired')}>
                        <span class="course-expired"></span>Expired
                      </button>
                      <span class="map-legend-label" title="Shown when available for a visible course. These courses have an underlined length in the table.">
                        <span class="course-line-key"></span>Measured line
                      </span>
                    </div>
                </div>

                ${this.reviewMode ? html`
                  <div class="alert d-block theme-info py-2 mb-2" role="status">
                    Reviewing ${this.reviewData.filter(feature => feature.properties.role === 'review' && feature.properties.reviewStatus === 'pending').length} proposed candidates and ${this.reviewData.filter(feature => feature.properties.role === 'review' && feature.properties.reviewStatus === 'accepted').length} accepted records:
                    <span class="review-key review-key-original"></span> original precise,
                    <span class="review-key review-key-original-approximate review-key-approximate"></span> original approximate,
                    <span class="review-line"></span> displacement. Click a point or line for evidence.
                    <a href=${this.exitReviewUrl}>Exit review</a>
                    <span class="review-status-filters">
                      <button type="button" class=${legendButtonClass} aria-pressed=${this.showProposedReviews}
                              title="Show or hide proposed locations" @click=${() => this.toggleLegendItem('proposed')}>
                        <span class="review-key review-key-proposed"></span>Proposed precise
                        <span class="review-key review-key-proposed review-key-approximate"></span>Proposed approximate
                      </button>
                      <button type="button" class=${legendButtonClass} aria-pressed=${this.showAcceptedReviews}
                              title="Show or hide accepted locations" @click=${() => this.toggleLegendItem('accepted')}>
                        <span class="review-key review-key-accepted"></span>Accepted precise
                        <span class="review-key review-key-accepted review-key-approximate"></span>Accepted approximate
                      </button>
                    </span>
                  </div>
                  <style>
                    .review-key { display:inline-block; position:relative; width:8px; height:8px; border-radius:50%; vertical-align:1px; margin-left:.4rem; }
                    .review-key-original, .review-key-original-approximate { --review-color:var(--course-color); }
                    .review-key-original { background-color:var(--review-color); }
                    .review-key-proposed { --review-color:#087EA4; background-color:var(--review-color); }
                    .review-key-accepted { --review-color:#198754; background-color:var(--review-color); }
                    .review-key-approximate { width:12px; height:12px; vertical-align:-1px; background:transparent; border:2px solid var(--review-color); }
                    .review-key-expired::before { content:'X'; position:absolute; left:50%; top:50%; transform:translate(-50%, -50%); color:#fff; font-size:7px; font-weight:700; line-height:1; }
                    .review-key-expired.review-key-approximate::before { color:var(--review-color); font-size:9px; }
                    [data-bs-theme="dark"] .review-key-proposed { --review-color:#2BA9D3; }
                    [data-bs-theme="dark"] .review-key-accepted { --review-color:#35B577; }
                    .review-line { display:inline-block; width:22px; border-top:2px dashed #F59E0B; vertical-align:4px; margin-left:.4rem; }
                    .review-status-filters { display:flex; flex-wrap:wrap; gap:.35rem; margin-top:.5rem; }
                    .review-status-filters button { display:grid; grid-template-columns:auto 1fr auto 1fr; gap:.25rem; white-space:normal; }
                  </style>` : ''}

                <div class="map-table-container">
                  <div id="map"></div>
                    ${this.tableContainer}
                </div>
            </div>
            <section class="lg:container px-4 mt-5" aria-labelledby="statistics-heading">
            <h2 id="statistics-heading" class="h4 mb-3">Statistics</h2>
            <div class="row">
                <div class="lg:col-9">
                    ${this.dataLoading ? html`
                                <div class="spinner-border" role="status" aria-label="Loading"></div>` :
                            html`
                                <expiration-chart .data="${this.filteredCourses}"></expiration-chart>`}
                </div>
                <div class="lg:col-3">
                    ${this.dataLoading ? html`
                                <div class="spinner-border" role="status" aria-label="Loading"></div>` :
                            html`
                                <measurer-stats .data="${this.filteredCourses}" .limit="${10}"></measurer-stats>`}
                </div>
            </div></section>
        `;
    }
}

// Define the custom element
customElements.define('courses-view', CoursesView);
