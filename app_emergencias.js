// app_emergencias.js - Lógica principal del Sistema

// Estado de la Aplicación
const APP_STATE = {
    map: null,
    routingControls: [],
    startPoint: null,
    endPoint: null,
    accidentMarker: null,
    bufferLayer: null,
    schoolLayer: null,
    neighborhoodLayer: null,
    mode: 'routing' // 'routing' | 'accident'
};

const MAP_CENTER = [21.8853, -102.2916]; // Aguascalientes

// 1. Inicialización del Mapa
function initMap() {
    APP_STATE.map = L.map('map', { zoomControl: false }).setView(MAP_CENTER, 14);
    
    // Definición de diferentes Vistas (Mapas Base)
    const darkMap = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; CARTO'
    });
    
    const lightMap = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; CARTO'
    });
    
    const osmMap = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap'
    });
    
    const satelliteMap = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: '&copy; Esri'
    });

    // Activar el mapa oscuro por defecto
    darkMap.addTo(APP_STATE.map);

    // Control para cambiar la vista en la esquina superior derecha
    const baseMaps = {
        "Modo Oscuro (Táctico)": darkMap,
        "Modo Claro (Limpio)": lightMap,
        "Estándar (Calles)": osmMap,
        "Satélite (Real)": satelliteMap
    };
    L.control.layers(baseMaps, null, { position: 'topright' }).addTo(APP_STATE.map);

    L.control.zoom({ position: 'bottomright' }).addTo(APP_STATE.map);

    // Activar barra de herramientas de dibujo (Geoman)
    APP_STATE.map.pm.addControls({
        position: 'topright',
        drawMarker: false,
        drawCircleMarker: false,
        drawPolyline: false,
        drawRectangle: true,
        drawPolygon: true,
        drawCircle: true,
        editMode: true,
        dragMode: true,
        cutPolygon: false,
        removalMode: true
    });
    APP_STATE.map.pm.setLang('es');

    loadDataLayers();
    setupEventListeners();
}

// 2. Cargar Capas de Datos
function loadDataLayers() {
    APP_STATE.neighborhoodLayer = L.geoJSON(BD_COLONIAS, {
        style: { color: '#3f3f46', weight: 1, fillColor: '#27272a', fillOpacity: 0.2 }
    }).addTo(APP_STATE.map);

    const schoolIcon = L.divIcon({
        className: 'custom-school-marker',
        html: `<div style="background:#3b82f6; width:12px; height:12px; border-radius:50%; border:2px solid white; box-shadow: 0 0 5px #3b82f6;"></div>`,
        iconSize: [12, 12],
        iconAnchor: [6, 6]
    });

    APP_STATE.schoolLayer = L.geoJSON(BD_ESCUELAS, {
        pointToLayer: function(feature, latlng) {
            const marker = L.marker(latlng, { icon: schoolIcon });
            marker.bindPopup(`
                <strong style="color: #3b82f6;">${feature.properties.nombre}</strong><br>
                Nivel: ${feature.properties.nivel}<br>
                Población Total: ${feature.properties.total_poblacion}
            `);
            return marker;
        }
    }).addTo(APP_STATE.map);
}

// 3. Sistema de Enrutamiento Inteligente (Rutas Alternas Explícitas)
function clearRoutes() {
    APP_STATE.routingControls.forEach(control => APP_STATE.map.removeControl(control));
    APP_STATE.routingControls = [];
}

