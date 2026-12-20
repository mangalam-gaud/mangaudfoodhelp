export interface DirectionsInput {
  destLat?: number | null;
  destLng?: number | null;
  destLabel?: string;
  originLat?: number | null;
  originLng?: number | null;
}

export function isValidCoordPair(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function buildGoogleMapsDirectionsUrl({
  destLat,
  destLng,
  destLabel,
  originLat,
  originLng,
}: DirectionsInput): string {
  const params = new URLSearchParams({ api: '1' });

  if (isValidCoordPair(destLat, destLng)) {
    params.set('destination', `${destLat!.toFixed(6)},${destLng!.toFixed(6)}`);
  } else {
    const cleanQuery = `${(destLabel || 'Mumbai').trim()}, Mumbai, India`;
    params.set('destination', cleanQuery);
  }

  if (isValidCoordPair(originLat, originLng)) {
    params.set('origin', `${originLat!.toFixed(6)},${originLng!.toFixed(6)}`);
  }

  params.set('travelmode', 'driving');
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function haversineDistanceKm(
  lat1?: number | null,
  lng1?: number | null,
  lat2?: number | null,
  lng2?: number | null
): number | null {
  if (!isValidCoordPair(lat1, lng1) || !isValidCoordPair(lat2, lng2)) {
    return null;
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2! - lat1!);
  const dLng = toRad(lng2! - lng1!);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1!)) *
      Math.cos(toRad(lat2!)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

export function isValidAvatarUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 350_000) return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  if (/^https:\/\/[A-Za-z0-9.-]+/.test(trimmed) && trimmed.length <= 512) {
    return true;
  }
  if (/^\/src\/assets\/images\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(trimmed)) {
    return true;
  }
  return false;
}

export const NEIGHBORHOOD_DEFAULT_COORDS: Record<string, [number, number]> = {
  'Kandivali West': [19.2056, 72.8479],
  'Kandivali East': [19.2119, 72.8732],
  'Borivali West': [19.2421, 72.8447],
  'Malad West': [19.1874, 72.8384],
  'Goregaon East': [19.1645, 72.8612],
  'Andheri East': [19.1197, 72.8697],
  'Bandra Kurla Complex': [19.0653, 72.8682],
};
