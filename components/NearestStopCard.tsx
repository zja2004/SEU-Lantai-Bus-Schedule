import React from 'react';
import type {
  BoardingStop,
  GeolocationStatus,
  NearestStopResult,
  TravelMode,
} from '../types';
import { buildNavigationLinks } from '../utils/coordTransform';
import {
  formatDistance,
  formatTravelDuration,
  getTravelModeMeta,
  TRAVEL_MODES,
} from '../utils/locationUtils';
import {
  BikeIcon,
  EbikeIcon,
  LocationPinIcon,
  NavigationIcon,
  ResetIcon,
  WalkIcon,
} from './Icons';

interface NearestStopCardProps {
  status: GeolocationStatus;
  result: NearestStopResult | null;
  errorMessage: string | null;
  travelMode: TravelMode;
  onTravelModeChange: (mode: TravelMode) => void;
  onLocate: () => void;
  compact?: boolean;
}

export const TravelModeIcon: React.FC<{
  mode: TravelMode;
  className?: string;
}> = ({ mode, className = 'w-4 h-4' }) => {
  switch (mode) {
    case 'bike':
      return <BikeIcon className={className} />;
    case 'ebike':
      return <EbikeIcon className={className} />;
    default:
      return <WalkIcon className={className} />;
  }
};

const MapNavButtons: React.FC<{
  stop: BoardingStop;
  travelMode: TravelMode;
  compact?: boolean;
}> = ({ stop, travelMode, compact = false }) => {
  const links = buildNavigationLinks(stop, travelMode);
  const btnBase = compact
    ? 'px-2.5 py-1 text-[11px]'
    : 'px-3 py-1 text-xs';

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 mr-0.5">
        <NavigationIcon className="w-3.5 h-3.5 text-cyan-400" />
        <span>导航前往：</span>
      </span>
      <a
        href={links.amap}
        target="_blank"
        rel="noreferrer"
        className={`${btnBase} rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/30 font-medium transition-colors`}
      >
        高德地图
      </a>
      <a
        href={links.baidu}
        target="_blank"
        rel="noreferrer"
        className={`${btnBase} rounded-md bg-blue-500/20 hover:bg-blue-500/30 text-blue-200 border border-blue-400/30 font-medium transition-colors`}
      >
        百度地图
      </a>
      <a
        href={links.apple}
        target="_blank"
        rel="noreferrer"
        className={`${btnBase} rounded-md bg-slate-700/80 hover:bg-slate-600 text-slate-200 border border-slate-600 font-medium transition-colors`}
      >
        Apple 地图
      </a>
    </div>
  );
};

