import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ABOUT,
  BUTTON_GROUPS,
  DEMO_VIDEOS,
  GETTING_STARTED,
  HELP_TOPICS,
  MANUAL_STEPS,
  MANUAL_TIPS,
  NAVIGATE_STEPS,
  PRIVACY_POINTS,
  demoVideoUrl,
  shortcutList,
  topicTitle,
  type HelpTarget,
} from '../help/helpContent';

interface Props {
  target: HelpTarget;
  isMac: boolean;
  onNavigate: (target: HelpTarget) => void;
  onClose: () => void;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Modal Help window: topic navigation on the left, the chosen topic on the right. */
export function HelpDialog({ target, isMac, onNavigate, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Layout effect: its cleanup runs before React removes the <dialog>, and
  // focus is put back explicitly because a removed dialog cannot restore it.
  useLayoutEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  // Scroll to the requested section and move focus to its heading.
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const anchorEl = target.anchor && target.topic !== 'demos' ? content.querySelector<HTMLElement>(`#help-${CSS.escape(target.anchor)}`) : null;
    const heading = anchorEl ?? content.querySelector<HTMLElement>('h3');
    if (anchorEl) anchorEl.scrollIntoView?.({ block: 'start' });
    else content.scrollTop = 0;
    heading?.focus({ preventScroll: !!anchorEl });
  }, [target]);

