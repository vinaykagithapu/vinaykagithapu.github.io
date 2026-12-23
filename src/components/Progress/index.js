import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import clsx from 'clsx';
import {useAllDocsData, useDoc} from '@docusaurus/plugin-content-docs/client';

export const PROGRESS_STORAGE_KEY = 'vk-docs-progress-v1';

const TRACK_NAMES = {
  mlops: 'MLOps',
  devops: 'DevOps',
  security: 'Security',
  'ai-tools': 'AI Tools',
};

/**
 * Normalise a docs URL or permalink into a stable key:
 * `/docs/mlops/llmops/why-llmops/` -> `/docs/mlops/llmops/why-llmops`.
 */
export function normalizePath(value) {
  if (!value || typeof value !== 'string') {
    return '';
  }
  let pathname = value.trim();
  try {
    if (/^https?:\/\//i.test(pathname)) {
      pathname = new URL(pathname).pathname;
    }
  } catch {
    // Keep the raw value if it is not a parseable URL.
  }
  pathname = pathname.split(/[?#]/, 1)[0];
  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  return pathname;
}

function readStoredProgress() {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item) => typeof item === 'string');
  } catch {
    return [];
  }
}

const ProgressContext = createContext({
  completed: new Set(),
  hydrated: false,
  togglePage: () => {},
  resetProgress: () => {},
});