export const NearestStopCard: React.FC<NearestStopCardProps> = ({
  status,
  result,
  errorMessage,
  travelMode,
  onTravelModeChange,
  onLocate,
  compact = false,
}) => {
  const isLocating = status === 'locating';
  const modeMeta = getTravelModeMeta(travelMode);

  return (
    <section
      aria-label="智能定位最近上车点"
      className={`bg-slate-800/60 backdrop-blur-sm rounded-xl border border-slate-700 shadow-lg ${
        compact ? 'p-3.5 mb-4' : 'p-5 mb-8'
      }`}
    >
      {/* 顶部标题栏 + 定位按钮 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <LocationPinIcon
            className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} text-emerald-400 flex-shrink-0`}
          />
          <h2 className={`${compact ? 'text-sm' : 'text-base'} font-bold text-slate-100 truncate`}>
            智能定位 · 最近上车点
          </h2>
          {result && (
            <span
              className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${
                result.routingSource === 'campus_graph'
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                  : 'bg-slate-700/70 text-slate-300 border-slate-600'
              }`}
            >
              {result.routingSource === 'campus_graph' ? '离线校园路网' : '校外直线估算'}
            </span>
          )}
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

      {/* 出行方式切换：步行 / 自行车 / 电动车 */}
      <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
        <div
          role="group"
          aria-label="选择前往上车点的出行方式"
          className="inline-flex items-center bg-slate-900/90 rounded-lg p-1 border border-slate-700/70 w-full sm:w-auto"
        >
          {TRAVEL_MODES.map((item) => {
            const active = travelMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTravelModeChange(item.id)}
                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors ${
                  compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-1.5 text-xs sm:text-sm'
                } ${
                  active
                    ? 'bg-cyan-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <TravelModeIcon mode={item.id} className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        {!compact && (
          <span className="text-xs text-slate-400">
            参考速度：{modeMeta.speedHint}
            {travelMode !== 'walk' ? '（自动避开台阶）' : ''}
          </span>
        )}
      </div>

      {/* 定位中 */}
      {isLocating && !result && (
        <div className={`mt-3 flex items-center gap-2 text-slate-400 ${compact ? 'text-xs' : 'text-sm'}`}>
          <span className="inline-block w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
          <span>正在获取当前位置，按校园真实路网计算到达兰台公寓与北门转盘的时间…</span>
        </div>
      )}

      {/* 定位成功 */}
      {status === 'success' && result && (
        <div className="mt-3 space-y-2.5">
          <div
            className={`rounded-lg bg-gradient-to-r from-emerald-500/15 via-cyan-500/10 to-slate-800/40 border border-emerald-500/30 ${
              compact ? 'p-3' : 'p-4'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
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
                    : result.nearest.routingSource === 'campus_graph'
                      ? `真实路网约 ${formatDistance(result.nearest.routeMeters).replace('约 ', '')}${
                          result.nearest.crossingCount > 0
                            ? ` · 含约 ${result.nearest.crossingCount} 处过街/路口`
                            : ''
                        }`
                      : `估算距离 ${formatDistance(result.nearest.routeMeters)}`}
                </p>
              </div>

              <div className="flex items-center gap-2 bg-slate-900/75 rounded-lg px-3 py-1.5 border border-slate-700/80 self-start sm:self-center">
                <TravelModeIcon
                  mode={travelMode}
                  className="w-4 h-4 text-cyan-400 flex-shrink-0"
                />
                <div className="text-left sm:text-right">
                  <p className={`${compact ? 'text-sm' : 'text-base'} font-bold text-cyan-300 leading-tight`}>
                    {modeMeta.actionLabel}
                    {formatTravelDuration(
                      result.nearest.estimatedMinutes,
                      result.nearest.isNearby
                    )}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {result.nearest.routingSource === 'campus_graph'
                      ? `按${modeMeta.label}路网估算`
                      : `按${modeMeta.label}粗略估算`}
                  </p>
                </div>
              </div>
            </div>

            {/* 一键唤起导航软件 */}
            <div className="mt-3 pt-2.5 border-t border-slate-700/60">
              <MapNavButtons
                stop={result.nearest.stop}
                travelMode={travelMode}
                compact={compact}
              />
            </div>
          </div>

          {/* 另一上车点对比 + 快捷导航 */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs text-slate-400 px-1">
            <div className="flex items-center flex-wrap gap-x-2 gap-y-1">
              <span>
                另一上车点：<span className="text-slate-300">{result.other.stop.name}</span>（
                {formatDistance(result.other.routeMeters)} · {modeMeta.actionLabel}
                {formatTravelDuration(
                  result.other.estimatedMinutes,
                  result.other.isNearby
                )}
                ）
              </span>
              <a
                href={buildNavigationLinks(result.other.stop, travelMode).amap}
                target="_blank"
                rel="noreferrer"
                className="text-cyan-400/90 hover:text-cyan-300 underline underline-offset-2"
              >
                高德导航
              </a>
              <a
                href={buildNavigationLinks(result.other.stop, travelMode).baidu}
                target="_blank"
                rel="noreferrer"
                className="text-blue-400/90 hover:text-blue-300 underline underline-offset-2"
              >
                百度导航
              </a>
            </div>
            {result.isFarFromCampus && (
              <span className="text-amber-400/90">
                当前距校园较远，仅供参考
              </span>
            )}
          </div>
        </div>
      )}

      {/* 定位失败或不支持 */}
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
          点击“立即定位”自动按校园真实路网判断离你更近的上车点（兰台研究生公寓 / 北门转盘）并估算时间。
        </p>
      )}
    </section>
  );
};
