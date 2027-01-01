import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { HairLoader } from '../components/HairLoader';
import { Icons } from '../components/Icons';
import { useProgress } from '../components/SetupParts';
import { StellaStar } from '../components/StellaStar';
import { CONTEXT_COUNT, CONTEXT_SECTIONS, contextSteps, firstUnanswered, optionLabel, withAnswer, type ContextStep, type ContextStepId } from '../lib/businessContext';
import { canManagePhorest } from '../lib/roles';
import { localToday } from '../lib/trial';
import type { BusinessAnswers, Salon } from '../lib/types';
import { readContext, salonCatalog, targetPlan, targetText, type CatalogItem, type TargetPlan } from '../mock/businessContext';
import { useStore } from '../mock/store';

const TWO = (n: number) => String(n).padStart(2, '0');
const THINKING = ['How you work', 'What you sell', 'Where you want to go'];

/** Account > Business context: one question per screen, then what Stella makes of the answers. */
export function BusinessContextScreen() {
  const { session, activeSalon } = useStore();
  if (!session) return <Navigate to="/welcome" replace />;
  if (session.isOnboarding) return <Navigate to="/setup" replace />;
  if (!activeSalon || !canManagePhorest(session.user.role, activeSalon.memberRole)) return <Navigate to="/customise" replace />;
  return <ContextFlow key={activeSalon.id} salon={activeSalon} />;
}

/** A follow-up keeps the number of the question it belongs to. */
function numberOf(step: ContextStep, steps: ContextStep[]): number {
  return steps.slice(0, steps.indexOf(step) + 1).reduce((last, item) => item.number ?? last, 1);
}

function ContextFlow({ salon }: { salon: Salon }) {
  const navigate = useNavigate();
  const { contextForSalon, saveContext, goalsForSalon } = useStore();
  const { answers, finishedOn } = contextForSalon(salon.id);
  const goals = goalsForSalon(salon.id);
  const [at, setAt] = useState<ContextStepId | 'thinking' | 'read'>(() => (finishedOn ? 'read' : (firstUnanswered(answers)?.id ?? 'thinking')));
  /** Set while one answer is being changed from the read, so Continue goes back there. */
  const [changing, setChanging] = useState(false);
  const catalog = useMemo(() => salonCatalog(salon), [salon]);
  const plan = useMemo(() => targetPlan(salon, answers.priority, goals), [salon, answers.priority, goals]);

  const leave = () => navigate('/customise');
  const steps = contextSteps(answers);
  const step = steps.find((item) => item.id === at);

  if (at === 'thinking') {
    return (
      <Thinking
        onDone={() => {
          saveContext(salon.id, { answers, finishedOn: finishedOn ?? localToday() });
          setAt('read');
        }}
      />
    );
  }

  if (!step) {
    return (
      <Read
        salon={salon}
        answers={answers}
        plan={plan}
        finishedOn={finishedOn ?? localToday()}
        onLeave={leave}
        onChange={(id) => {
          setChanging(true);
          setAt(id);
        }}
      />
    );
  }

  const index = steps.indexOf(step);
  const number = numberOf(step, steps);
  const onBack = () => {
    if (changing && firstUnanswered(answers) === undefined) return setAt('read');
    const before = steps[index - 1];
    if (before) setAt(before.id);
    else leave();
  };

  return (
    <div className="ctx" data-dev="context.questions">
      <div className="ctx-top">
        <button type="button" className="icon-btn" aria-label="Back" onClick={onBack}>
          <Icons.back />
        </button>
        <span>{CONTEXT_SECTIONS[step.section]}</span>
        <button type="button" className="icon-btn" aria-label="Save and close" onClick={leave}>
          <Icons.close />
        </button>
      </div>
      <div className="ctx-progress" role="img" aria-label={`Question ${number} of ${CONTEXT_COUNT}`}>
        {CONTEXT_SECTIONS.map((name, section) => {
          const own = steps.filter((item) => item.section === section);
          const done = own.filter((item) => steps.indexOf(item) <= index).length;
          return (
            <span key={name} style={{ flexGrow: own.filter((item) => item.number).length }}>
              <i style={{ scale: `${done / own.length} 1` }} />
            </span>
          );
        })}
      </div>

      <Question
        key={step.id}
        step={step}
        steps={steps}
        answers={answers}
        catalog={catalog}
        plan={plan}
        changing={changing}
        onSave={(patch) => {
          const next = withAnswer(answers, patch);
          const missing = firstUnanswered(next);
          // Changing one answer can leave another without one. The 90 days start again when the priority changes.
          const moved = next.priority !== answers.priority;
          saveContext(salon.id, { answers: next, finishedOn: missing || moved ? null : finishedOn });
          if (changing) return setAt(missing?.id ?? (moved || !finishedOn ? 'thinking' : 'read'));
          const nextSteps = contextSteps(next);
          setAt(nextSteps[nextSteps.findIndex((item) => item.id === step.id) + 1]?.id ?? missing?.id ?? 'thinking');
        }}
      />
    </div>
  );
}

