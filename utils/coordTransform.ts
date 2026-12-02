import type { BoardingStop, GeoCoordinates, TravelMode } from '../types';

const PI = Math.PI;
const A = 6378245.0;
const EE = 0.00669342162296594323;
const X_PI = (PI * 3000.0) / 180.0;

const isOutOfChina = (lat: number, lng: number): boolean =>
  lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;

const transformLat = (x: number, y: number): number => {
  let ret =
    -100.0 +
    2.0 * x +
    3.0 * y +
    0.2 * y * y +
    0.1 * x * y +
    0.2 * Math.sqrt(Math.abs(x));
  ret +=
    ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) /
    3.0;
  ret +=
    ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
  ret +=
    ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) *
      2.0) /
    3.0;
  return ret;
};

const transformLng = (x: number, y: number): number => {
  let ret =
    300.0 +
    x +
    2.0 * y +
    0.1 * x * x +
    0.1 * x * y +
    0.1 * Math.sqrt(Math.abs(x));
  ret +=
    ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) /
    3.0;
  ret +=
    ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
  ret +=
    ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) *
      2.0) /
    3.0;
  return ret;
};

/**
 * WGS-84 (GPS / OpenStreetMap) -> GCJ-02 (高德地图 / 腾讯地图 / Apple 地图中国区)
 */
export const wgs84ToGcj02 = (coords: GeoCoordinates): GeoCoordinates => {
  const { lat, lng } = coords;
  if (isOutOfChina(lat, lng)) {
    return { lat, lng };
  }
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
  return {
    lat: Number((lat + dLat).toFixed(6)),
    lng: Number((lng + dLng).toFixed(6)),
  };
};

/**
 * GCJ-02 -> BD-09 (百度地图)
 */
export const gcj02ToBd09 = (coords: GeoCoordinates): GeoCoordinates => {
  const { lat, lng } = coords;
  const z = Math.sqrt(lng * lng + lat * lat) + 0.00002 * Math.sin(lat * X_PI);
  const theta = Math.atan2(lat, lng) + 0.000003 * Math.cos(lng * X_PI);
  return {
    lat: Number((z * Math.sin(theta) + 0.006).toFixed(6)),
    lng: Number((z * Math.cos(theta) + 0.0065).toFixed(6)),
  };
};

export const wgs84ToBd09 = (coords: GeoCoordinates): GeoCoordinates =>
  gcj02ToBd09(wgs84ToGcj02(coords));

export interface NavigationLinks {
  amap: string;
  baidu: string;
  apple: string;
}

/**
 * 生成各主流地图的通用导航链接（移动端自动尝试唤起 App，桌面端回退到网页版）
 */
export const buildNavigationLinks = (
  stop: BoardingStop,
  travelMode: TravelMode
): NavigationLinks => {
  const gcj = wgs84ToGcj02(stop.coords);
  const bd = gcj02ToBd09(gcj);
  const encodedName = encodeURIComponent(`东南大学${stop.name}`);

  const amapMode = travelMode === 'walk' ? 'walk' : 'ride';
  const baiduMode = travelMode === 'walk' ? 'walking' : 'riding';
  const appleDirFlg = travelMode === 'walk' ? 'w' : 'c';

  return {
    amap: `https://uri.amap.com/navigation?to=${gcj.lng},${gcj.lat},${encodedName}&mode=${amapMode}&policy=0&src=seu-lantai-bus&coordinate=gaode&callnative=1`,
    baidu: `https://api.map.baidu.com/direction?destination=latlng:${bd.lat},${bd.lng}|name:${encodedName}&mode=${baiduMode}&coord_type=bd09ll&output=html&src=webapp.seu.lantai`,
    apple: `https://maps.apple.com/?daddr=${gcj.lat},${gcj.lng}&q=${encodedName}&dirflg=${appleDirFlg}`,
  };
};
