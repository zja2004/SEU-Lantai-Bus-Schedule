import type {
  BoardingStop,
  GeoCoordinates,
  NearestStopResult,
  StopDistanceEstimate,
} from '../types';

// 上车点参考坐标（WGS-84，与浏览器 Geolocation API 保持一致）
export const BOARDING_STOPS: readonly BoardingStop[] = [
  {
    id: 'lantai',
    name: '兰台研究生公寓',
    shortName: '兰台公寓',
    routeName: '从兰台出发',
    description: '兰台研究生公寓门岗接驳点',
    coords: {
      lat: 31.9028439,
      lng: 118.8132272,
    },
  },
  {
    id: 'north_gate',
    name: '北门转盘',
    shortName: '北门转盘',
    routeName: '前往兰台',
    description: '九龙湖校区北门转盘接驳点',
    coords: {
      lat: 31.8936631,
      lng: 118.8186983,
    },
  },
] as const;

const EARTH_RADIUS_METERS = 6371000;
// 步行路径绕行系数（将直线距离粗略折算为实际步行距离）
const WALKING_DETOUR_FACTOR = 1.25;
// 平均步行速度：约 75 米/分钟（约 4.5 公里/小时）
const WALKING_SPEED_METERS_PER_MIN = 75;
// 认为已在站点附近的直线距离阈值（米）
const NEARBY_THRESHOLD_METERS = 60;
// 认为距离校园较远的直线距离阈值（米）
const FAR_FROM_CAMPUS_METERS = 5000;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/**
 * 使用 Haversine 公式计算两个经纬度点之间的直线距离（米）
 */
export const calculateHaversineMeters = (
  from: GeoCoordinates,
  to: GeoCoordinates
): number => {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_METERS * c;
};

/**
 * 根据直线距离粗略估算步行距离与步行时间
 */
export const estimateWalkingFromStraightDistance = (
  straightMeters: number
): { walkingMeters: number; walkingMinutes: number; isNearby: boolean } => {
  const safeStraight = Math.max(0, straightMeters);
  const isNearby = safeStraight <= NEARBY_THRESHOLD_METERS;
  const walkingMeters = isNearby
    ? Math.round(safeStraight)
    : Math.round(safeStraight * WALKING_DETOUR_FACTOR);
  const walkingMinutes = isNearby
    ? 1
    : Math.max(1, Math.round(walkingMeters / WALKING_SPEED_METERS_PER_MIN));

  return {
    walkingMeters,
    walkingMinutes,
    isNearby,
  };
};

/**
 * 根据用户当前经纬度，判断距离最近的上车点并估算步行时间
 */
export const evaluateNearestStop = (
  userCoords: GeoCoordinates,
  accuracyMeters?: number
): NearestStopResult => {
  const estimates: StopDistanceEstimate[] = BOARDING_STOPS.map((stop) => {
    const straightMeters = calculateHaversineMeters(userCoords, stop.coords);
    const { walkingMeters, walkingMinutes, isNearby } =
      estimateWalkingFromStraightDistance(straightMeters);

    return {
      stop,
      straightMeters,
      walkingMeters,
      walkingMinutes,
      isNearby,
    };
  }).sort((a, b) => a.straightMeters - b.straightMeters);

  const [nearest, other] = estimates;

  return {
    nearest,
    other,
    all: estimates,
    isFarFromCampus: nearest.straightMeters > FAR_FROM_CAMPUS_METERS,
    userCoords,
    accuracyMeters,
    updatedAt: new Date(),
  };
};

export const formatDistance = (meters: number): string => {
  if (meters < 1000) {
    return `约 ${Math.max(10, Math.round(meters / 10) * 10)} 米`;
  }
  const km = meters / 1000;
  return km >= 10 ? `约 ${Math.round(km)} 公里` : `约 ${km.toFixed(1)} 公里`;
};

export const formatWalkingDuration = (
  minutes: number,
  isNearby: boolean
): string => {
  if (isNearby) {
    return '约 1 分钟内';
  }
  if (minutes < 60) {
    return `约 ${minutes} 分钟`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0
    ? `约 ${hours} 小时 ${remMinutes} 分钟`
    : `约 ${hours} 小时`;
};

export type CatchabilityLevel = 'comfortable' | 'tight' | 'unlikely';

export const getCatchability = (
  minutesUntil: number,
  walkingMinutes: number
): { level: CatchabilityLevel; label: string } => {
  if (minutesUntil >= walkingMinutes + 2) {
    return { level: 'comfortable', label: '来得及' };
  }
  if (minutesUntil >= walkingMinutes) {
    return { level: 'tight', label: '抓紧出发' };
  }
  return { level: 'unlikely', label: '可能赶不上' };
};