function Question({
  step,
  steps,
  answers,
  catalog,
  plan,
  changing,
  onSave,
}: {
  step: ContextStep;
  steps: ContextStep[];
  answers: BusinessAnswers;
  catalog: CatalogItem[];
  plan: TargetPlan;
  changing: boolean;
  onSave: (patch: BusinessAnswers) => void;
}) {
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const [draft, setDraft] = useState<BusinessAnswers[ContextStepId]>(answers[step.id]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);

  const number = numberOf(step, steps);
  const ready = Array.isArray(draft) ? step.kind === 'catalog' || draft.length > 0 : typeof draft === 'string' ? draft.trim() !== '' : draft !== undefined;

  function change(value: BusinessAnswers[ContextStepId]) {
    setError(null);
    setDraft(value);
  }

  function submit() {
    if (!ready) return;
    if (step.kind === 'target' && typeof draft === 'number') {
      const problem =
        !Number.isFinite(draft) || draft <= 0
          ? 'Enter a number above zero.'
          : plan.max && draft > plan.max
            ? `Enter ${plan.max} or less.`
            : plan.now !== null && plan.now < (plan.max ?? Infinity) && draft <= plan.now
              ? `You are already at ${plan.show(plan.now)}. Aim higher than that.`
              : null;
      if (problem) return setError(problem);
    }
    onSave({ [step.id]: typeof draft === 'string' ? draft.trim() : draft });
  }

  return (
    <form
      className="ctx-question"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="ctx-body">
        <div className="ctx-ask">
          <div className="ctx-count" aria-hidden="true">
            <span className="insight-beat">
              <StellaStar className="insight-star" />
            </span>
            {TWO(number)} / {TWO(CONTEXT_COUNT)}
          </div>
          <h1 ref={titleRef} tabIndex={-1} id="ctx-title">
            {step.title}
          </h1>
          {step.kind === 'target' ? (
            <p>{plan.hint}</p>
          ) : step.hint ? (
            <p>{catalog.length ? step.hint : step.hint.replace('Select up to three from your existing catalog.', 'Add up to three.')}</p>
          ) : null}
        </div>

        {step.kind === 'one' || step.kind === 'many' ? (
          <div className={`ctx-options ${(step.options?.length ?? 0) > 7 ? 'long' : ''}`} role={step.kind === 'one' ? 'radiogroup' : 'group'} aria-labelledby="ctx-title">
            {step.options?.map((option) => (
              <Option
                key={option.id}
                name={step.id}
                many={step.kind === 'many'}
                label={option.label}
                checked={Array.isArray(draft) ? draft.includes(option.id) : draft === option.id}
                onChange={() => change(step.kind === 'one' ? option.id : toggled(draft, option.id))}
              />
            ))}
          </div>
        ) : null}
        {step.kind === 'text' ? (
          <input
            className="ctx-input"
            aria-labelledby="ctx-title"
            autoComplete="off"
            maxLength={80}
            placeholder={step.placeholder}
            value={typeof draft === 'string' ? draft : ''}
            onChange={(event) => change(event.target.value)}
          />
        ) : null}
        {step.kind === 'catalog' ? <CatalogPick step={step} catalog={catalog} value={Array.isArray(draft) ? draft : undefined} onChange={change} /> : null}
        {step.kind === 'target' ? <TargetPick step={step} plan={plan} value={draft as BusinessAnswers['target']} error={error} onChange={change} /> : null}
      </div>

      <div className="ctx-foot">
        <button type="submit" className="btn btn-primary" disabled={!ready}>
          {changing ? 'Save' : step.id === 'target' ? 'Finish' : 'Continue'}
        </button>
      </div>
    </form>
  );
}

