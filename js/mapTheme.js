// Dark equivalents of the colors in map_style.json and the location review layers, by property.
// A color missing from here stays as it is, so add any new style colors.
const darkColors = {
    'background-color': {'#f8f4f0': '#1d2023'},
    'fill-color': {
        '#fff': '#30363c', // glaciers and ice
        'hsla(30,19%,90%,0.4)': 'hsla(210,8%,24%,0.4)',
        'hsla(30,19%,90%,0.2)': 'hsla(210,8%,24%,0.2)',
        'hsla(30,19%,90%,0.0)': 'hsla(210,8%,24%,0.0)',
        'hsla(0,60%,87%,0.23)': 'hsla(0,20%,32%,0.23)',
        'hsla(49,100%,88%,0.34)': 'hsla(49,16%,28%,0.34)',
        '#e0e4dd': '#262b27',
        '#fde': '#33272c',
        '#f0e8f8': '#2a2731',
        '#d8e8c8': '#243026',
        '#6a4': '#6a4',
        '#c9d9e6': '#101a24', // water
        '#d6e2eb': '#141e28',
        'rgba(245, 238, 188, 1)': '#35332a',
        '#f2eae2': '#2c2f33',
        '#dfdbd7': '#2f3337',
        'rgba(255, 255, 255, 1)': '#2b2f34',
        '#f8f4f0': '#1d2023',
        'hsla(0,0%,89%,0.56)': 'hsla(0,0%,24%,0.56)',
    },
    'fill-outline-color': {
        'hsla(0,0%,0%,0.03)': 'hsla(0,0%,100%,0.03)',
        '#dfdbd7': '#3b4045',
        '#cfcdca': '#3b4045',
    },
    'line-color': {
        '#b4cbdd': '#223649', // rivers and streams
        '#cfcdca': '#15181a',
        'rgba(200, 147, 102, 1)': '#15181a',
        '#e9ac77': '#15181a',
        'hsl(28,76%,67%)': '#15181a',
        '#cba': '#57504a', // paths
        '#fff': '#3a4046', // minor roads
        '#fff4c6': '#454744',
        '#fea': '#50514c', // main roads
        'rgba(244, 209, 158, 1)': '#5a4d3e',
        '#ffdaa6': '#5a4d3e',
        '#fc8': '#6b5a45', // motorways
        '#bbb': '#4a4f54',
        'hsla(0,0%,73%,0.77)': 'hsla(210,6%,31%,0.77)',
        'hsla(0,0%,73%,0.68)': 'hsla(210,6%,31%,0.68)',
        'rgba(108, 159, 182, 1)': '#35566a',
        'rgba(153, 153, 153, 1)': '#4a4f54',
        'rgba(255, 255, 255, 1)': '#3a4046',
        '#f8f4f0': '#1d2023',
        'hsl(0,0%,70%)': '#4a4f54',
        'hsl(248,7%,66%)': '#62676e',
        '#6A35B0': '#A07BE0',
        '#AB2129': '#EA5A62',
        '#F59E0B': '#F59E0B',
        '#198754': '#35B577',
        '#087EA4': '#2BA9D3',
    },
    'text-color': {
        '#6689a6': '#6f93b0',
        '#495e91': '#7e97c4',
        '#666': '#a0a7ae',
        '#2e5a80': '#84aed2',
        'hsl(30,23%,62%)': '#a3917f',
        '#333': '#b9bfc5',
        '#000': '#dfe3e6',
        '#6A35B0': '#A07BE0',
        '#FFFFFF': '#FFFFFF',
        '#ffffff': '#ffffff',
        '#4B2580': '#CDB6F7',
        '#78171c': '#FFB4B7',
        '#198754': '#35B577',
        '#087EA4': '#2BA9D3',
    },
    'text-halo-color': {
        'rgba(255,255,255,0.7)': 'rgba(16,20,24,0.7)',
        '#ffffff': '#15181b',
        '#f8f4f0': '#15181b',
        '#fff': '#15181b',
        'white': '#15181b',
    },
    'circle-color': {
        'rgba(0, 0, 0, 0)': 'rgba(0, 0, 0, 0)',
        '#6A35B0': '#A07BE0',
        '#AB2129': '#EA5A62',
        '#198754': '#35B577',
        '#087EA4': '#2BA9D3',
    },
    'circle-stroke-color': {
        '#6A35B0': '#A07BE0',
        '#AB2129': '#EA5A62',
        '#333333': '#dfe3e6',
        '#198754': '#35B577',
        '#087EA4': '#2BA9D3',
    },
};

const colorProperties = {
    background: ['background-color'],
    fill: ['fill-color', 'fill-outline-color'],
    line: ['line-color'],
    symbol: ['text-color', 'text-halo-color'],
    circle: ['circle-color', 'circle-stroke-color'],
};

// Colors can be nested anywhere inside a style expression
function toDark(value, colors) {
    if (Array.isArray(value)) return value.map(item => toDark(item, colors));
    return typeof value === 'string' && Object.hasOwn(colors, value) ? colors[value] : value;
}

export const isDarkTheme = () => document.documentElement.dataset.bsTheme === 'dark';

/** Recolors a map's layers in place, which keeps its view, data and open popups */
export class MapTheme {
    constructor(map) {
        this.map = map;
        this.lightValues = new Map();
    }

    apply(dark = isDarkTheme()) {
        for (const id of this.map.getLayersOrder()) {
            if (id.startsWith('td-')) continue; // the measuring tool's own layers
            for (const property of colorProperties[this.map.getLayer(id).type] ?? []) {
                const key = `${id}/${property}`;
                if (!this.lightValues.has(key)) {
                    if (!dark) continue; // still has its original color
                    this.lightValues.set(key, this.map.getPaintProperty(id, property));
                }
                const light = this.lightValues.get(key);
                if (light === undefined) continue;
                this.map.setPaintProperty(id, property, dark ? toDark(light, darkColors[property]) : light);
            }
        }
    }
}
