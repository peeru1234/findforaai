import React, { useEffect } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import {
  CAMPUS_LANDMARKS,
  DEFAULT_CAMPUS_ORIGIN,
  resolveLandmarkCoordinates,
  type CampusOriginConfig,
} from '../config/campus';

interface LocationPickerMapProps {
  zoneId: string;
  latitude: number | null;
  longitude: number | null;
  onSelectCoordinates: (lat: number, lng: number, matchedZoneId?: string) => void;
  origin?: CampusOriginConfig;
}

function createPinIcon(color: string, label: string) {
  return L.divIcon({
    className: 'findora-leaflet-pin',
    html: `<div style="display:flex;align-items:center;gap:4px;transform:translate(-50%,-50%);">
      <span style="width:14px;height:14px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 0 10px ${color};display:inline-block;"></span>
      <span style="background:rgba(8,13,27,0.88);color:#e2e8f0;padding:1px 6px;border-radius:6px;font-size:10px;border:1px solid rgba(56,189,248,0.35);white-space:nowrap;">${label}</span>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

const MapRecenter: React.FC<{ lat: number; lng: number }> = ({ lat, lng }) => {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom(), { animate: true });
  }, [lat, lng, map]);
  return null;
};

const ClickHandler: React.FC<{ onPick: (lat: number, lng: number) => void }> = ({ onPick }) => {
  useMapEvents({
    click(e) {
      onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
};

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({
  zoneId,
  latitude,
  longitude,
  onSelectCoordinates,
  origin = DEFAULT_CAMPUS_ORIGIN,
}) => {
  const fallback = resolveLandmarkCoordinates(zoneId, origin);
  const activeLat = latitude ?? fallback.lat;
  const activeLng = longitude ?? fallback.lng;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>Click anywhere on the OpenStreetMap or pick a campus landmark (no GPS required)</span>
        <span className="font-mono text-cyan-300">
          {activeLat.toFixed(5)}, {activeLng.toFixed(5)}
        </span>
      </div>
      <div className="h-56 w-full overflow-hidden rounded-2xl border border-slate-700/80">
        <MapContainer
          center={[activeLat, activeLng]}
          zoom={origin.zoom}
          scrollWheelZoom={false}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapRecenter lat={activeLat} lng={activeLng} />
          <ClickHandler onPick={(lat, lng) => onSelectCoordinates(lat, lng)} />

          {CAMPUS_LANDMARKS.map((lm) => {
            const coords = resolveLandmarkCoordinates(lm.id, origin);
            return (
              <Marker
                key={lm.id}
                position={[coords.lat, coords.lng]}
                icon={createPinIcon('#38BDF8', lm.shortName)}
                eventHandlers={{
                  click: () => onSelectCoordinates(coords.lat, coords.lng, lm.id),
                }}
              >
                <Popup>
                  <div className="text-xs text-slate-900">
                    <strong>{lm.name}</strong>
                    <br />
                    {lm.securityDeskName}
                  </div>
                </Popup>
              </Marker>
            );
          })}

          <Marker
            position={[activeLat, activeLng]}
            icon={createPinIcon('#F43F5E', 'Selected Spot')}
          />
        </MapContainer>
      </div>
    </div>
  );
};
