
export class FrameControl {
    onAdd(map) {
        this.map = map;
        this.container = document.createElement('div');
        this.container.className = 'maplibregl-ctrl maplibregl-ctrl-group';

        this.container.innerHTML = `
      <div class="tools-box">
        <button type="button" title="Zoom to filtered courses" aria-label="Zoom to filtered courses">
          <span class="maplibregl-ctrl-icon" aria-hidden="true"></span>
        </button>
      </div>
    `;
        // Magnifier over course points, to stay distinct from the fullscreen control's corners
        const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30">
            <g fill="none" stroke="#333" stroke-width="2.4" stroke-linecap="round">
                <circle cx="13.5" cy="13.5" r="7.8"/><path d="M19.5 19.5 24.5 24.5"/>
            </g>
            <g fill="#333"><circle cx="11" cy="12" r="1.7"/><circle cx="16" cy="11.5" r="1.7"/><circle cx="13.8" cy="16.3" r="1.7"/></g>
        </svg>`;
        this.container.querySelector("span").style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(icon)}")`;
        return this.container;
    }

    onRemove() {
        this.container.parentNode.removeChild(this.container);
        this.map = undefined;
    }
}