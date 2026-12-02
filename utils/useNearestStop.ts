import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  GeoCoordinates,
  GeolocationStatus,
  NearestStopResult,
  TravelMode,
} from '../types';
import { evaluateNearestStop } from './locationUtils';

const TRAVEL_MODE_STORAGE_KEY = 'shuttle_travel_mode_v1';

const isTravelMode = (value: unknown): value is TravelMode =>
  value === 'walk' || value === 'bike' || value === 'ebike';

const loadSavedTravelMode = (): TravelMode => {
  try {
    const saved = localStorage.getItem(TRAVEL_MODE_STORAGE_KEY);
    if (isTravelMode(saved)) return saved;
  } catch {
    // 忽略隐私模式或存储受限错误
  }
  return 'walk';
};

export interface UseNearestStopReturn {
  status: GeolocationStatus;
  result: NearestStopResult | null;
  errorMessage: string | null;
  travelMode: TravelMode;
  setTravelMode: (mode: TravelMode) => void;
  locate: () => void;
}

const getGeolocationErrorMessage = (error: GeolocationPositionError): string => {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return '未获取定位权限，请在浏览器中允许访问位置后重试';
    case error.POSITION_UNAVAILABLE:
      return '暂时无法获取位置信息，请检查设备定位服务是否开启';
    case error.TIMEOUT:
      return '定位超时，请移至信号较好位置后点击重试';
    default:
      return '定位失败，请稍后重试';
  }
};

export const useNearestStop = (autoLocate = true): UseNearestStopReturn => {
  const [status, setStatus] = useState<GeolocationStatus>(() =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator
      ? 'idle'
      : 'unsupported'
  );
  const [rawPosition, setRawPosition] = useState<{
    coords: GeoCoordinates;
    accuracy?: number;
  } | null>(null);
  const [travelMode, setTravelModeState] = useState<TravelMode>(loadSavedTravelMode);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const setTravelMode = useCallback((mode: TravelMode) => {
    setTravelModeState(mode);
    try {
      localStorage.setItem(TRAVEL_MODE_STORAGE_KEY, mode);
    } catch {
      // 忽略存储写入错误
    }
  }, []);

  const locate = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unsupported');
      setErrorMessage('当前浏览器不支持地理定位功能');
      return;
    }

    setStatus('locating');
    setErrorMessage(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setRawPosition({
          coords: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          },
          accuracy: position.coords.accuracy,
        });
        setStatus('success');
      },
      (error) => {
        setStatus('error');
        setErrorMessage(getGeolocationErrorMessage(error));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  }, []);

  useEffect(() => {
    if (autoLocate) {
      locate();
    }
  }, [autoLocate, locate]);

  // 切换出行方式（步行/自行车/电动车）时，无需重新定位，立即在本地离线校园路网上毫秒级重算！
  const result = useMemo<NearestStopResult | null>(() => {
    if (!rawPosition) return null;
    return evaluateNearestStop(
      rawPosition.coords,
      travelMode,
      rawPosition.accuracy
    );
  }, [rawPosition, travelMode]);

  return {
    status,
    result,
    errorMessage,
    travelMode,
    setTravelMode,
    locate,
  };
};
