import React from 'react';
import type { GeolocationStatus, NearestStopResult } from '../types';
import { formatDistance, formatWalkingDuration } from '../utils/locationUtils';
import { LocationPinIcon, ResetIcon, WalkIcon } from './Icons';

interface NearestStopCardProps {
  status: GeolocationStatus;
  result: NearestStopResult | null;
  errorMessage: string | null;
  onLocate: () => void;
  compact?: boolean;
}

export const NearestStopCard: React.FC<NearestStopCardProps> = ({
  status,
  result,
  errorMessage,
  onLocate,
  compact = false,
}) => {
  const isLocating = status === 'locating';

  return (
    <section
      aria-label="智能定位最近上车点"
      className={`bg-slate-800/60 backdrop-blur-sm rounded-xl border border-slate-700 shadow-lg ${
        compact ? 'p-3.5 mb-4' : 'p-5 mb-8'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <LocationPinIcon
            className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} text-emerald-400 flex-shrink-0`}
          />
          <h2 className={`${compact ? 'text-sm' : 'text-base'} font-bold text-slate-100 truncate`}>
            智能定位 · 最近上车点
          </h2>
        </div>

        <button
          type="button"
          onClick={onLocate}
          disabled={isLocating}
          className={`flex items-center gap-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-cyan-300 hover:text-cyan-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 ${
            compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs sm:text-sm'
          }`}
        >
          <ResetIcon className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
          <span>{isLocating ? '定位中…' : result ? '重新定位' : '立即定位'}</span>
        </button>
      </div>

      {isLocating && !result && (
        <div className={`mt-3 flex items-center gap-2 text-slate-400 ${compact ? 'text-xs' : 'text-sm'}`}>
          <span className="inline-block w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
          <span>正在获取当前位置，智能计算距兰台公寓与北门转盘的步行时间…</span>
        </div>
      )}

      {status === 'success' && result && (
        <div className="mt-3 space-y-2.5">
          <div
            className={`rounded-lg bg-gradient-to-r from-emerald-500/15 via-cyan-500/10 to-slate-800/40 border border-emerald-500/30 ${
              compact ? 'p-3' : 'p-4'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    离你最近
                  </span>
                  <span className={`${compact ? 'text-base' : 'text-lg'} font-bold text-white`}>
                    {result.nearest.stop.name}
                  </span>
                  <span className="text-xs text-slate-400">
                    （对应：{result.nearest.stop.routeName}）
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {result.nearest.isNearby
                    ? '你就在该上车点附近，可直接候车'
                    : `估算步行距离 ${formatDistance(result.nearest.walkingMeters)}`}
                </p>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-900/70 rounded-lg px-3 py-1.5 border border-slate-700/80 self-start sm:self-center">
                <WalkIcon className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                <div className="text-left sm:text-right">
                  <p className={`${compact ? 'text-sm' : 'text-base'} font-bold text-cyan-300 leading-tight`}>
                    步行{formatWalkingDuration(result.nearest.walkingMinutes, result.nearest.isNearby)}
                  </p>
                  <p className="text-[11px] text-slate-400">按普通步速粗略估算</p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs text-slate-400 px-1">
            <span>
              另一上车点：<span className="text-slate-300">{result.other.stop.name}</span>（
              {formatDistance(result.other.walkingMeters)} · 步行
              {formatWalkingDuration(result.other.walkingMinutes, result.other.isNearby)}）
            </span>
            {result.isFarFromCampus && (
              <span className="text-amber-400/90">
                当前距校园较远，仅供参考
              </span>
            )}
          </div>
        </div>
      )}

      {(status === 'error' || status === 'unsupported') && (
        <div
          className={`mt-3 rounded-lg bg-slate-900/60 border border-slate-700 px-3 py-2.5 flex items-center justify-between gap-3 ${
            compact ? 'text-xs' : 'text-sm'
          }`}
        >
          <p className="text-amber-300/90">{errorMessage ?? '无法获取定位信息'}</p>
          {status === 'error' && (
            <button
              type="button"
              onClick={onLocate}
              className="text-cyan-400 hover:text-cyan-300 font-medium flex-shrink-0"
            >
              重试
            </button>
          )}
        </div>
      )}

      {status === 'idle' && !result && (
        <p className={`mt-2 text-slate-400 ${compact ? 'text-xs' : 'text-sm'}`}>
          点击“立即定位”自动判断离你更近的上车点（兰台研究生公寓 / 北门转盘）并估算步行时间。
        </p>
      )}
    </section>
  );
};
