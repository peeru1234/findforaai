export type CampusLandmarkKind =
  | 'library'
  | 'canteen'
  | 'classroom'
  | 'parking'
  | 'hostel';

export interface CampusLandmark {
  id: string;
  kind: CampusLandmarkKind;
  name: string;
  shortName: string;
  buildingCode: string;
  latOffset: number;
  lngOffset: number;
  securityDeskName: string;
  recoveryLockerAvailable: boolean;
}

export interface CampusOriginConfig {
  campusName: string;
  lat: number;
  lng: number;
  zoom: number;
}

const DEFAULT_LAT = Number(import.meta.env.VITE_CAMPUS_CENTER_LAT) || 37.7749;
const DEFAULT_LNG = Number(import.meta.env.VITE_CAMPUS_CENTER_LNG) || -122.4194;
const DEFAULT_ZOOM = Number(import.meta.env.VITE_CAMPUS_ZOOM) || 16;
const DEFAULT_NAME =
  (import.meta.env.VITE_CAMPUS_NAME as string | undefined) || 'Configurable Campus Grid';

export const DEFAULT_CAMPUS_ORIGIN: CampusOriginConfig = {
  campusName: DEFAULT_NAME,
  lat: DEFAULT_LAT,
  lng: DEFAULT_LNG,
  zoom: DEFAULT_ZOOM,
};

/**
 * Five core campus facility markers offset dynamically from the configurable campus origin.
 * Never assumes or hardcodes a specific real-world university unless configured via env/UI.
 */
export const CAMPUS_LANDMARKS: CampusLandmark[] = [
  {
    id: 'zone-library',
    kind: 'library',
    name: 'Central Library',
    shortName: 'Library',
    buildingCode: 'FAC-LIB',
    latOffset: 0.0014,
    lngOffset: -0.0018,
    securityDeskName: 'Library Atrium Desk (24/7)',
    recoveryLockerAvailable: true,
  },
  {
    id: 'zone-union',
    kind: 'canteen',
    name: 'Campus Canteen & Union',
    shortName: 'Canteen',
    buildingCode: 'FAC-CAN',
    latOffset: 0.0005,
    lngOffset: 0.0015,
    securityDeskName: 'Canteen & Union Locker Hub',
    recoveryLockerAvailable: true,
  },
  {
    id: 'zone-science',
    kind: 'classroom',
    name: 'Academic Classroom Block',
    shortName: 'Classroom',
    buildingCode: 'FAC-CLS',
    latOffset: -0.0012,
    lngOffset: -0.0011,
    securityDeskName: 'Classroom Block West Desk',
    recoveryLockerAvailable: true,
  },
  {
    id: 'zone-parking',
    kind: 'parking',
    name: 'North Campus Parking Plaza',
    shortName: 'Parking',
    buildingCode: 'FAC-PRK',
    latOffset: 0.0021,
    lngOffset: 0.0009,
    securityDeskName: 'Parking Gate Security Booth',
    recoveryLockerAvailable: false,
  },
  {
    id: 'zone-stadium',
    kind: 'hostel',
    name: 'Student Hostel & Quad',
    shortName: 'Hostel',
    buildingCode: 'FAC-HST',
    latOffset: -0.0019,
    lngOffset: 0.0021,
    securityDeskName: 'Hostel Reception & Locker Bay',
    recoveryLockerAvailable: true,
  },
];

export function resolveLandmarkCoordinates(
  landmarkId: string,
  origin: CampusOriginConfig = DEFAULT_CAMPUS_ORIGIN
): { lat: number; lng: number } {
  const lm =
    CAMPUS_LANDMARKS.find((l) => l.id === landmarkId) || CAMPUS_LANDMARKS[0];
  return {
    lat: Number((origin.lat + lm.latOffset).toFixed(6)),
    lng: Number((origin.lng + lm.lngOffset).toFixed(6)),
  };
}

/** Deterministic small offset so demo items inside the same zone don't stack identically */
export function resolveReportMapCoordinates(
  zoneId: string | undefined,
  seedStr: string,
  explicitLat?: number | null,
  explicitLng?: number | null,
  origin: CampusOriginConfig = DEFAULT_CAMPUS_ORIGIN
): { lat: number; lng: number } {
  if (
    typeof explicitLat === 'number' &&
    typeof explicitLng === 'number' &&
    !Number.isNaN(explicitLat) &&
    !Number.isNaN(explicitLng)
  ) {
    return { lat: explicitLat, lng: explicitLng };
  }
  const base = resolveLandmarkCoordinates(zoneId || 'zone-library', origin);
  let hash = 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) % 1000;
  }
  const jitterLat = ((hash % 21) - 10) * 0.000035;
  const jitterLng = (((hash >> 3) % 21) - 10) * 0.000035;
  return {
    lat: Number((base.lat + jitterLat).toFixed(6)),
    lng: Number((base.lng + jitterLng).toFixed(6)),
  };
}