function toggled(value: unknown, id: string): string[] {
  const list = Array.isArray(value) ? (value as string[]) : [];
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

function Option({
  name,
  label,
  detail,
  many = false,
  checked,
  disabled,
  plain,
  onChange,
}: {
  name: string;
  label: string;
  detail?: ReactNode;
  many?: boolean;
  checked: boolean;
  disabled?: boolean;
  /** For "not sure" and the like, set apart from the real choices. */
  plain?: boolean;
  onChange: () => void;
}) {
  return (
    <label className={`ctx-option ${many ? 'many' : ''} ${plain ? 'plain' : ''}`}>
      <input type={many ? 'checkbox' : 'radio'} name={name} checked={checked} disabled={disabled} onChange={onChange} />
      <span>
        {label}
        {detail ? <small>{detail}</small> : null}
      </span>
      <i>
        <Icons.check size={14} />
      </i>
    </label>
  );
}

/** Services and products from the salon's own bookings. Without any yet, the owner types them. */
function CatalogPick({
  step,
  catalog,
  value,
  onChange,
}: {
  step: ContextStep;
  catalog: CatalogItem[];
  value: string[] | undefined;
  onChange: (value: string[] | undefined) => void;
}) {
  const [typed, setTyped] = useState('');
  const picked = value ?? [];
  const single = step.max === 1;
  const full = !single && step.max !== undefined && picked.length >= step.max;
  const groups = (step.from === 'services' ? (['SERVICE'] as const) : (['SERVICE', 'RETAIL'] as const)).map((kind) => ({
    kind,
    items: catalog.filter((item) => item.kind === kind),
  }));
  const pick = (name: string) => {
    if (single) return onChange([name]);
    const next = toggled(picked, name);
    onChange(next.length ? next : undefined);
  };
  const add = () => {
    const name = typed.trim();
    if (!name) return;
    if (!picked.some((item) => item.toLowerCase() === name.toLowerCase())) onChange(single ? [name] : [...picked, name]);
    setTyped('');
  };

  return (
    <div className="ctx-options" role="group" aria-labelledby="ctx-title">
      {catalog.length ? (
        groups.map(({ kind, items }) =>
          items.length ? (
            <div key={kind} className="ctx-group">
              <h2>{step.from === 'services' ? 'Your services' : kind === 'SERVICE' ? 'Services' : 'Products'}</h2>
              {items.map((item) => (
                <Option
                  key={item.name}
                  name={step.id}
                  many={!single}
                  label={item.name}
                  detail={`${item.sold} sold in the last four weeks`}
                  checked={picked.includes(item.name)}
                  disabled={full && !picked.includes(item.name)}
                  onChange={() => pick(item.name)}
                />
              ))}
            </div>
          ) : null,
        )
      ) : (
        <>
          {picked.map((name) => (
            <Option
              key={name}
              name={`${step.id}-own`}
              many
              label={name}
              checked
              onChange={() => onChange(picked.length > 1 ? picked.filter((item) => item !== name) : undefined)}
            />
          ))}
          {full || (single && picked.length) ? null : (
            <div className="ctx-add">
              <input
                className="ctx-input"
                aria-label={step.from === 'services' ? 'Service' : 'Service or product'}
                placeholder={step.from === 'services' ? 'Type a service' : 'Type a service or product'}
                autoComplete="off"
                maxLength={60}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || !typed.trim()) return;
                  event.preventDefault();
                  add();
                }}
              />
              <button type="button" className="btn btn-secondary" disabled={!typed.trim()} onClick={add}>
                Add
              </button>
            </div>
          )}
        </>
      )}
      <Option name={`${step.id}-none`} many plain label={step.none ?? ''} checked={value?.length === 0} onChange={() => onChange(value?.length === 0 ? undefined : [])} />
    </div>
  );
}

