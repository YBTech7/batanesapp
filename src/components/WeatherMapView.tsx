import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, ExternalLink, Layers, Pause, Play, RefreshCw } from 'lucide-react';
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

  // Independent layer toggles (Phase 3)
  const [showRadar, setShowRadar] = useState(true);
  const [showSatellite, setShowSatellite] = useState(false);
  const [showWindVectors, setShowWindVectors] = useState(true);
  const [showCloudLabels, setShowCloudLabels] = useState(false);
  const [showRainLabels, setShowRainLabels] = useState(false);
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
          fillColor: '#38bdf8',
          fillOpacity: 0.85,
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

  // Base map switch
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

  // Precipitation Radar Layer (RainViewer Past Frames)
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

  // Verified NASA GIBS / JMA Himawari AHI Band 13 Clean IR Satellite Layer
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

  // Airport Runway Axes Layer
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

  // Flight Corridors Layer (MNL↔BSO, CRK↔BSO, BSO↔RPUY)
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
          color: '#0284c7',
          weight: 2.5,
          dashArray: '6 6',
          opacity: 0.85,
        }
      )
        .bindTooltip(`${corridor.label} — ${corridor.carriers}`)
        .addTo(group);

      L.circleMarker([corridor.from.lat, corridor.from.lon], {
        radius: 5,
        color: '#0f4c81',
        fillColor: '#ffffff',
        fillOpacity: 1,
        weight: 2,
      })
        .bindTooltip(`${corridor.from.code}: ${corridor.from.name}`)
        .addTo(group);
    });
  }, [showCorridors, catalog]);

  // Station Telemetry Pins (Wind Vectors / Cloud % / Rainfall mm/h — No Fabricated Interpolation!)
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showWindVectors && !showCloudLabels && !showRainLabels && !showAirports) return;

    const bandColor: Record<string, string> = {
      NOMINAL: '#15803d',
      WATCH: '#b45309',
      ELEVATED: '#c2410c',
      SEVERE: '#b91c1c',
    };

    BATANES_STATIONS.forEach((st) => {
      const snap = summaries.find((s) => s.station.id === st.id);
      const color = snap ? bandColor[snap.advisoryBand] : '#0f4c81';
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
              box-shadow:0 2px 8px rgba(15,23,42,0.35);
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
              background:rgba(15,23,42,0.9);
              color:#ffffff;
              font-size:10px;
              font-family:JetBrains Mono,monospace;
              white-space:nowrap;
            ">${labelParts.join(' · ')}</div>
          </div>
        `,
        iconSize: [0, 0],
      });

      const marker = L.marker([st.lat, st.lon], { icon }).addTo(group);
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
    showAirports,
  ]);

  // Playback loop for Radar frames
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
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Interactive Batanes Radar, Satellite &amp; Aviation Map
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Verified RainViewer precipitation radar, NASA EOSDIS GIBS / JMA Himawari IR satellite,
            station telemetry, flight corridors, and coordinate probe
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadLayers(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Reload Map Layers</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Control & Point Probe Column */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Layer Controls */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Layers className="w-4 h-4 text-slate-500" />
              <span>Independent Map Layers</span>
            </div>

            <div className="space-y-2">
              <div className="text-xs text-slate-500 dark:text-slate-400">Base Cartography</div>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                {(Object.keys(BASE_LAYERS) as BaseMapStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setBaseStyle(style)}
                    className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      baseStyle === style
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {BASE_LAYERS[style].label}
                  </button>
                ))}
              </div>
            </div>

            {/* 8 Independent Layer Checkboxes */}
            <div className="space-y-2 pt-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Atmospheric &amp; Aviation Overlays
              </div>
              <div className="space-y-2 text-xs">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">
                    1. Precipitation Radar (RainViewer)
                  </span>
                  <input
                    type="checkbox"
                    checked={showRadar}
                    onChange={(e) => setShowRadar(e.target.checked)}
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">
                    2. Satellite IR (NASA GIBS Himawari)
                  </span>
                  <input
                    type="checkbox"
                    checked={showSatellite}
                    disabled={catalog !== null && !catalog.satelliteImagery.available}
                    onChange={(e) => setShowSatellite(e.target.checked)}
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">
                    3. Station Wind Vectors
                  </span>
                  <input
                    type="checkbox"
                    checked={showWindVectors}
                    onChange={(e) => setShowWindVectors(e.target.checked)}
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">
                    4. Cloud Coverage (Per-Station %)
                  </span>
                  <input
                    type="checkbox"
                    checked={showCloudLabels}
                    onChange={(e) => setShowCloudLabels(e.target.checked)}
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">
                    5. Rainfall Intensity (Per-Station mm/h)
                  </span>
                  <input
                    type="checkbox"
                    checked={showRainLabels}
                    onChange={(e) => setShowRainLabels(e.target.checked)}
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">
                    6. Airport Runways (RPUO &amp; RPUY)
                  </span>
                  <input
                    type="checkbox"
                    checked={showAirports}
                    onChange={(e) => setShowAirports(e.target.checked)}
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">
                    7. Flight Corridors (MNL/CRK ↔ BSO)
                  </span>
                  <input
                    type="checkbox"
                    checked={showCorridors}
                    onChange={(e) => setShowCorridors(e.target.checked)}
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">
                    8. Tropical Cyclone Advisory Panel
                  </span>
                  <input
                    type="checkbox"
                    checked={showCycloneInfo}
                    onChange={(e) => setShowCycloneInfo(e.target.checked)}
                  />
                </label>
              </div>
            </div>

            {/* Radar Playback & Opacity */}
            {showRadar && (
              <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Radar Frame (PHT)</span>
                  <span className="font-mono-tabular font-medium text-slate-900 dark:text-white">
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

                {catalog?.precipitationRadar.legend && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Legend: {catalog.precipitationRadar.legend}
                  </p>
                )}
              </div>
            )}

            {/* Satellite Metadata & Attribution */}
            {showSatellite && catalog && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] space-y-1 text-slate-600 dark:text-slate-400">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  {catalog.satelliteImagery.product}
                </div>
                <div>
                  Status:{' '}
                  {catalog.satelliteImagery.available
                    ? `Live (${catalog.satelliteImagery.manilaLabel})`
                    : 'Unavailable'}
                </div>
                <div>{catalog.satelliteImagery.attribution}</div>
              </div>
            )}

            {/* Tropical Cyclone Honest Status Panel */}
            {showCycloneInfo && catalog && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs space-y-1.5">
                <div className="font-semibold text-amber-900 dark:text-amber-200">
                  Tropical Cyclone Track Layer: Official PAGASA Feed Required
                </div>
                <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
                  {catalog.tropicalCyclone.note}
                </p>
                <a
                  href={catalog.tropicalCyclone.officialUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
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
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Focus Sector
              </div>
              <button
                type="button"
                onClick={fitCorridorsView}
                className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline cursor-pointer"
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
                      ? 'border-[#0F4C81] bg-[#0F4C81]/5 text-[#0F4C81] dark:border-sky-400 dark:text-sky-300'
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
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Crosshair className="w-4 h-4 text-slate-500" />
              <span>Coordinate Weather Probe</span>
            </div>
            {probeLoading ? (
              <p className="text-xs text-slate-500">Querying live Open-Meteo telemetry...</p>
            ) : probeError ? (
              <p className="text-xs text-red-700 dark:text-red-400">{probeError}</p>
            ) : probeBundle ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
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
                Click anywhere inside Batanes or the Luzon Strait (19–22°N, 120–123.5°E) to sample
                live surface winds, pressure, rain, and wave height.
              </p>
            )}
          </div>
        </aside>

        {/* Right Interactive Map Stage */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-900 min-h-[540px] flex flex-col">
          <div ref={mapContainerRef} className="w-full flex-1 min-h-[540px]" />
        </div>
      </div>
    </div>
  );
}
