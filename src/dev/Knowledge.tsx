import { useState } from 'react';

import type { SalonKnowledge } from '../knowledge';
import { knowledgeIntro, knowledgeRows, type KnowledgeRow } from './knowledgeText';

export function Knowledge({ knowledge }: { knowledge: SalonKnowledge }) {
  return (
    <>
      <p>{knowledgeIntro(knowledge)}</p>
      <div>
        {knowledgeRows(knowledge).map((row) => (
          <Row key={row.id} row={row} />
        ))}
      </div>
    </>
  );
}

function Row({ row }: { row: KnowledgeRow }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="dev-knows" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <strong>{row.title}</strong>
        {row.status ? <span className={`dev-kind is-${row.status === 'draft' ? 'change' : 'live'}`}>{row.status === 'draft' ? 'Draft' : 'Reviewed'}</span> : null}
        <span className="dev-use">{row.line}</span>
      </summary>
      {open ? (
        <div className="dev-knows-body">
          {row.parts.map((part) => (
            <section key={part.title}>
              <h4>{part.title}</h4>
              <ul>
                {part.notes.map((note) => (
                  <li key={note.text}>
                    {note.text}
                    {note.links?.map((link) => (
                      <a key={link.url} href={link.url} target="_blank" rel="noreferrer">
                        {link.label}
                      </a>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null}
    </details>
  );
}
