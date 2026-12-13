import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  ExternalLink,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type {
  MapLayerCatalogResponse,
  StationId,
  StationSummarySnapshot,
  StationWeatherBundle,
} from '../shared/types.ts';
import { BATANES_STATIONS } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface WeatherMapViewProps {
  summaries: StationSummarySnapshot[];
  selectedStation: StationId;
  onSelectStation: (id: StationId) => void;
}

type BaseMapStyle = 'osm' | 'topo' | 'dark';

const BASE_LAYERS: Record<BaseMapStyle, { label: string; url: string; attribution: string }> = {
  osm: {
    label: 'Street / Coast',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
  topo: {
    label: 'Topographic',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap (CC-BY-SA)',
  },
  dark: {
    label: 'Dark Marine',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
};

function computeRunwaySegment(
  lat: number,
  lon: number,
  headingDeg: number,
  halfLengthMeters = 1000
): [[number, number], [number, number]] {
  const rad = (headingDeg * Math.PI) / 180;
  const dLat = (halfLengthMeters * Math.cos(rad)) / 111320;
  const dLon = (halfLengthMeters * Math.sin(rad)) / (111320 * Math.cos((lat * Math.PI) / 180));
  return [
    [lat - dLat, lon - dLon],
    [lat + dLat, lon + dLon],
  ];
}

export function WeatherMapView({
  summaries,
  selectedStation,
  onSelectStation,
}: WeatherMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const radarLayerRef = useRef<L.TileLayer | null>(null);
  const satLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const runwaysLayerRef = useRef<L.LayerGroup | null>(null);
  const corridorsLayerRef = useRef<L.LayerGroup | null>(null);
  const probeMarkerRef = useRef<L.CircleMarker | null>(null);

  const [baseStyle, setBaseStyle] = useState<BaseMapStyle>('osm');
  const [catalog, setCatalog] = useState<MapLayerCatalogResponse | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Independent layer toggles
  const [showRadar, setShowRadar] = useState(true);
  const [showSatellite, setShowSatellite] = useState(false);
  const [showWindVectors, setShowWindVectors] = useState(true);
  const [showCloudLabels, setShowCloudLabels] = useState(false);
  const [showRainLabels, setShowRainLabels] = useState(false);
  const [showMarineLabels, setShowMarineLabels] = useState(false);
  const [showAirports, setShowAirports] = useState(true);
  const [showCorridors, setShowCorridors] = useState(false);
  const [showCycloneInfo, setShowCycloneInfo] = useState(false);

  const [layerOpacity, setLayerOpacity] = useState<number>(0.65);
  const [frameIndex, setFrameIndex] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);

  const [probeLoading, setProbeLoading] = useState(false);
  const [probeBundle, setProbeBundle] = useState<StationWeatherBundle | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);

  const radarFrames = catalog?.precipitationRadar.frames ?? [];
  const currentFrame = radarFrames[Math.min(frameIndex, Math.max(0, radarFrames.length - 1))];

  const loadLayers = async (forceRefresh = false) => {
    try {
      setCatalogError(null);
      const data = await skyguardApi.getMapLayers(forceRefresh);
      setCatalog(data);
      if (data.precipitationRadar.frames.length > 0) {
        setFrameIndex(data.precipitationRadar.frames.length - 1);
      }
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to load map layer catalog.');
    }
  };

  useEffect(() => {
    void loadLayers(false);
  }, []);

  // Re-invalidate Leaflet viewport size when fullscreen toggles
  useEffect(() => {
    const timer = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [isFullscreen]);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [20.47, 121.92],
      zoom: 10,
      minZoom: 5,
      maxZoom: 16,
      zoomControl: true,
    });

    baseLayerRef.current = L.tileLayer(BASE_LAYERS.osm.url, {
      attribution: BASE_LAYERS.osm.attribution,
      maxZoom: 18,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    runwaysLayerRef.current = L.layerGroup().addTo(map);
    corridorsLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', async (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      if (probeMarkerRef.current) {
        probeMarkerRef.current.setLatLng([lat, lng]);
      } else {
        probeMarkerRef.current = L.circleMarker([lat, lng], {
          radius: 7,
          color: '#0F4C81',
          fillColor: '#70E9CE',
          fillOpacity: 0.9,
          weight: 2,
        }).addTo(map);
      }

      setProbeLoading(true);
      setProbeError(null);
      try {
        const bundle = await skyguardApi.getPointWeather(lat, lng);
        setProbeBundle(bundle);
      } catch (err) {
        setProbeBundle(null);
        setProbeError(err instanceof Error ? err.message : 'Point probe failed.');
      } finally {
        setProbeLoading(false);
      }
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
    }
    const spec = BASE_LAYERS[baseStyle];
    baseLayerRef.current = L.tileLayer(spec.url, {
      attribution: spec.attribution,
      maxZoom: 18,
    }).addTo(map);
    baseLayerRef.current.bringToBack();
  }, [baseStyle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (radarLayerRef.current) {
      map.removeLayer(radarLayerRef.current);
      radarLayerRef.current = null;
    }
    if (!showRadar || !currentFrame) return;

    radarLayerRef.current = L.tileLayer(currentFrame.tileUrlTemplate, {
      opacity: layerOpacity,
      zIndex: 420,
      maxNativeZoom: 7,
      maxZoom: 16,
      attribution: catalog?.precipitationRadar.attribution ?? 'RainViewer',
    }).addTo(map);
  }, [showRadar, currentFrame, layerOpacity, catalog]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (satLayerRef.current) {
      map.removeLayer(satLayerRef.current);
      satLayerRef.current = null;
    }
    const sat = catalog?.satelliteImagery;
    if (!showSatellite || !sat?.available || !sat.tileUrlTemplate) return;

    satLayerRef.current = L.tileLayer(sat.tileUrlTemplate, {
      opacity: Math.min(0.8, layerOpacity),
      zIndex: 400,
      maxNativeZoom: sat.maxNativeZoom,
      maxZoom: 16,
      attribution: sat.attribution,
    }).addTo(map);
  }, [showSatellite, catalog, layerOpacity]);

  useEffect(() => {
    const group = runwaysLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showAirports) return;

    BATANES_STATIONS.filter((s) => s.runwayHeadingDeg !== undefined).forEach((st) => {
      const seg = computeRunwaySegment(st.lat, st.lon, st.runwayHeadingDeg!, 1000);
      L.polyline(seg, {
        color: '#0F4C81',
        weight: 4,
        opacity: 0.9,
      })
        .bindTooltip(`${st.code} RWY ${st.runwayLabel} (${st.elevationM}m AMSL)`, {
          direction: 'top',
        })
        .addTo(group);
    });
  }, [showAirports]);

  useEffect(() => {
    const group = corridorsLayerRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();
    if (!showCorridors || !catalog) return;

    catalog.flightCorridors.forEach((corridor) => {
      L.polyline(
        [
          [corridor.from.lat, corridor.from.lon],
          [corridor.to.lat, corridor.to.lon],
        ],
        {
          color: '#006E70',
          weight: 2.5,
          dashArray: '6 6',
          opacity: 0.88,
        }
      )
        .bindTooltip(`${corridor.label} — ${corridor.carriers}`)
        .addTo(group);

      L.circleMarker([corridor.from.lat, corridor.from.lon], {
        radius: 5,
        color: '#0F4C81',
        fillColor: '#ffffff',
        fillOpacity: 1,
        weight: 2,
      })
        .bindTooltip(`${corridor.from.code}: ${corridor.from.name}`)
        .addTo(group);
    });
  }, [showCorridors, catalog]);

  // Station Telemetry Pins with Interactive Popups
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showWindVectors && !showCloudLabels && !showRainLabels && !showMarineLabels && !showAirports) {
      return;
    }

    const bandColor: Record<string, string> = {
      NOMINAL: '#006E70',
      WATCH: '#b45309',
      ELEVATED: '#c2410c',
      SEVERE: '#b91c1c',
    };

    const safeSummaries = Array.isArray(summaries) ? summaries : [];
    BATANES_STATIONS.forEach((st) => {
      const snap = safeSummaries.find((s) => s.station.id === st.id);
      const color = snap ? bandColor[snap.advisoryBand] : '#0F4C81';
      const isActive = st.id === selectedStation;
      const rotation = snap?.windDirectionDeg ?? 0;

      const labelParts: string[] = [st.code];
      if (snap) {
        if (showWindVectors) {
          labelParts.push(snap.windSpeedKt !== null ? `${snap.windSpeedKt}kt` : 'N/A');
        }
        if (showCloudLabels) {
          labelParts.push(snap.cloudCoverPct !== null ? `Cld ${snap.cloudCoverPct}%` : 'Cld N/A');
        }
        if (showRainLabels) {
          labelParts.push(
            snap.precipitationMm !== null ? `${snap.precipitationMm.toFixed(1)}mm` : '0mm'
          );
        }
        if (showMarineLabels) {
          labelParts.push(snap.waveHeightM !== null ? `Wave ${snap.waveHeightM.toFixed(1)}m` : 'Wave N/A');
        }
      }

      const icon = L.divIcon({
        className: 'skyguard-station-pin',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
            <div style="
              width:${isActive ? 34 : 28}px;
              height:${isActive ? 34 : 28}px;
              border-radius:9999px;
              background:${color};
              border:2px solid #ffffff;
              box-shadow:0 2px 8px rgba(8,36,59,0.4);
              display:flex;
              align-items:center;
              justify-content:center;
              color:#ffffff;
              font-size:12px;
              font-weight:700;
              transform:rotate(${showWindVectors ? rotation : 0}deg);
            ">${showWindVectors ? '↓' : '●'}</div>
            <div style="
              margin-top:3px;
              padding:1px 6px;
              border-radius:4px;
              background:rgba(8,36,59,0.92);
              color:#ffffff;
              font-size:10px;
              font-family:JetBrains Mono,monospace;
              white-space:nowrap;
            ">${labelParts.join(' · ')}</div>
          </div>
        `,
        iconSize: [0, 0],
      });

      const popupHtml = snap
        ? `
          <div style="font-size:12px;min-width:190px;line-height:1.45;">
            <div style="font-weight:700;margin-bottom:2px;">${st.name}</div>
            <div style="font-size:11px;opacity:0.8;margin-bottom:6px;">${st.municipality} · ${st.code} (${snap.advisoryBand})</div>
            <div><strong>Condition:</strong> ${snap.conditionLabel}</div>
            <div><strong>Temp:</strong> ${snap.temperatureC !== null ? `${snap.temperatureC.toFixed(1)}°C` : 'N/A'}</div>
            <div><strong>Wind / Gust:</strong> ${snap.windSpeedKt ?? 'N/A'} / ${snap.windGustsKt ?? 'N/A'} kt ${snap.windCardinal}</div>
            <div><strong>Rain:</strong> ${snap.precipitationMm !== null ? `${snap.precipitationMm.toFixed(1)} mm/h` : 'N/A'}</div>
            <div><strong>Wave Height:</strong> ${snap.waveHeightM !== null ? `${snap.waveHeightM.toFixed(2)} m` : 'Unavailable'}</div>
            <div style="font-size:10px;opacity:0.7;margin-top:4px;">Model PHT: ${snap.observedAtManila}</div>
          </div>
        `
        : `<div style="font-size:12px;"><strong>${st.name}</strong><br/>Loading telemetry...</div>`;

      const marker = L.marker([st.lat, st.lon], { icon }).bindPopup(popupHtml).addTo(group);
      marker.on('click', () => {
        onSelectStation(st.id);
      });
    });
  }, [
    summaries,
    selectedStation,
    onSelectStation,
    showWindVectors,
    showCloudLabels,
    showRainLabels,
    showMarineLabels,
    showAirports,
  ]);

  useEffect(() => {
    if (!playing || radarFrames.length <= 1) return;
    const timer = setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % radarFrames.length);
    }, 850);
    return () => clearInterval(timer);
  }, [playing, radarFrames.length]);

  const flyToStation = (id: StationId) => {
    onSelectStation(id);
    const st = BATANES_STATIONS.find((s) => s.id === id);
    if (st && mapRef.current) {
      mapRef.current.flyTo([st.lat, st.lon], 12, { duration: 0.6 });
    }
  };

  const resetBatanesView = () => {
    if (mapRef.current) {
      mapRef.current.flyTo([20.47, 121.92], 10, { duration: 0.6 });
    }
  };

  const fitAllStations = () => {
    if (!mapRef.current) return;
    const bounds = L.latLngBounds(BATANES_STATIONS.map((s) => [s.lat, s.lon] as [number, number]));
    mapRef.current.fitBounds(bounds.pad(0.2));
  };

  const fitCorridorsView = () => {
    setShowCorridors(true);
    if (mapRef.current) {
      mapRef.current.flyTo([17.6, 121.4], 6, { duration: 0.7 });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#08243B] dark:text-white">
            Interactive Batanes Weather, Radar &amp; Aviation Map
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Verified RainViewer radar, NASA GIBS Himawari IR satellite, station popups, marine waves, flight corridors &amp; coordinate probe
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetBatanesView}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Map</span>
          </button>
          <button
            type="button"
            onClick={fitAllStations}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Fit All 6 Stations
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-[#70E9CE] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Map'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadLayers(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reload Layers</span>
          </button>
        </div>
      </div>

      <div
        className={
          isFullscreen
            ? 'fixed inset-4 z-50 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-[#F0F5F6] dark:bg-[#061726] p-4 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-2xl overflow-auto'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch'
        }
      >
        {/* Left Control & Metadata Column */}
        <aside className="lg:col-span-4 space-y-4">
          {isFullscreen && (
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#08243B] text-white cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Close Fullscreen Map</span>
            </button>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#08243B] dark:text-white">
              <Layers className="w-4 h-4 text-[#006E70]" />
              <span>Map Layers &amp; Telemetry Overlays</span>
            </div>

            <div className="space-y-2">
              <div className="text-xs text-slate-500 dark:text-slate-400">Base Cartography</div>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#F0F5F6] dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                {(Object.keys(BASE_LAYERS) as BaseMapStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setBaseStyle(style)}
                    className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      baseStyle === style
                        ? 'bg-[#0F4C81] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {BASE_LAYERS[style].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-1 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>1. Precipitation Radar (RainViewer)</span>
                <input type="checkbox" checked={showRadar} onChange={(e) => setShowRadar(e.target.checked)} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>2. Satellite IR (NASA GIBS Himawari)</span>
                <input
                  type="checkbox"
                  checked={showSatellite}
                  disabled={catalog !== null && !catalog.satelliteImagery.available}
                  onChange={(e) => setShowSatellite(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>3. Wind Direction &amp; Speed Vectors</span>
                <input type="checkbox" checked={showWindVectors} onChange={(e) => setShowWindVectors(e.target.checked)} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>4. Cloud Coverage (Per-Station %)</span>
                <input type="checkbox" checked={showCloudLabels} onChange={(e) => setShowCloudLabels(e.target.checked)} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>5. Rainfall Intensity (mm/h)</span>
                <input type="checkbox" checked={showRainLabels} onChange={(e) => setShowRainLabels(e.target.checked)} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>6. Marine Wave Heights (m)</span>
                <input type="checkbox" checked={showMarineLabels} onChange={(e) => setShowMarineLabels(e.target.checked)} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>7. Airport Runways (RPUO &amp; RPUY)</span>
                <input type="checkbox" checked={showAirports} onChange={(e) => setShowAirports(e.target.checked)} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>8. Flight Corridors (MNL/CRK ↔ BSO)</span>
                <input type="checkbox" checked={showCorridors} onChange={(e) => setShowCorridors(e.target.checked)} />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>9. Tropical Cyclone Advisory Panel</span>
                <input type="checkbox" checked={showCycloneInfo} onChange={(e) => setShowCycloneInfo(e.target.checked)} />
              </label>
            </div>

            {/* Radar Playback */}
            {showRadar && (
              <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Radar Frame (PHT)</span>
                  <span className="font-mono-tabular font-medium text-[#08243B] dark:text-white">
                    {currentFrame
                      ? currentFrame.manilaLabel
                      : catalog?.precipitationRadar.error
                        ? 'Unavailable'
                        : 'Loading...'}
                  </span>
                </div>
                {radarFrames.length > 0 && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setPlaying((p) => !p)}
                      aria-label={playing ? 'Pause radar animation' : 'Play radar animation'}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, radarFrames.length - 1)}
                      value={Math.min(frameIndex, Math.max(0, radarFrames.length - 1))}
                      onChange={(e) => {
                        setPlaying(false);
                        setFrameIndex(Number(e.target.value));
                      }}
                      className="flex-1 accent-[#0F4C81]"
                      aria-label="Radar timeline scrubber"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Layer Metadata & Attribution */}
            {catalog && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] space-y-1 text-slate-600 dark:text-slate-400">
                <div className="font-semibold text-[#08243B] dark:text-slate-200">
                  Layer Metadata &amp; Attribution
                </div>
                <div>
                  <strong>Radar:</strong> {catalog.precipitationRadar.provider} ·{' '}
                  {catalog.precipitationRadar.available
                    ? `${radarFrames.length} past frames`
                    : 'Unavailable'}
                </div>
                <div>
                  <strong>Legend:</strong> {catalog.precipitationRadar.legend}
                </div>
                <div>
                  <strong>Satellite:</strong> {catalog.satelliteImagery.product} (
                  {catalog.satelliteImagery.available
                    ? catalog.satelliteImagery.manilaLabel
                    : 'Unavailable'}
                  )
                </div>
                <div>
                  <strong>Coverage:</strong> Batanes Province &amp; Luzon Strait (19–22°N, 120–123.5°E)
                </div>
                <div>
                  <strong>Attribution:</strong> {catalog.precipitationRadar.attribution} ·{' '}
                  {catalog.satelliteImagery.attribution} · Open-Meteo
                </div>
              </div>
            )}

            {showCycloneInfo && catalog && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs space-y-1.5">
                <div className="font-semibold text-amber-900 dark:text-amber-200">
                  Tropical Cyclone Track: Official PAGASA Feed Required
                </div>
                <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
                  {catalog.tropicalCyclone.note}
                </p>
                <a
                  href={catalog.tropicalCyclone.officialUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline"
                >
                  <span>Open Official PAGASA Bulletins</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Raster Layer Opacity</span>
                <span className="font-mono-tabular">{Math.round(layerOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.95}
                step={0.05}
                value={layerOpacity}
                onChange={(e) => setLayerOpacity(Number(e.target.value))}
                className="w-full accent-[#0F4C81]"
                aria-label="Raster layer opacity"
              />
            </div>

            {catalogError && (
              <p className="text-xs text-red-700 dark:text-red-400">{catalogError}</p>
            )}
          </div>

          {/* Quick Jump to Station & Regional Corridors */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[#08243B] dark:text-white">
                Focus Location
              </div>
              <button
                type="button"
                onClick={fitCorridorsView}
                className="text-xs font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline cursor-pointer"
              >
                View Flight Corridors
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {BATANES_STATIONS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => flyToStation(st.id)}
                  className={`px-3 py-2 text-left text-xs rounded-lg border transition-colors cursor-pointer ${
                    st.id === selectedStation
                      ? 'border-[#0F4C81] bg-[#0F4C81]/10 text-[#0F4C81] dark:border-[#70E9CE] dark:text-[#70E9CE]'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="font-semibold">{st.municipality}</div>
                  <div className="font-mono-tabular text-[11px] opacity-75">{st.code}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Live Coordinate Weather Probe */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#08243B] dark:text-white">
              <Crosshair className="w-4 h-4 text-[#006E70]" />
              <span>Coordinate Weather Probe</span>
            </div>
            {probeLoading ? (
              <p className="text-xs text-slate-500">Querying live Open-Meteo telemetry...</p>
            ) : probeError ? (
              <p className="text-xs text-red-700 dark:text-red-400">{probeError}</p>
            ) : probeBundle ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular font-semibold text-[#08243B] dark:text-white">
                    {probeBundle.station.lat.toFixed(3)}°N, {probeBundle.station.lon.toFixed(3)}°E
                  </span>
                  <AdvisoryLabel band={probeBundle.risk.overallBand} />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 font-mono-tabular">
                  <div>
                    Temp:{' '}
                    {probeBundle.current.temperatureC !== null
                      ? `${probeBundle.current.temperatureC.toFixed(1)}°C`
                      : 'N/A'}
                  </div>
                  <div>
                    Wind:{' '}
                    {probeBundle.current.windSpeedKt !== null
                      ? `${probeBundle.current.windSpeedKt} kt ${probeBundle.current.windCardinal}`
                      : 'N/A'}
                  </div>
                  <div>
                    Gusts:{' '}
                    {probeBundle.current.windGustsKt !== null
                      ? `${probeBundle.current.windGustsKt} kt`
                      : 'N/A'}
                  </div>
                  <div>
                    Rain:{' '}
                    {probeBundle.current.precipitationMm !== null
                      ? `${probeBundle.current.precipitationMm.toFixed(1)} mm/h`
                      : 'N/A'}
                  </div>
                  <div>
                    Pressure:{' '}
                    {probeBundle.current.surfacePressureHpa !== null
                      ? `${probeBundle.current.surfacePressureHpa} hPa`
                      : 'N/A'}
                  </div>
                  <div>
                    Wave:{' '}
                    {probeBundle.maritime.waveHeightM !== null
                      ? `${probeBundle.maritime.waveHeightM.toFixed(2)} m`
                      : 'Land'}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any marker for station popups, or click anywhere inside Batanes / Luzon Strait (19–22°N, 120–123.5°E) to sample live weather.
              </p>
            )}
          </div>
        </aside>

        {/* Right Interactive Map Stage */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-[#08243B] min-h-[560px] flex flex-col">
          <div ref={mapContainerRef} className="w-full flex-1 min-h-[560px]" />
        </div>
      </div>
    </div>
  );
}
