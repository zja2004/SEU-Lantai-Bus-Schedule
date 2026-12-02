import { useCallback, useEffect, useState } from 'react';
import type { GeolocationStatus, NearestStopResult } from '../types';
import { evaluateNearestStop } from './locationUtils';

export interface UseNearestStopReturn {
  status: GeolocationStatus;
  result: NearestStopResult | null;
  errorMessage: string | null;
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
  const [result, setResult] = useState<NearestStopResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
        const evaluated = evaluateNearestStop(
          {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          },
          position.coords.accuracy
        );
        setResult(evaluated);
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

  return {
    status,
    result,
    errorMessage,
    locate,
  };
};