export function ProgressProvider({children}) {
  const [completed, setCompleted] = useState(() => new Set());
  const [hydrated, setHydrated] = useState(false);

  const refreshFromStorage = useCallback(() => {
    setCompleted(new Set(readStoredProgress().map(normalizePath)));
  }, []);

  useEffect(() => {
    refreshFromStorage();
    setHydrated(true);

    const onStorage = (event) => {
      if (event.key === null || event.key === PROGRESS_STORAGE_KEY) {
        refreshFromStorage();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshFromStorage]);

  const persist = useCallback((next) => {
    try {
      window.localStorage.setItem(
        PROGRESS_STORAGE_KEY,
        JSON.stringify([...next]),
      );
    } catch {
      // Storage can be unavailable (private mode, quota); keep in-memory state.
    }
  }, []);

  const togglePage = useCallback(
    (value) => {
      const key = normalizePath(value);
      if (!key) {
        return;
      }
      setCompleted((previous) => {
        const next = new Set(previous);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const resetProgress = useCallback(() => {
    setCompleted(new Set());
    try {
      window.localStorage.removeItem(PROGRESS_STORAGE_KEY);
    } catch {
      // Ignore unavailable storage.
    }
  }, []);

  const value = useMemo(
    () => ({completed, hydrated, togglePage, resetProgress}),
    [completed, hydrated, togglePage, resetProgress],
  );

  return (
    <ProgressContext.Provider value={value}>
      {children}
    </ProgressContext.Provider>
  );
}

export function useProgress() {
  return useContext(ProgressContext);
}

/**
 * Resolve the list of real docs pages inside a track, module prefix, or the
 * whole tutorial set. Category pseudo-docs (/category/...) are excluded.
 */
export function useTrackDocPaths({track, prefix, exclude}) {
  const allDocsData = useAllDocsData();
  const excludeKey = Array.isArray(exclude)
    ? exclude.join('|')
    : String(exclude ?? '');

  return useMemo(() => {
    const pluginData = allDocsData?.default;
    const versions = pluginData?.versions ?? [];
    const current = versions.find((version) => version.isLast) ?? versions[0];
    const docs = current?.docs ?? [];

    const scope = normalizePath(
      prefix || (track ? `/docs/${track}` : '/docs'),
    );
    const excluded = new Set(
      excludeKey
        .split('|')
        .map((item) => item.trim())
        .filter(Boolean)
        .map(normalizePath),
    );

    const seen = new Set();
    const paths = [];
    for (const doc of docs) {
      if (!doc || typeof doc.path !== 'string') {
        continue;
      }
      if (typeof doc.id === 'string' && doc.id.startsWith('/category/')) {
        continue;
      }
      const pagePath = normalizePath(doc.path);
      if (excluded.has(pagePath)) {
        continue;
      }
      const inScope =
        pagePath === scope ||
        pagePath.startsWith(scope === '/' ? '/' : `${scope}/`);
      if (!inScope || seen.has(pagePath)) {
        continue;
      }
      seen.add(pagePath);
      paths.push(pagePath);
    }
    return paths;
  }, [allDocsData, track, prefix, excludeKey]);
}

function defaultProgressLabel({track, prefix, compact}) {
  if (compact) {
    return 'Progress';
  }
  if (track && TRACK_NAMES[track]) {
    return `${TRACK_NAMES[track]} progress`;
  }
  if (normalizePath(prefix || '/docs') === '/docs') {
    return 'Overall progress';
  }
  return 'Your progress';
}

/**
 * Progress summary for a whole track, a module prefix, or all tutorials.
 * Renders a deterministic 0-state on the server and hydrates local progress
 * from localStorage on the client.
 */
export function TrackProgress({
  track,
  prefix,
  exclude,
  label,
  compact = false,
  showReset = false,
}) {
  const {completed, hydrated, resetProgress} = useProgress();
  const paths = useTrackDocPaths({track, prefix, exclude});

  const total = paths.length;
  const done = hydrated
    ? paths.reduce((count, pagePath) => count + (completed.has(pagePath) ? 1 : 0), 0)
    : 0;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const resolvedLabel = label || defaultProgressLabel({track, prefix, compact});
  const ariaLabel =
    label ||
    (track && TRACK_NAMES[track]
      ? `${TRACK_NAMES[track]} progress`
      : defaultProgressLabel({track, prefix, compact: false}));
  const countText = compact
    ? `${done}/${total} · ${percent}%`
    : `${done} of ${total} pages complete · ${percent}%`;

  const handleReset = () => {
    if (
      typeof window !== 'undefined' &&
      typeof window.confirm === 'function' &&
      !window.confirm('Reset all saved page progress on this device?')
    ) {
      return;
    }
    resetProgress();
  };

  return (
    <div
      className={clsx('track-progress', compact && 'track-progress--compact')}
      data-progress-scope={track || normalizePath(prefix || '/docs')}>
      <div className="track-progress__header">
        <span className="track-progress__label">{resolvedLabel}</span>
        <span className="track-progress__count">{countText}</span>
      </div>
      <div
        className="track-progress__bar"
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={`${done} of ${total} pages complete (${percent}%)`}>
        <span
          className="track-progress__fill"
          style={{width: `${percent}%`}}
        />
      </div>
      {showReset && (
        <div className="track-progress__footer">
          <span className="track-progress__note">
            Progress is saved locally in this browser only.
          </span>
          <button
            type="button"
            className="track-progress__reset"
            onClick={handleReset}
            disabled={!hydrated || done === 0}>
            Reset progress
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Per-page toggle rendered in the doc footer. Saving is local to the browser.
 */
export function MarkComplete() {
  const {metadata} = useDoc();
  const {completed, hydrated, togglePage} = useProgress();
  const pageKey = normalizePath(metadata.permalink || metadata.id);
  const isDone = hydrated && completed.has(pageKey);

  return (
    <div className={clsx('mark-complete', isDone && 'mark-complete--done')}>
      <button
        type="button"
        className={clsx(
          'button',
          'button--sm',
          isDone ? 'button--primary' : 'button--secondary',
          'mark-complete__button',
        )}
        aria-pressed={isDone}
        disabled={!hydrated}
        onClick={() => togglePage(pageKey)}
        data-page-progress={pageKey}>
        <svg
          className="mark-complete__icon"
          viewBox="0 0 16 16"
          width="16"
          height="16"
          aria-hidden="true"
          focusable="false">
          <path
            d="M3 8.5 6.5 12 13 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {isDone ? 'Completed' : 'Mark complete'}
      </button>
      <span className="mark-complete__hint" aria-live="polite">
        {isDone
          ? 'Saved on this device — click to undo.'
          : 'Track your reading progress on this device.'}
      </span>
    </div>
  );
}