/** Targets worked out from the salon's own numbers, the owner's own number, or help setting one. */
function TargetPick({
  step,
  plan,
  value,
  error,
  onChange,
}: {
  step: ContextStep;
  plan: TargetPlan;
  value: BusinessAnswers['target'];
  error: string | null;
  onChange: (value: BusinessAnswers['target']) => void;
}) {
  const offered = plan.choices.some((choice) => choice.value === value);
  const [own, setOwn] = useState(typeof value === 'number' && !offered ? String(value) : '');
  const money = plan.unit === 'currency';
  return (
    <div className="ctx-options" role="group" aria-labelledby="ctx-title">
      {plan.choices.map((choice) => (
        <Option
          key={choice.value}
          name={step.id}
          label={choice.label}
          detail={choice.detail}
          checked={value === choice.value && !own}
          onChange={() => {
            setOwn('');
            onChange(choice.value);
          }}
        />
      ))}
      {plan.unit ? (
        <div className="ctx-own">
          <label htmlFor="ctx-own">{plan.choices.length ? 'Or your own number' : plan.label}</label>
          <div className="ctx-number">
            {money ? <span>$</span> : null}
            <input
              id="ctx-own"
              inputMode="decimal"
              autoComplete="off"
              maxLength={9}
              value={own}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'ctx-error' : undefined}
              onChange={(event) => {
                const text = event.target.value.replace(/[^\d.]/g, '');
                setOwn(text);
                onChange(text ? Number(text) : undefined);
              }}
            />
            {plan.unit === 'percent' ? <span>%</span> : null}
          </div>
          {error ? (
            <p id="ctx-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
      <Option
        name={`${step.id}-none`}
        many
        plain
        label={step.none ?? ''}
        checked={value === null}
        onChange={() => {
          setOwn('');
          onChange(value === null ? undefined : null);
        }}
      />
    </div>
  );
}

function Thinking({ onDone }: { onDone: () => void }) {
  const value = useProgress(2700, onDone);
  return (
    <div className="ctx ctx-thinking" data-dev="context.read">
      <HairLoader label="Stella is reading your answers" steps={THINKING} value={value} size={116}>
        <h1>Putting it together</h1>
      </HairLoader>
    </div>
  );
}

function answerText(step: ContextStep, answers: BusinessAnswers, plan: TargetPlan): string {
  const value = answers[step.id];
  if (step.id === 'target') return value === null ? 'Set by Stella' : (targetText(plan, answers.target) ?? '');
  if (Array.isArray(value)) return value.length ? value.map((id) => optionLabel(step, id)).join(', ') : (step.none ?? '').replace(/\.$/, '');
  return typeof value === 'string' ? optionLabel(step, value) : '';
}

const SHORT: Record<ContextStepId, string> = {
  team: 'Team pay',
  teamMix: 'Pay models',
  position: 'Market position',
  niche: 'Specialty',
  signature: 'Signature service',
  sellMore: 'Sell more of',
  margins: 'Best margins',
  priority: '90-day priority',
  obstacle: 'Biggest obstacle',
  obstacleOther: 'In the way',
  target: 'Target',
};

function Read({
  salon,
  answers,
  plan,
  finishedOn,
  onLeave,
  onChange,
}: {
  salon: Salon;
  answers: BusinessAnswers;
  plan: TargetPlan;
  finishedOn: string;
  onLeave: () => void;
  onChange: (id: ContextStepId) => void;
}) {
  const navigate = useNavigate();
  const { goalsForSalon, questWeek, addQuest } = useStore();
  const goals = goalsForSalon(salon.id);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const read = useMemo(() => readContext(salon, answers, goals, finishedOn), [salon, answers, goals, finishedOn]);
  const added = questWeek?.items.some((quest) => quest.title === read.move.title && quest.status !== 'DISMISSED');
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);

  return (
    <div className="ctx" data-dev="context.read">
      <div className="ctx-top">
        <button type="button" className="icon-btn" aria-label="Back to Account" onClick={onLeave}>
          <Icons.back />
        </button>
        <span>Business context</span>
        <span />
      </div>
      <div className="ctx-body ctx-read">
        <section className="insight-panel">
          <div className="insight-top">
            <h1 className="ctx-headline" ref={titleRef} tabIndex={-1}>
              {read.headline}
            </h1>
            <StellaStar onPanel className="insight-panel-star" />
          </div>
          <div className="ctx-goal">
            <h2>{read.priority}</h2>
            {read.target.goal ? (
              <p className="ctx-numbers">
                {read.target.now ? (
                  <>
                    <span>
                      <small>Now</small>
                      {read.target.now}
                    </span>
                    <Icons.chevron size={18} />
                  </>
                ) : null}
                <span>
                  <small>{answers.target === null ? 'Stella suggests' : 'Goal'}</small>
                  {read.target.goal}
                </span>
              </p>
            ) : null}
            <p>
              {read.target.label}, by {read.target.by}.{read.target.why ? ` ${read.target.why}` : ''}
            </p>
          </div>
        </section>

        <section className="ctx-card">
          <h2>Start here</h2>
          {read.obstacle ? <p>{read.obstacle}</p> : null}
          <strong>{read.move.title}</strong>
          <p>{read.move.detail}</p>
          <button type="button" className="btn btn-secondary" onClick={() => (added ? navigate('/quests') : addQuest(read.move.title, read.move.detail, 'NOW'))}>
            {added ? 'Added. View quests' : 'Add to quests'}
          </button>
        </section>

        <section className="ctx-card">
          <h2>Your services</h2>
          <dl>
            {read.roles.map((role) => (
              <div key={role.label}>
                <dt>{role.label}</dt>
                <dd>{role.value}</dd>
              </div>
            ))}
          </dl>
          <p>{read.serviceNote}</p>
        </section>

        <section className="ctx-card">
          <h2>What this means</h2>
          {read.meaning.map((item) => (
            <p key={item.label}>
              <b>{item.label}.</b> {item.text}
            </p>
          ))}
        </section>

        <section className="ctx-card ctx-answers">
          <h2>Your answers</h2>
          {contextSteps(answers).map((step) => (
            <button key={step.id} type="button" onClick={() => onChange(step.id)}>
              <span>
                <small>{SHORT[step.id]}</small>
                {answerText(step, answers, plan)}
              </span>
              <Icons.chevron size={16} />
            </button>
          ))}
        </section>
      </div>
      <div className="ctx-foot">
        <button type="button" className="btn btn-primary" onClick={onLeave}>
          Done
        </button>
      </div>
    </div>
  );
}
