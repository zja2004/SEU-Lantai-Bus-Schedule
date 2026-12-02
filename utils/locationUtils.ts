import type {
  BoardingStop,
  GeoCoordinates,
  NearestStopResult,
  RoutingSource,
  StopDistanceEstimate,
  TravelMode,
} from '../types';
import {
  routeToStopsOnCampusGraph,
  TRAVEL_MODE_PROFILES,
} from './campusRouter';

// 上车点参考坐标（WGS-84，与浏览器 Geolocation API 及 OpenStreetMap 路网保持一致）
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

export interface TravelModeMeta {
  id: TravelMode;
  label: string;
  actionLabel: string;
  speedHint: string;
}

export const TRAVEL_MODES: readonly TravelModeMeta[] = [
  { id: 'walk', label: '步行', actionLabel: '步行', speedHint: '约 4.8 km/h' },
  { id: 'bike', label: '自行车', actionLabel: '骑行', speedHint: '约 13 km/h' },
  { id: 'ebike', label: '电动车', actionLabel: '电动车', speedHint: '约 20 km/h' },
] as const;

export const getTravelModeMeta = (mode: TravelMode): TravelModeMeta =>
  TRAVEL_MODES.find((m) => m.id === mode) ?? TRAVEL_MODES[0];

const EARTH_RADIUS_METERS = 6371000;
// 超出校园离线地图范围时的兜底绕行系数
const FALLBACK_DETOUR_FACTOR = 1.28;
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

const estimateFallbackFromStraightDistance = (
  straightMeters: number,
  travelMode: TravelMode
): {
  routeMeters: number;
  estimatedSeconds: number;
  estimatedMinutes: number;
  isNearby: boolean;
} => {
  const safeStraight = Math.max(0, straightMeters);
  const isNearby = safeStraight <= NEARBY_THRESHOLD_METERS;
  const profile = TRAVEL_MODE_PROFILES[travelMode];
  const routeMeters = isNearby
    ? Math.round(safeStraight)
    : Math.round(safeStraight * FALLBACK_DETOUR_FACTOR);
  const bufferSec = isNearby ? 0 : profile.startBufferSec;
  const estimatedSeconds = isNearby
    ? Math.max(15, Math.round(routeMeters / 1.33))
    : Math.round(routeMeters / profile.speedMps + bufferSec);
  const estimatedMinutes = isNearby
    ? 1
    : Math.max(1, Math.round(estimatedSeconds / 60));

  return {
    routeMeters,
    estimatedSeconds,
    estimatedMinutes,
    isNearby,
  };
};

/**
 * 根据用户当前经纬度与出行方式，优先使用离线校园真实路网计算到达两个上车点的最短路径与耗时，
 * 超出校园路网覆盖范围时自动降级为 Haversine 估算。
 */
export const evaluateNearestStop = (
  userCoords: GeoCoordinates,
  travelMode: TravelMode = 'walk',
  accuracyMeters?: number
): NearestStopResult => {
  const graphRoutes = routeToStopsOnCampusGraph(
    userCoords,
    BOARDING_STOPS.map((stop) => ({ id: stop.id, coords: stop.coords })),
    travelMode
  );

  const routingSource: RoutingSource = graphRoutes ? 'campus_graph' : 'fallback';

  const estimates: StopDistanceEstimate[] = BOARDING_STOPS.map(
    (stop): StopDistanceEstimate => {
    const straightMeters = calculateHaversineMeters(userCoords, stop.coords);
    const isNearby = straightMeters <= NEARBY_THRESHOLD_METERS;

    const graphRoute = graphRoutes?.get(stop.id);
    if (graphRoute) {
      const estimatedMinutes = isNearby
        ? 1
        : Math.max(1, Math.round(graphRoute.estimatedSeconds / 60));

      return {
        stop,
        straightMeters,
        routeMeters: graphRoute.routeMeters,
        estimatedMinutes,
        estimatedSeconds: graphRoute.estimatedSeconds,
        crossingCount: graphRoute.crossingCount,
        routingSource: 'campus_graph',
        isNearby,
      };
    }

    const fallback = estimateFallbackFromStraightDistance(
      straightMeters,
      travelMode
    );
    return {
      stop,
      straightMeters,
      routeMeters: fallback.routeMeters,
      estimatedMinutes: fallback.estimatedMinutes,
      estimatedSeconds: fallback.estimatedSeconds,
      crossingCount: 0,
      routingSource: 'fallback',
      isNearby: fallback.isNearby,
    };
  }).sort((a, b) => {
    // 优先按真实估算耗时排序（更能体现绕行围墙/台阶的真实快慢），耗时相同时按路径距离排序
    if (a.estimatedSeconds !== b.estimatedSeconds) {
      return a.estimatedSeconds - b.estimatedSeconds;
    }
    return a.routeMeters - b.routeMeters;
  });

  const [nearest, other] = estimates;

  return {
    travelMode,
    nearest,
    other,
    all: estimates,
    isFarFromCampus: nearest.straightMeters > FAR_FROM_CAMPUS_METERS,
    routingSource,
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

export const formatTravelDuration = (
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
  travelMinutes: number
): { level: CatchabilityLevel; label: string } => {
  if (minutesUntil >= travelMinutes + 2) {
    return { level: 'comfortable', label: '来得及' };
  }
  if (minutesUntil >= travelMinutes) {
    return { level: 'tight', label: '抓紧出发' };
  }
  return { level: 'unlikely', label: '可能赶不上' };
};
