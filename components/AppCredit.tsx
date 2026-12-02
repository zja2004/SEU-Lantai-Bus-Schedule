import React from 'react';
import { PwaControls } from './PwaControls';

const REPOSITORY_URL = 'https://github.com/zja2004/SEU-Lantai-Bus-Schedule';
const UPSTREAM_URL = 'https://github.com/xzh-xzh/shuttle-bus-schedule';

export const AppCredit: React.FC = () => (
  <>
    <PwaControls />
    <p className="mt-6 pb-2 text-center text-[11px] text-slate-600">
      <a
        href={REPOSITORY_URL}
        target="_blank"
        rel="noreferrer"
        className="transition-colors hover:text-slate-400"
      >
        GitHub
      </a>
      <span className="mx-1.5" aria-hidden="true">·</span>
      基于{' '}
      <a
        href={UPSTREAM_URL}
        target="_blank"
        rel="noreferrer"
        className="transition-colors hover:text-slate-400"
      >
        xzh-xzh/shuttle-bus-schedule
      </a>
    </p>
  </>
);
