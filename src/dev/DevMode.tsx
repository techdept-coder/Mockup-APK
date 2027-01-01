import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { matchRoutes, useLocation, useNavigate } from 'react-router-dom';

import { Icons } from '../components/Icons';
import { prefersReducedMotion } from '../lib/motion';
import { copyText } from '../lib/share';
import './dev.css';
import { AREAS, SECTIONS } from './docs';
import { Knowledge } from './Knowledge';
import { knowledgeSearchText } from './knowledgeText';
import { KIND_LABELS, allMarkdown, apiFile, sectionMarkdown, webFile } from './markdown';
import { shapeOfEndpoint } from './spec';
import type { EndpointDoc, SectionDoc } from './types';

const PLAYGROUND = 'https://pulse-api.sparkprosalon.com/api/playground';
const ROUTES = [...new Set(SECTIONS.flatMap((section) => section.routes))].map((path) => ({ path }));
const PARTS = ['Knowledge', 'Function', 'Frontend', 'Backend', 'Endpoints', 'Stella'] as const;
type Part = (typeof PARTS)[number];

const markerOf = (id: string) => document.querySelector<HTMLElement>(`.phone [data-dev~="${id}"]`);

/** Which of these sections are on the phone right now. Setup and Stella change what they show without changing the address. */
function useShowing(sections: readonly SectionDoc[]): ReadonlySet<string> {
  const [showing, setShowing] = useState<ReadonlySet<string>>(new Set());
  useLayoutEffect(() => {
    const phone = document.querySelector('.phone');
    if (!phone) return;
    let frame = 0;
    const read = () => {
      const found = sections.filter((section) => markerOf(section.id)).map((section) => section.id);
      setShowing((prev) => (prev.size === found.length && found.every((id) => prev.has(id)) ? prev : new Set(found)));
    };
    read();
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    });
    observer.observe(phone, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [sections]);
  return showing;
}

