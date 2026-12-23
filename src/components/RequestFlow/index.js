import React, {useEffect, useMemo, useRef, useState} from 'react';
import clsx from 'clsx';
import {FLOWS} from './flows';
import styles from './styles.module.css';

const STEP_MS = 3600;

const ICONS = {
  prev: (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  ),
  next: (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  ),
  play: (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
      <path d="M8 5v14l11-7z" />
    </svg>
  ),
  pause: (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  ),
  restart: (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <polyline points="3 4 3 9 8 9" />
    </svg>
  ),
};

// Render `inline code` spans inside plain step text.
function withCode(text) {
  return text.split(/(`[^`]+`)/g).map((part, i) => {
    if (part.length > 1 && part.startsWith('`') && part.endsWith('`')) {
      return <code key={i}>{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

/**
 * Interactive, accessible sequence player for a capstone request flow.
 *
 * - Auto-plays once when scrolled into view (never under prefers-reduced-motion).
 * - Prev / Next / Play / Restart controls, clickable steps, and Left/Right keys.
 * - Any manual action takes over from auto-play.
 */
export default function RequestFlow({flow = 'support-agent', className}) {
  const data = FLOWS[flow];
  const steps = data?.steps ?? [];
  const total = steps.length;
  const titleId = `request-flow-title-${flow}`;

  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(false);
  const rootRef = useRef(null);
  const trackRef = useRef(null);
  const stepRefs = useRef([]);

  const step = steps[index];
  const fromLabel = data?.lanes?.[step?.from] ?? step?.from ?? '';
  const toLabel = data?.lanes?.[step?.to] ?? step?.to ?? '';

  const laneList = useMemo(
    () => (data?.lanes ? Object.entries(data.lanes).map(([id, label]) => ({id, label})) : []),
    [data],
  );

  // Track the user's motion preference and stop playing if it flips on.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      setReduced(mq.matches);
      if (mq.matches) setPlaying(false);
    };
    apply();
    if (mq.addEventListener) {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    mq.addListener(apply);
    return () => mq.removeListener(apply);
  }, []);

  // Auto-play once when the player first scrolls into view.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || reduced || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setPlaying(true);
            observer.disconnect();
          }
        }
      },
      {threshold: 0.35},
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [reduced]);

  // Advance the sequence while playing, and stop cleanly at the last step.
  useEffect(() => {
    if (!playing) return undefined;
    if (index >= total - 1) {
      setPlaying(false);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setIndex((current) => Math.min(current + 1, total - 1));
    }, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, index, total]);

  // Keep the active step visible in the horizontal track on small screens.
  useEffect(() => {
    const track = trackRef.current;
    const active = stepRefs.current[index];
    if (!track || !active) return;
    if (track.scrollWidth > track.clientWidth + 1) {
      const trackRect = track.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const left =
        track.scrollLeft +
        (activeRect.left - trackRect.left) -
        (track.clientWidth - activeRect.width) / 2;
      track.scrollTo({left, behavior: reduced ? 'auto' : 'smooth'});
    }
  }, [index, reduced]);

  if (!data || total === 0) return null;

  const select = (next) => {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(total - 1, next)));
  };

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (index >= total - 1) setIndex(0);
    setPlaying(true);
  };

  const restart = () => {
    setPlaying(false);
    setIndex(0);
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      select(index - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      select(index + 1);
    }
  };

  const playLabel = playing ? 'Pause' : index >= total - 1 ? 'Replay' : 'Play';

  return (
    <section
      ref={rootRef}
      className={clsx(styles.flow, className)}
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.kicker}>Interactive sequence</span>
          <h3 id={titleId} className={styles.title}>
            {data.title}
          </h3>
          <p className={styles.lede}>{data.lede}</p>
        </div>
        <div className={styles.controls} role="group" aria-label="Flow controls">
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => select(index - 1)}
            disabled={index === 0}
            aria-label="Previous step">
            {ICONS.prev}
          </button>
          <button
            type="button"
            className={clsx(styles.playButton, playing && styles.playButtonActive)}
            onClick={togglePlay}>
            {playing ? ICONS.pause : ICONS.play}
            <span>{playLabel}</span>
          </button>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => select(index + 1)}
            disabled={index >= total - 1}
            aria-label="Next step">
            {ICONS.next}
          </button>
          <button
            type="button"
            className={styles.iconButton}
            onClick={restart}
            aria-label="Restart flow">
            {ICONS.restart}
          </button>
        </div>
      </header>

      <div className={styles.trackWrap}>
        <ol className={styles.track} ref={trackRef} aria-label="Sequence steps">
          {steps.map((item, i) => {
            const state = i === index ? 'active' : i < index ? 'done' : 'todo';
            return (
              <li key={item.id} className={styles.trackItem}>
                <button
                  type="button"
                  ref={(el) => {
                    stepRefs.current[i] = el;
                  }}
                  className={clsx(
                    styles.step,
                    state === 'active' && styles.stepActive,
                    state === 'done' && styles.stepDone,
                  )}
                  onClick={() => select(i)}
                  aria-current={state === 'active' ? 'step' : undefined}
                  aria-label={`Step ${i + 1} of ${total}: ${item.short}`}>
                  <span className={styles.stepNum}>{String(i + 1).padStart(2, '0')}</span>
                  <span className={styles.stepLabel}>{item.short}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className={styles.lanes} aria-hidden="true">
        {laneList.map((lane) => (
          <span
            key={lane.id}
            className={clsx(
              styles.lane,
              lane.id === step.from && styles.laneFrom,
              lane.id === step.to && styles.laneTo,
            )}>
            {lane.label}
          </span>
        ))}
      </div>

      <div className={styles.hop} key={`${index}-${step.id}`} aria-hidden="true">
        <span className={clsx(styles.node, styles.nodeFrom)}>{fromLabel}</span>
        <span className={styles.rail}>
          <span className={styles.railLine} />
          <span className={styles.railPacket} />
          <span className={styles.railArrow} />
        </span>
        <span className={clsx(styles.node, styles.nodeTo)}>{toLabel}</span>
      </div>

      <div
        className={styles.detail}
        aria-live={playing ? 'off' : 'polite'}
        aria-atomic="true">
        <div className={styles.detailHead}>
          <span className={styles.tag}>{step.tag}</span>
          <span className={styles.outcome}>{step.outcome}</span>
        </div>
        <h4 className={styles.detailTitle}>{step.title}</h4>
        <p className={styles.detailBody}>{withCode(step.body)}</p>
        <p className={styles.evidence}>
          <span className={styles.evidenceLabel}>Verified</span>
          <code>{step.evidence}</code>
        </p>
      </div>

      <footer className={styles.footer}>
        <div
          className={styles.progress}
          role="progressbar"
          aria-label="Flow progress"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={index + 1}>
          <span
            className={styles.progressBar}
            style={{width: `${((index + 1) / total) * 100}%`}}
          />
        </div>
        <span className={styles.counter}>
          Step {index + 1} of {total}
        </span>
        <span className={styles.hint}>
          {reduced
            ? 'Reduced motion on — step through manually with the buttons or ← →.'
            : 'Auto-plays once in view; any click or ← → takes over.'}
        </span>
      </footer>
    </section>
  );
}