  return (
    <dialog
      ref={ref}
      className="help"
      aria-labelledby="help-title"
      data-testid="help-dialog"
      data-topic={target.topic}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="help__header">
        <h2 id="help-title">Help</h2>
        <button type="button" className="btn btn--small" onClick={onClose} data-testid="help-close">
          Close help
        </button>
      </div>
      <div className="help__body">
        <nav className="help__nav" aria-label="Help topics">
          <ul>
            {HELP_TOPICS.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className={`help__nav-item ${target.topic === t.id ? 'help__nav-item--active' : ''}`}
                  aria-current={target.topic === t.id ? 'page' : undefined}
                  onClick={() => onNavigate({ topic: t.id })}
                >
                  {t.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="help__content" ref={contentRef} data-testid="help-content">
          <TopicContent target={target} isMac={isMac} onNavigate={onNavigate} />
        </div>
      </div>
    </dialog>
  );
}

function TopicContent({ target, isMac, onNavigate }: { target: HelpTarget; isMac: boolean; onNavigate: (t: HelpTarget) => void }) {
  const title = topicTitle(target.topic);
  switch (target.topic) {
    case 'start':
      return (
        <section aria-labelledby="help-h-start">
          <h3 id="help-h-start" tabIndex={-1}>
            {title}
          </h3>
          <p className="help__lead">Six steps from screenshot to a safe-to-share image.</p>
          <ol className="help__steps">
            {GETTING_STARTED.map((s) => (
              <li key={s.title}>
                <strong>{s.title}.</strong> {s.text}
              </li>
            ))}
          </ol>
          <p className="help__callout">Check the preview before sharing. Automatic detection may miss details.</p>
          <p>
            New here? Watch the{' '}
            <button type="button" className="link-button" onClick={() => onNavigate({ topic: 'demos' })}>
              demo videos
            </button>
            .
          </p>
        </section>
      );

    case 'buttons':
      return (
        <section aria-labelledby="help-h-buttons">
          <h3 id="help-h-buttons" tabIndex={-1}>
            {title}
          </h3>
          <p className="help__lead">What every button and control in the app does.</p>
          <ul className="help__toc" aria-label="Sections">
            {BUTTON_GROUPS.map((g) => (
              <li key={g.id}>
                <button type="button" className="link-button" onClick={() => onNavigate({ topic: 'buttons', anchor: g.id })}>
                  {g.title}
                </button>
              </li>
            ))}
          </ul>
          {BUTTON_GROUPS.map((g) => (
            <section key={g.id} className="help__group" aria-labelledby={`help-${g.id}`} data-testid={`help-group-${g.id}`}>
              <h4 id={`help-${g.id}`} tabIndex={-1}>
                {g.title}
              </h4>
              {g.intro && <p className="help__muted">{g.intro}</p>}
              <dl className="help__defs">
                {g.items.map((item) => (
                  <div key={item.name} className="help__def">
                    <dt>{item.name}</dt>
                    <dd>{item.description}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </section>
      );

    case 'manual':
      return (
        <section aria-labelledby="help-h-manual">
          <h3 id="help-h-manual" tabIndex={-1}>
            How to do manual selection
          </h3>
          <p className="help__lead">Automatic detection only finds email addresses, phone numbers and account numbers. Cover everything else yourself.</p>
          <ol className="help__steps">
            {MANUAL_STEPS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <h4>Tips</h4>
          <ul className="help__list">
            {MANUAL_TIPS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p>
            See it in action:{' '}
            <button type="button" className="link-button" onClick={() => onNavigate({ topic: 'demos', anchor: 'manual-cover' })}>
              How to make a manual cover
            </button>{' '}
            ·{' '}
            <button type="button" className="link-button" onClick={() => onNavigate({ topic: 'demos', anchor: 'move-resize' })}>
              How to move and resize a cover
            </button>
          </p>
        </section>
      );

    case 'navigate':
      return (
        <section aria-labelledby="help-h-navigate">
          <h3 id="help-h-navigate" tabIndex={-1}>
            {title}
          </h3>
          <ol className="help__steps">
            {NAVIGATE_STEPS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p>
            <button type="button" className="link-button" onClick={() => onNavigate({ topic: 'demos', anchor: 'navigate' })}>
              Watch the demo: How to navigate to a particular cover
            </button>
          </p>
        </section>
      );

    case 'shortcuts':
      return (
        <section aria-labelledby="help-h-shortcuts">
          <h3 id="help-h-shortcuts" tabIndex={-1}>
            {title}
          </h3>
          <table className="help__table">
            <thead>
              <tr>
                <th scope="col">Keys</th>
                <th scope="col">What it does</th>
              </tr>
            </thead>
            <tbody>
              {shortcutList(isMac).map((s) => (
                <tr key={s.keys}>
                  <td>
                    <kbd>{s.keys}</kbd>
                  </td>
                  <td>{s.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      );

    case 'demos':
      return <DemoPlayer selectedId={target.anchor} onNavigate={onNavigate} />;

    case 'privacy':
      return (
        <section aria-labelledby="help-h-privacy">
          <h3 id="help-h-privacy" tabIndex={-1}>
            {title}
          </h3>
          <ul className="help__list">
            {PRIVACY_POINTS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
      );

    case 'about':
      return (
        <section aria-labelledby="help-h-about">
          <h3 id="help-h-about" tabIndex={-1}>
            About {ABOUT.name}
          </h3>
          <p className="help__lead">{ABOUT.tagline}</p>
          <p>{ABOUT.description}</p>
          <dl className="help__facts">
            {ABOUT.facts.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
            <div>
              <dt>Version</dt>
              <dd data-testid="app-version">{__APP_VERSION__}</dd>
            </div>
          </dl>
          <h4>Limitations</h4>
          <p>{ABOUT.limitations}</p>
        </section>
      );
  }
}

function DemoPlayer({ selectedId, onNavigate }: { selectedId?: string; onNavigate: (t: HelpTarget) => void }) {
  const demo = DEMO_VIDEOS.find((d) => d.id === selectedId) ?? DEMO_VIDEOS[0];
  const [failed, setFailed] = useState<string | null>(null);
  const index = DEMO_VIDEOS.indexOf(demo);
  const prev = DEMO_VIDEOS[index - 1];
  const next = DEMO_VIDEOS[index + 1];

  return (
    <section aria-labelledby="help-h-demos" className="demo">
      <h3 id="help-h-demos" tabIndex={-1}>
        Demo video: {demo.title}
      </h3>
      <div className="demo__layout">
        <div className="demo__main">
          {failed === demo.id ? (
            <p className="notice notice--warning" data-testid="demo-unavailable">
              This demo video could not be played. Follow the written steps below instead.
            </p>
          ) : (
            <video
              key={demo.id}
              className="demo__video"
              src={demoVideoUrl(demo.id)}
              controls
              muted
              playsInline
              preload="metadata"
              autoPlay={!prefersReducedMotion()}
              aria-label={`Demo video: ${demo.title}. Silent screen recording made with fake data.`}
              aria-describedby="demo-steps"
              onError={() => setFailed(demo.id)}
              data-testid="demo-video"
              data-demo={demo.id}
            />
          )}
          <p className="help__muted">{demo.summary} Silent recording made with fake data.</p>
          <ol className="help__steps" id="demo-steps">
            {demo.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <div className="demo__pager">
            <button type="button" className="btn btn--small" disabled={!prev} onClick={() => prev && onNavigate({ topic: 'demos', anchor: prev.id })}>
              ‹ Previous
            </button>
            <span className="help__muted">
              {index + 1} of {DEMO_VIDEOS.length}
            </span>
            <button type="button" className="btn btn--small" disabled={!next} onClick={() => next && onNavigate({ topic: 'demos', anchor: next.id })}>
              Next ›
            </button>
          </div>
        </div>
        <nav aria-label="All demo videos" className="demo__list">
          <ul>
            {DEMO_VIDEOS.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  className={`demo__list-item ${d.id === demo.id ? 'demo__list-item--active' : ''}`}
                  aria-current={d.id === demo.id ? 'true' : undefined}
                  onClick={() => onNavigate({ topic: 'demos', anchor: d.id })}
                  data-demo-link={d.id}
                >
                  <span aria-hidden="true">▶</span> {d.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}