function configureRouting(startLatlng, endLatlng) {
    clearRoutes();

    const baseWaypoints = [startLatlng, endLatlng];

    if (!APP_STATE.accidentMarker) {
        // RUTA NORMAL (No hay accidente)
        const normalRoute = L.Routing.control({
            waypoints: baseWaypoints,
            routeWhileDragging: true,
            addWaypoints: true,
            lineOptions: { styles: [{ color: '#10b981', weight: 6, opacity: 0.9 }] },
            createMarker: function() { return null; },
            show: false
        }).addTo(APP_STATE.map);
        APP_STATE.routingControls.push(normalRoute);
    } else {
        // HAY UN ACCIDENTE
        const accLatlng = APP_STATE.accidentMarker.getLatLng();
        const radius = parseInt(document.getElementById('buffer-slider').value);
        
        const ptAccident = turf.point([accLatlng.lng, accLatlng.lat]);
        const detourDistKm = (radius * 1.5) / 1000;
        
        // Calculamos coordenadas de desvío
        const detour1 = turf.destination(ptAccident, detourDistKm, 45, {units: 'kilometers'});
        const wpDetour1 = L.latLng(detour1.geometry.coordinates[1], detour1.geometry.coordinates[0]);
        
        const detour2 = turf.destination(ptAccident, detourDistKm, -135, {units: 'kilometers'});
        const wpDetour2 = L.latLng(detour2.geometry.coordinates[1], detour2.geometry.coordinates[0]);

        // 1. Ruta Original (Bloqueada) - ROJO
        const blockedRoute = L.Routing.control({
            waypoints: baseWaypoints,
            routeWhileDragging: false,
            addWaypoints: false,
            lineOptions: { styles: [{ color: '#ef4444', weight: 4, opacity: 0.6, dashArray: '10, 10' }] },
            createMarker: function() { return null; },
            show: false
        }).addTo(APP_STATE.map);
        APP_STATE.routingControls.push(blockedRoute);

        // 2. Ruta Alterna 1 - AZUL
        const altRoute1 = L.Routing.control({
            waypoints: [startLatlng, wpDetour1, endLatlng],
            routeWhileDragging: true,
            addWaypoints: true,
            lineOptions: { styles: [{ color: '#3b82f6', weight: 5, opacity: 0.9 }] },
            createMarker: function() { return null; },
            show: false
        }).addTo(APP_STATE.map);
        APP_STATE.routingControls.push(altRoute1);

        // 3. Ruta Alterna 2 - AMBAR
        const altRoute2 = L.Routing.control({
            waypoints: [startLatlng, wpDetour2, endLatlng],
            routeWhileDragging: true,
            addWaypoints: true,
            lineOptions: { styles: [{ color: '#f59e0b', weight: 5, opacity: 0.9 }] },
            createMarker: function() { return null; },
            show: false
        }).addTo(APP_STATE.map);
        APP_STATE.routingControls.push(altRoute2);
    }
}

// 4. Lógica de Interacción
function setupEventListeners() {
    const btnAccident = document.getElementById('btn-accident');
    const bufferSlider = document.getElementById('buffer-slider');
    const btnClearRoute = document.getElementById('btn-clear-route');

    APP_STATE.map.on('click', function(e) {
        if (APP_STATE.mode === 'routing') {
            handleRoutingClick(e.latlng);
        } else if (APP_STATE.mode === 'accident') {
            placeAccident(e.latlng);
        }
    });

    btnAccident.addEventListener('click', () => {
        if (APP_STATE.mode === 'routing') {
            APP_STATE.mode = 'accident';
            btnAccident.classList.add('active');
            btnAccident.innerHTML = '<i class="fa-solid fa-crosshairs"></i> Haz click en el mapa...';
            document.getElementById('map').style.cursor = 'crosshair';
        } else {
            APP_STATE.mode = 'routing';
            btnAccident.classList.remove('active');
            btnAccident.innerHTML = '<i class="fa-solid fa-fire"></i> Marcar Siniestro';
            document.getElementById('map').style.cursor = 'grab';
        }
    });

    bufferSlider.addEventListener('input', (e) => {
        const radius = parseInt(e.target.value);
        document.getElementById('buffer-val').textContent = radius;
        if (APP_STATE.accidentMarker) {
            updateBuffer(APP_STATE.accidentMarker.getLatLng(), radius);
            if (APP_STATE.startPoint && APP_STATE.endPoint) {
                configureRouting(APP_STATE.startPoint, APP_STATE.endPoint);
            }
        }
    });

    btnClearRoute.addEventListener('click', () => {
        APP_STATE.startPoint = null;
        APP_STATE.endPoint = null;
        document.getElementById('start-input').value = "";
        document.getElementById('end-input').value = "";
        clearRoutes();
        
        APP_STATE.map.eachLayer((layer) => {
            if (layer instanceof L.Marker && layer !== APP_STATE.accidentMarker && !APP_STATE.schoolLayer.hasLayer(layer)) {
                APP_STATE.map.removeLayer(layer);
            }
        });
    });

    // Eventos de Dibujo Manual (Geoman)
    APP_STATE.map.on('pm:create', (e) => {
        const layer = e.layer;
        
        // Estilizar el polígono manual
        layer.setStyle({
            color: '#3b82f6',
            fillColor: '#3b82f6',
            fillOpacity: 0.2
        });

        // Analizar el área recién dibujada
        performSpatialAnalysis(layer.toGeoJSON());
        
        // Re-analizar si el usuario edita o mueve el polígono
        layer.on('pm:edit', () => performSpatialAnalysis(layer.toGeoJSON()));
        layer.on('pm:dragend', () => performSpatialAnalysis(layer.toGeoJSON()));
    });
    
    // Si se borra un polígono, limpiar el dashboard
    APP_STATE.map.on('pm:remove', () => {
        updateDashboard(0, []);
    });
}