/** Brings a section into view by moving only the phone's own scroll area, never the page around it. */
function scrollPhoneTo(id: string) {
  const marker = markerOf(id);
  let area = marker?.parentElement ?? null;
  while (area && !area.classList.contains('phone') && !(area.scrollHeight > area.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(area).overflowY))) {
    area = area.parentElement;
  }
  if (!marker || !area || area.classList.contains('phone')) return;
  // The phone may be drawn smaller than its layout, and scrolling counts in layout pixels.
  const box = area.getBoundingClientRect();
  const scale = box.height / area.offsetHeight || 1;
  const top = (marker.getBoundingClientRect().top - box.top) / scale + area.scrollTop - 48;
  area.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function matches(section: SectionDoc, query: string): boolean {
  const text = [
    section.title,
    section.area,
    section.purpose,
    ...section.endpoints.map((item) => item.op),
    ...section.backend.tables,
    ...section.frontend.files,
    ...section.backend.files,
    section.knowledge ? knowledgeSearchText(section.knowledge) : '',
  ];
  return text.join(' ').toLowerCase().includes(query);
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Build docs for whatever is on the phone. */
export default function DevMode() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const docRef = useRef<HTMLDivElement | null>(null);
  const listToggleRef = useRef<HTMLButtonElement | null>(null);

  const route = matchRoutes(ROUTES, pathname)?.[0]?.route.path;
  const here = useMemo(() => SECTIONS.filter((section) => route && section.routes.includes(route)), [route]);
  const showing = useShowing(here);

  // A new screen shows its own docs, unless the picked section is on it too.
  const lastRoute = useRef(route);
  useEffect(() => {
    if (lastRoute.current === route) return;
    lastRoute.current = route;
    setPicked((id) => (here.some((section) => section.id === id) ? id : null));
  }, [route, here]);

  // So does a new step on the same screen, once the picked section has left the phone.
  const wasShowing = useRef(showing);
  useEffect(() => {
    const before = wasShowing.current;
    wasShowing.current = showing;
    if (showing.size) setPicked((id) => (id && before.has(id) && !showing.has(id) ? null : id));
  }, [showing]);

  const doc = SECTIONS.find((section) => section.id === picked) ?? here.find((section) => showing.has(section.id)) ?? here[0] ?? SECTIONS[0]!;
  const onScreen = here.includes(doc);
  const visible = onScreen && showing.has(doc.id);
  const outlined = visible && picked === doc.id;

  useEffect(() => {
    docRef.current?.scrollTo(0, 0);
  }, [doc.id]);

  // Also runs when a section opened from the list arrives on the phone.
  useEffect(() => {
    if (outlined) scrollPhoneTo(doc.id);
  }, [outlined, doc.id]);

  const wanted = query.trim().toLowerCase();
  const groups = wanted
    ? [{ name: 'Results', sections: SECTIONS.filter((section) => matches(section, wanted)) }]
    : [
        { name: 'On this screen', sections: here },
        ...AREAS.map((area) => ({ name: area as string, sections: SECTIONS.filter((section) => section.area === area && !here.includes(section)) })),
      ];

  function pick(section: SectionDoc) {
    setPicked(section.id);
    setListOpen(false);
    if (picked === section.id) scrollPhoneTo(section.id);
  }

  return (
    <aside className="dev-panel" aria-label="Build docs">
      {outlined ? <style>{`.phone [data-dev~="${doc.id}"] { outline: 3px solid #e42da4; outline-offset: 3px; box-shadow: 0 0 0 3px #fff; }`}</style> : null}
      <div className="dev-grid">
        <div
          className={`dev-side-list ${listOpen ? 'open' : ''}`}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !listOpen) return;
            setListOpen(false);
            listToggleRef.current?.focus();
          }}
        >
          <button ref={listToggleRef} type="button" className="dev-list-toggle" aria-expanded={listOpen} aria-controls="dev-sections" onClick={() => setListOpen(!listOpen)}>
            All sections
            <Icons.chevron size={16} />
          </button>
          <div id="dev-sections" className="dev-list">
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" aria-label="Search sections, endpoints and tables" />
            <nav aria-label="Sections">
              {groups.map((group) =>
                group.sections.length ? (
                  <section key={group.name}>
                    <h2>{group.name}</h2>
                    <ul>
                      {group.sections.map((section) => (
                        <li key={section.id}>
                          <button
                            type="button"
                            aria-current={section === doc ? 'true' : undefined}
                            className={here.includes(section) && !showing.has(section.id) ? 'dev-absent' : undefined}
                            onClick={() => pick(section)}
                          >
                            {section.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null,
              )}
              {wanted && !groups[0]!.sections.length ? <p>Nothing matches “{query.trim()}”.</p> : null}
            </nav>
            <div className="dev-list-foot">
              <button type="button" onClick={() => download('spark-pulse-build-docs.md', allMarkdown())}>
                Download all
              </button>
              <a href={PLAYGROUND} target="_blank" rel="noreferrer">
                API playground
              </a>
            </div>
          </div>
        </div>
        <div className="dev-doc" ref={docRef} tabIndex={0} role="region" aria-label={`${doc.title} docs`}>
          <Doc key={doc.id} doc={doc} hint={visible ? null : (doc.when ?? null)} onOpen={!onScreen && doc.open ? () => navigate(doc.open!) : null} keep={() => setPicked(doc.id)} />
        </div>
      </div>
    </aside>
  );
}

function Doc({ doc, hint, onOpen, keep }: { doc: SectionDoc; hint: string | null; onOpen: (() => void) | null; keep: () => void }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const parts = useRef<Partial<Record<Part, HTMLHeadingElement | null>>>({});
  const { frontend, backend, stella } = doc;

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const heading = (part: Part) => (
    <h3
      ref={(element) => {
        parts.current[part] = element;
      }}
      tabIndex={-1}
    >
      {part}
    </h3>
  );

  return (
    <article>
      <header className="dev-head">
        <h1>{doc.title}</h1>
        <p>{doc.purpose}</p>
        {hint ? <p className="dev-hint">{hint}</p> : null}
        <div className="dev-actions">
          {onOpen ? (
            <button
              type="button"
              onClick={() => {
                keep();
                onOpen();
              }}
            >
              Show on phone
            </button>
          ) : null}
          <button type="button" onClick={async () => setCopied((await copyText(sectionMarkdown(doc))) ? 'yes' : 'no')}>
            {copied === 'yes' ? 'Copied' : 'Copy as Markdown'}
          </button>
          <span role="status">{copied === 'no' ? 'Your browser blocked copying. Use Download all.' : copied === 'yes' ? <span className="sr-only">Copied</span> : null}</span>
        </div>
      </header>

      <nav className="dev-parts" aria-label="Parts">
        {PARTS.filter((part) => part !== 'Knowledge' || doc.knowledge).map((part) => (
          <button
            key={part}
            type="button"
            onClick={() => {
              parts.current[part]?.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
              parts.current[part]?.focus({ preventScroll: true });
            }}
          >
            {part}
          </button>
        ))}
      </nav>

      {doc.knowledge ? (
        <section>
          {heading('Knowledge')}
          <Knowledge knowledge={doc.knowledge} />
        </section>
      ) : null}

      <section>
        {heading('Function')}
        <p>
          <strong>Who:</strong> {doc.who}
        </p>
        {doc.actions.length ? (
          <dl className="dev-taps">
            {doc.actions.map((action) => (
              <div key={action.on}>
                <dt>{action.on}</dt>
                <dd>{action.does}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>Nothing to tap.</p>
        )}
      </section>

      <section>
        {heading('Frontend')}
        <Codes title="Files" items={frontend.files.map(webFile)} />
        <Points title="Rules" items={frontend.rules} />
        <Points title="Loading, empty and error" items={frontend.states} />
      </section>

      <section>
        {heading('Backend')}
        <Codes title="Files" items={backend.files.map(apiFile)} />
        <Codes title="Tables" items={backend.tables} inline />
        {backend.roles.length ? (
          <>
            <h4>Roles</h4>
            <p>{backend.roles.join(', ')}</p>
          </>
        ) : null}
        <Points title="Rules" items={backend.rules} />
      </section>

      <section>
        {heading('Endpoints')}
        {doc.endpoints.length ? doc.endpoints.map((endpoint) => <Endpoint key={endpoint.op} endpoint={endpoint} />) : <p>None.</p>}
      </section>

      <section>
        {heading('Stella')}
        {stella ? (
          <>
            <h4>Example</h4>
            <blockquote>{stella.example}</blockquote>
            <Points title="What she reads" items={stella.reads} />
            <Points title="Rules in the prototype" items={stella.rules} />
            <Codes title="File" items={[webFile(stella.file)]} />
            <Points title="In the API" items={stella.agent} />
            <h4>With too little data</h4>
            <p>{stella.tooLittle}</p>
          </>
        ) : (
          <p>Not used here.</p>
        )}
      </section>
    </article>
  );
}

function Points({ title, items }: { title: string; items: readonly string[] }) {
  if (!items.length) return null;
  return (
    <>
      <h4>{title}</h4>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </>
  );
}

function Codes({ title, items, inline = false }: { title: string; items: readonly string[]; inline?: boolean }) {
  if (!items.length) return null;
  return (
    <>
      <h4>{title}</h4>
      <ul className={`dev-codes ${inline ? 'dev-inline' : ''}`}>
        {items.map((item) => (
          <li key={item}>
            <code>{item}</code>
          </li>
        ))}
      </ul>
    </>
  );
}

function Endpoint({ endpoint }: { endpoint: EndpointDoc }) {
  const [open, setOpen] = useState(false);
  const [method, path] = endpoint.op.split(' ');
  return (
    <details className="dev-endpoint" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <code>
          <b>{method}</b> {path}
        </code>
        <span className={`dev-kind is-${endpoint.kind}`}>{KIND_LABELS[endpoint.kind]}</span>
        <span className="dev-use">{endpoint.use}</span>
      </summary>
      {open ? <EndpointFields endpoint={endpoint} /> : null}
    </details>
  );
}

function EndpointFields({ endpoint }: { endpoint: EndpointDoc }) {
  if (endpoint.kind === 'build') {
    return (
      <div className="dev-fields">
        <p>A proposal. It isn’t in the API yet.</p>
        {endpoint.request ? <Shape title="Request" text={endpoint.request} /> : null}
        <Shape title="Response" text={endpoint.response} />
      </div>
    );
  }
  const shape = shapeOfEndpoint(endpoint.op);
  return (
    <div className="dev-fields">
      {endpoint.kind === 'change' ? (
        <p>
          <strong>Change:</strong> {endpoint.change}
        </p>
      ) : null}
      {shape.inputs.length ? (
        <>
          <h4>Inputs</h4>
          <ul className="dev-inputs">
            {shape.inputs.map((input) => (
              <li key={input.name}>
                <code>
                  {input.name}
                  {input.required ? '' : '?'}
                </code>
                <span>
                  {input.type}
                  <small>{[`in ${input.where}`, input.note].filter(Boolean).join(', ')}</small>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {shape.body ? <Shape title="Request" text={shape.body} /> : null}
      {shape.response ? <Shape title={`Response ${shape.status}`} text={shape.response} /> : <p>Response {shape.status}, empty.</p>}
    </div>
  );
}

function Shape({ title, text }: { title: string; text: string }) {
  return (
    <>
      <h4>{title}</h4>
      <pre tabIndex={0} aria-label={title}>
        {text}
      </pre>
    </>
  );
}
