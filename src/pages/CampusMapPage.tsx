import React, { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { Link } from 'react-router-dom';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { Building2, Compass, Filter, MapPin, Search, ShieldCheck, Sliders } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import {
  CAMPUS_LANDMARKS,
  DEFAULT_CAMPUS_ORIGIN,
  resolveLandmarkCoordinates,
  resolveReportMapCoordinates,
  type CampusLandmarkKind,
  type CampusOriginConfig,
} from '../config/campus';
import { useAppData } from '../context/AppDataContext';
import type { ItemCategory } from '../types';

const CATEGORIES: ('all' | ItemCategory)[] = [
  'all',
  'Electronics',
  'Keys & Access',
  'Wallets & IDs',
  'Bags & Backpacks',
  'Audio & Wearables',
  'Academic & Books',
  'Personal Accessories',
  'Other',
];

const LANDMARK_COLORS: Record<CampusLandmarkKind, string> = {
  library: '#38BDF8',
  canteen: '#F59E0B',
  classroom: '#8B5CF6',
  parking: '#60A5FA',
  hostel: '#A855F7',
};

function makeMarkerIcon(color: string, label: string, pulse = false) {
  const ring = pulse
    ? `box-shadow:0 0 0 4px ${color}44, 0 0 12px ${color};`
    : `box-shadow:0 0 10px ${color};`;
  return L.divIcon({
    className: 'findora-map-marker',
    html: `<div style="display:flex;align-items:center;gap:5px;transform:translate(-50%,-50%);">
      <span style="width:14px;height:14px;border-radius:9999px;background:${color};border:2px solid #ffffff;${ring}display:inline-block;"></span>
      <span style="background:rgba(8,13,27,0.9);color:#f8fafc;padding:2px 7px;border-radius:7px;font-size:10px;font-weight:600;border:1px solid ${color}88;white-space:nowrap;">${label}</span>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

const RecenterController: React.FC<{ lat: number; lng: number; zoom: number }> = ({
  lat,
  lng,
  zoom,
}) => {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], zoom, { animate: true });
  }, [lat, lng, zoom, map]);
  return null;
};

export const CampusMapPage: React.FC = () => {
  const { publicReports, isLiveBackend } = useAppData();

  const [origin, setOrigin] = useState<CampusOriginConfig>(DEFAULT_CAMPUS_ORIGIN);
  const [configOpen, setConfigOpen] = useState(false);
  const [latInput, setLatInput] = useState(String(DEFAULT_CAMPUS_ORIGIN.lat));
  const [lngInput, setLngInput] = useState(String(DEFAULT_CAMPUS_ORIGIN.lng));

  const [areaQuery, setAreaQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ItemCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [selectedZoneId, setSelectedZoneId] = useState<string>(CAMPUS_LANDMARKS[0].id);

  const filteredLandmarks = useMemo(() => {
    const q = areaQuery.trim().toLowerCase();
    if (!q) return CAMPUS_LANDMARKS;
    return CAMPUS_LANDMARKS.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.shortName.toLowerCase().includes(q) ||
        l.kind.toLowerCase().includes(q) ||
        l.buildingCode.toLowerCase().includes(q)
    );
  }, [areaQuery]);

  const visiblePins = useMemo(() => {
    const q = areaQuery.trim().toLowerCase();
    return publicReports.filter((r) => {
      if (statusFilter !== 'all' && r.type !== statusFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.locationName.toLowerCase().includes(q) ||
        r.itemName.toLowerCase().includes(q) ||
        (r.zoneId || '').toLowerCase().includes(q)
      );
    });
  }, [publicReports, statusFilter, categoryFilter, areaQuery]);

  const selectedLandmark =
    CAMPUS_LANDMARKS.find((l) => l.id === selectedZoneId) || CAMPUS_LANDMARKS[0];
  const zoneReports = visiblePins.filter((r) => r.zoneId === selectedLandmark.id);

  const applyOrigin = (e: React.FormEvent) => {
    e.preventDefault();
    const nextLat = Number(latInput);
    const nextLng = Number(lngInput);
    if (
      Number.isFinite(nextLat) &&
      Number.isFinite(nextLng) &&
      nextLat >= -90 &&
      nextLat <= 90 &&
      nextLng >= -180 &&
      nextLng <= 180
    ) {
      setOrigin((prev) => ({ ...prev, lat: nextLat, lng: nextLng }));
      setConfigOpen(false);
    }
  };

  const focusCoords = resolveLandmarkCoordinates(selectedLandmark.id, origin);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <MapPin className="h-6 w-6 text-cyan-300" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Campus Location Intelligence Map
              </h1>
              <DemoBadge
                label={isLiveBackend ? 'Live OpenStreetMap + Pins' : 'Configurable Demo Campus'}
              />
            </div>
            <p className="mt-1 text-sm text-slate-400">
              React Leaflet + OpenStreetMap showing Library, Canteen, Classroom, Parking, Hostel,
              and Lost/Found item coordinates.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400/50 transition"
          >
            <Sliders className="h-3.5 w-3.5 text-cyan-300" />
            Configure Campus Coordinates
          </button>
        </div>

        {/* Configurable Campus Coordinates Panel */}
        {configOpen && (
          <form
            onSubmit={applyOrigin}
            className="glass-panel rounded-2xl p-4 flex flex-wrap items-end gap-3"
          >
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Campus Origin Latitude</label>
              <input
                type="text"
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Campus Origin Longitude</label>
              <input
                type="text"
                value={lngInput}
                onChange={(e) => setLngInput(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
            >
              Update Origin
            </button>
            <p className="text-[11px] text-slate-400">
              Set <code>VITE_CAMPUS_CENTER_LAT</code> and <code>VITE_CAMPUS_CENTER_LNG</code> in{' '}
              <code>.env</code> for permanent deployment.
            </p>
          </form>
        )}

        {/* Search by Area + Category + Lost/Found Status Filters */}
        <div className="glass-panel rounded-2xl p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-cyan-400" />
            <input
              type="text"
              value={areaQuery}
              onChange={(e) => setAreaQuery(e.target.value)}
              placeholder="Search by campus area (Library, Canteen, Classroom, Parking, Hostel)..."
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 py-2 pl-10 pr-4 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <Filter className="h-3.5 w-3.5 text-cyan-300" />
              Filter:
            </span>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | ItemCategory)}
              aria-label="Filter map by category"
              className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'all' ? 'All Categories' : c}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/80 p-1">
              {(['all', 'lost', 'found'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setStatusFilter(t)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium capitalize transition ${
                    statusFilter === t
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* React Leaflet + OpenStreetMap */}
          <div className="lg:col-span-8 glass-panel rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="h-[440px] w-full overflow-hidden rounded-2xl border border-slate-800">
              <MapContainer
                center={[origin.lat, origin.lng]}
                zoom={origin.zoom}
                scrollWheelZoom
                style={{ height: '100%', width: '100%' }}
              >
                <TileLayer
                  attribution="&copy; OpenStreetMap contributors"
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <RecenterController lat={focusCoords.lat} lng={focusCoords.lng} zoom={origin.zoom} />

                {/* 5 Facility Markers: Library, Canteen, Classroom, Parking, Hostel */}
                {filteredLandmarks.map((lm) => {
                  const pos = resolveLandmarkCoordinates(lm.id, origin);
                  return (
                    <Marker
                      key={lm.id}
                      position={[pos.lat, pos.lng]}
                      icon={makeMarkerIcon(LANDMARK_COLORS[lm.kind], lm.shortName)}
                      eventHandlers={{
                        click: () => setSelectedZoneId(lm.id),
                      }}
                    >
                      <Popup>
                        <div className="text-xs text-slate-900 space-y-1">
                          <p className="font-bold">
                            {lm.name} ({lm.buildingCode})
                          </p>
                          <p>{lm.securityDeskName}</p>
                          <p>
                            Locker: {lm.recoveryLockerAvailable ? 'Available' : 'Security Desk Only'}
                          </p>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}

                {/* Lost & Found Item Markers */}
                {visiblePins.map((rep) => {
                  const pos = resolveReportMapCoordinates(
                    rep.zoneId,
                    rep.id,
                    null,
                    null,
                    origin
                  );
                  const isLost = rep.type === 'lost';
                  return (
                    <Marker
                      key={rep.id}
                      position={[pos.lat, pos.lng]}
                      icon={makeMarkerIcon(
                        isLost ? '#F43F5E' : '#10B981',
                        `${isLost ? 'LOST' : 'FOUND'}: ${rep.itemName}`,
                        true
                      )}
                    >
                      <Popup>
                        <div className="text-xs text-slate-900 space-y-1">
                          <p className="font-bold">{rep.itemName}</p>
                          <p>
                            {rep.type.toUpperCase()} • {rep.category}
                          </p>
                          <p>{rep.locationName}</p>
                          <Link
                            to={`/items/${rep.id}`}
                            className="inline-block font-semibold text-blue-600 underline"
                          >
                            View Case Details
                          </Link>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
              </MapContainer>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                  Lost Item
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  Found Item
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                  Campus Landmarks (Library, Canteen, Classroom, Parking, Hostel)
                </span>
              </div>
              <span className="font-mono text-[11px]">
                Origin: {origin.lat.toFixed(4)}, {origin.lng.toFixed(4)}
              </span>
            </div>
          </div>

          {/* Campus Area Selector & Zone Details */}
          <div className="lg:col-span-4 space-y-4">
            <div className="glass-panel rounded-3xl p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Compass className="h-3.5 w-3.5 text-cyan-300" />
                Campus Facilities
              </p>
              <div className="grid grid-cols-2 gap-2">
                {CAMPUS_LANDMARKS.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => setSelectedZoneId(lm.id)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                      selectedLandmark.id === lm.id
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-slate-400">{lm.buildingCode}</span>
                    <p className="font-semibold">{lm.shortName}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="glass-panel rounded-3xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-xs text-cyan-300">
                    {selectedLandmark.buildingCode}
                  </span>
                  <h2 className="font-display text-lg font-bold text-white">
                    {selectedLandmark.name}
                  </h2>
                </div>
                <Building2 className="h-5 w-5 text-cyan-300" />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Security Desk</span>
                  <span className="font-medium text-white">{selectedLandmark.securityDeskName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Smart Recovery Locker</span>
                  <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {selectedLandmark.recoveryLockerAvailable ? 'Available' : 'Desk Only'}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Filtered Items Here ({zoneReports.length})
                </p>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {zoneReports.length === 0 ? (
                    <p className="text-xs text-slate-500">No items match current filters in this area.</p>
                  ) : (
                    zoneReports.map((rep) => (
                      <Link
                        key={rep.id}
                        to={`/items/${rep.id}`}
                        className="block rounded-xl border border-slate-800 bg-slate-950/60 p-3 hover:border-cyan-400/40 transition"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] text-cyan-300">
                            {rep.caseCode}
                          </span>
                          <span
                            className={`text-[10px] font-semibold uppercase ${
                              rep.type === 'lost' ? 'text-rose-300' : 'text-emerald-300'
                            }`}
                          >
                            {rep.type}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-semibold text-white">{rep.itemName}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">{rep.locationName}</p>
                      </Link>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
};