function handleRoutingClick(latlng) {
    if (!APP_STATE.startPoint) {
        APP_STATE.startPoint = latlng;
        document.getElementById('start-input').value = `${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`;
        L.marker(latlng, {
            icon: L.divIcon({ className: 'custom-icon', html: '<i class="fa-solid fa-location-dot" style="color:#10b981; font-size: 24px;"></i>' })
        }).addTo(APP_STATE.map);
    } else if (!APP_STATE.endPoint) {
        APP_STATE.endPoint = latlng;
        document.getElementById('end-input').value = `${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`;
        L.marker(latlng, {
            icon: L.divIcon({ className: 'custom-icon', html: '<i class="fa-solid fa-flag-checkered" style="color:#3b82f6; font-size: 24px;"></i>' })
        }).addTo(APP_STATE.map);
        
        configureRouting(APP_STATE.startPoint, APP_STATE.endPoint);
    }
}

// 5. Análisis de Impacto Espacial (Turf.js)
function placeAccident(latlng) {
    const btnAccident = document.getElementById('btn-accident');
    APP_STATE.mode = 'routing';
    btnAccident.classList.remove('active');
    btnAccident.innerHTML = '<i class="fa-solid fa-fire"></i> Mover Siniestro';
    document.getElementById('map').style.cursor = 'grab';

    if (APP_STATE.accidentMarker) APP_STATE.map.removeLayer(APP_STATE.accidentMarker);
    
    const fireIcon = L.divIcon({
        className: 'fire-icon',
        html: `<div style="background:#ef4444; width:20px; height:20px; border-radius:50%; box-shadow: 0 0 15px #ef4444; display:flex; align-items:center; justify-content:center; color:white;"><i class="fa-solid fa-fire" style="font-size:10px;"></i></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10]
    });

    APP_STATE.accidentMarker = L.marker(latlng, { icon: fireIcon }).addTo(APP_STATE.map);
    
    const radius = parseInt(document.getElementById('buffer-slider').value);
    updateBuffer(latlng, radius);

    if (APP_STATE.startPoint && APP_STATE.endPoint) {
        configureRouting(APP_STATE.startPoint, APP_STATE.endPoint);
    }
}

function updateBuffer(latlng, radiusMeters) {
    if (APP_STATE.bufferLayer) APP_STATE.map.removeLayer(APP_STATE.bufferLayer);

    const pt = turf.point([latlng.lng, latlng.lat]);
    const buffer = turf.buffer(pt, radiusMeters, { units: 'meters' });

    APP_STATE.bufferLayer = L.geoJSON(buffer, {
        style: { color: '#ef4444', weight: 2, fillColor: '#ef4444', fillOpacity: 0.15, dashArray: '5, 5' }
    }).addTo(APP_STATE.map);

    performSpatialAnalysis(buffer);
}

function performSpatialAnalysis(bufferFeature) {
    let affectedPopulation = 0;
    let affectedSchools = [];

    const schoolsInZone = turf.pointsWithinPolygon(BD_ESCUELAS, bufferFeature);
    
    schoolsInZone.features.forEach(school => {
        affectedSchools.push(school.properties);
        affectedPopulation += school.properties.total_poblacion;
    });

    BD_COLONIAS.features.forEach(colonia => {
        const center = turf.centroid(colonia);
        if (turf.booleanPointInPolygon(center, bufferFeature)) {
            affectedPopulation += Math.floor(colonia.properties.poblacion_total * 0.2);
        }
    });

    updateDashboard(affectedPopulation, affectedSchools);
}

// 6. Actualización del Dashboard
function updateDashboard(pop, schools) {
    document.getElementById('stat-pop').textContent = pop.toLocaleString();
    document.getElementById('stat-schools').textContent = schools.length;

    const list = document.getElementById('school-details-list');
    list.innerHTML = '';

    if (schools.length === 0) {
        list.innerHTML = '<li class="empty-msg">No hay escuelas en la zona de impacto.</li>';
    } else {
        schools.forEach(school => {
            const li = document.createElement('li');
            li.innerHTML = `
                <strong>${school.nombre}</strong>
                <span>${school.nivel} | Población: ${school.total_poblacion}</span>
            `;
            list.appendChild(li);
        });
    }
}

window.onload = initMap;
