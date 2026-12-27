export interface GeoPoint {
  lat: number;
  lng: number;
  accuracy?: number;
}

export function getDistanceMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

export function requestCurrentCoords(timeoutMs = 10000): Promise<GeoPoint | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: +pos.coords.latitude.toFixed(6),
          lng: +pos.coords.longitude.toFixed(6),
          accuracy: Math.round(pos.coords.accuracy || 0),
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 }
    );
  });
}

export function evaluateGeoAttendance(
  teacherLoc?: GeoPoint | null,
  studentLoc?: GeoPoint | null,
  radiusMeters = 300
): { status: 'PRESENT' | 'ABSENT'; distanceM?: number; note: string } {
  if (!teacherLoc) {
    return { status: 'PRESENT', note: 'Online Verified' };
  }
  if (!studentLoc) {
    return { status: 'ABSENT', note: 'GPS Denied / Unavailable' };
  }
  const distanceM = getDistanceMeters(teacherLoc, studentLoc);
  if (distanceM <= radiusMeters) {
    return { status: 'PRESENT', distanceM, note: `On-Campus (${distanceM}m)` };
  }
  return { status: 'ABSENT', distanceM, note: `Off-Campus (${distanceM}m > ${radiusMeters}m)` };
}
