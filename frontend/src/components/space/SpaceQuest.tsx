import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { RenderedStudyText } from '../RenderedStudyText';
import { api, ApiError, errorMessage, post, type Attempt } from '../../lib/studyApi';
import { maps, type Encounter, type MapId, type Point } from './maps';
import {
  cameraOrigin, canWalk, checkpoint, createBackdrop, directions, nearestTarget, paintFrame, viewSize,
  type Direction, type Target,
} from './world';
import './space.css';

const keys: Partial<Record<string, Direction>> = {
  arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down',
  arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
};

type SpaceRun = {
  id: string;
  mapId?: MapId;
  clues: number;
  opened: boolean;
  question: { question: string; options: string[] } | null;
};

type QuestProps = {
  exitHref: string;
  path: string;
  chapterTitle: string;
  onReview: (attempt: Attempt) => void;
};

type CheckResult = { correct: boolean; reviewAttempt: Attempt; quest: SpaceRun };
type Submission = { reviewId: string; step: number; value: number | string };

export default function SpaceQuest(props: QuestProps) {
  const { path, chapterTitle, exitHref } = props;
  const [run, setRun] = useState<SpaceRun | null>();
  const [loading, setLoading] = useState(true);
  const [launchError, setLaunchError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    api<SpaceRun | null>(path, { signal: request.signal })
      .then((saved) => {
        if (!request.signal.aborted) setRun(saved);
      })
      .catch((error: unknown) => {
        if (!request.signal.aborted) setLaunchError(errorMessage(error));
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => request.abort();
  }, [path, reload]);

  async function launch(previousId?: string) {
    if (loading) return;
    setLoading(true);
    setLaunchError('');
    try {
      setRun(await api<SpaceRun>(path, post({ previousId })));
    } catch (error) {
      setLaunchError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  if (run) {
    return <QuestWorld key={run.id} {...props} run={run} onChange={setRun} restart={() => void launch(run.id)}
      preparing={loading} launchError={launchError} />;
  }

  return (
    <main className="space-page" aria-labelledby="space-quest-title">
      <div className="space-quest">
        <header className="space-header">
          <div>
            <h1 id="space-quest-title">Space quest</h1>
            <p>{chapterTitle}</p>
          </div>
          <a href={exitHref} className="space-close">Back to learning path</a>
        </header>
        <section className="space-message space-launch">
          {launchError && <p className="space-wrong" role="alert">{launchError}</p>}
          {loading ? <p role="status">{run === undefined ? 'Finding your quest …' : 'Generating three questions …'}</p>
            : run === undefined ? (
              <button type="button" onClick={() => { setLoading(true); setLaunchError(''); setReload(reload + 1); }}>
                Try again
              </button>
            ) : <button type="button" onClick={() => void launch()}>Start quest</button>}
        </section>
      </div>
    </main>
  );
}

function QuestWorld({ exitHref, path, chapterTitle, onReview, run, onChange, restart, preparing, launchError }: QuestProps & {
  run: SpaceRun;
  onChange: (run: SpaceRun) => void;
  restart: () => void;
  preparing: boolean;
  launchError: string;
}) {
  const { clues, opened } = run;
  const map = maps[run.mapId ?? 'lagrange'];
  const { encounters } = map;
  const canvas = useRef<HTMLCanvasElement>(null);
  const firstInput = useRef<HTMLInputElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const returnLink = useRef<HTMLAnchorElement>(null);
  const player = useRef(checkpoint(map, clues, opened));
  const heldKeys = useRef(new Set<string>());
  const pointer = useRef<{ id: number; destination: Point } | null>(null);
  const facing = useRef(0);
  const submission = useRef<Submission | null>(null);
  const [nearby, setNearby] = useState<Target | null>(null);
  const [encounter, setEncounter] = useState<Encounter | null>(null);
  const [value, setValue] = useState<number | string | null>(null);
  const [wrong, setWrong] = useState(false);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState('');

  const latestClue = clues ? encounters[clues - 1] : undefined;
  const clueFound = encounter !== null && latestClue?.id === encounter.id;
  const paused = encounter !== null || opened || pending;
  const hasOptions = Boolean(run.question?.options.length);
  const answerValue = typeof value === 'string' ? value.trim() : value;
  const canAnswer = hasOptions ? typeof answerValue === 'number' : Boolean(answerValue);

  useEffect(() => {
    const target = opened ? returnLink.current : encounter
      ? (clueFound ? continueButton.current : firstInput.current) : canvas.current;
    target?.focus({ preventScroll: true });
  }, [encounter, clueFound, opened]);

  useEffect(() => {
    const clear = () => {
      heldKeys.current.clear();
      pointer.current = null;
    };
    window.addEventListener('blur', clear);
    return () => window.removeEventListener('blur', clear);
  }, []);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const backdrop = createBackdrop(map);
    let timestamp = 0;
    let frame = 0;
    let target: Target | null | undefined;
    context.imageSmoothingEnabled = false;

    function animate(now: number) {
      if (!context) return;
      const elapsed = Math.min((now - (timestamp || now)) / 1000, 0.04);
      timestamp = now;
      let x = 0;
      let y = 0;
      if (!paused) {
        const pressed = new Set([...heldKeys.current].map((key) => keys[key]));
        for (const direction of pressed) {
          if (!direction) continue;
          x += directions[direction].x;
          y += directions[direction].y;
        }
        if (!x && !y && pointer.current) {
          const dx = pointer.current.destination.x - player.current.x;
          const dy = pointer.current.destination.y - player.current.y;
          if (Math.hypot(dx, dy) > 4) { x = dx; y = dy; }
        }
      }
      const length = Math.hypot(x, y);
      if (length) {
        const distance = 112 * elapsed / length;
        const nextX = { x: player.current.x + x * distance, y: player.current.y };
        if (canWalk(map, nextX)) player.current = nextX;
        const nextY = { x: player.current.x, y: player.current.y + y * distance };
        if (canWalk(map, nextY)) player.current = nextY;
        if (x) facing.current = Math.sign(x);
      }

      const next = nearestTarget(map, player.current, clues, opened);
      if (target !== next) {
        target = next;
        setNearby(next);
      }
      paintFrame(context, map, backdrop, player.current, clues, opened, now, Boolean(length), facing.current);
      frame = requestAnimationFrame(animate);
    }

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [clues, map, opened, paused]);

  async function recover(error: unknown) {
    setActionError(errorMessage(error));
    if (error instanceof ApiError && error.status === 409) {
      try {
        const current = await api<SpaceRun | null>(path);
        if (current) {
          player.current = checkpoint(map, current.clues, current.opened);
          onChange(current);
          setEncounter(null);
        }
      } catch {
        // Leave the original error visible for retry.
      }
    }
  }

  async function interact() {
    if (paused) return;
    const target = nearestTarget(map, player.current, clues, opened);
    if (!target) return;
    heldKeys.current.clear();
    pointer.current = null;
    submission.current = null;
    setValue(null);
    setWrong(false);
    setActionError('');
    if (target !== 'treasure') {
      setEncounter(target);
      return;
    }
    setPending(true);
    try {
      onChange(await api<SpaceRun>(`${path}/${run.id}/treasure`, post()));
    } catch (error) {
      await recover(error);
    } finally {
      setPending(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && encounter && !pending) {
      setEncounter(null);
      return;
    }
    if (paused || event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (keys[key]) {
      event.preventDefault();
      heldKeys.current.add(key);
    } else if (key === 'e' || (key === 'enter' && event.target === canvas.current)) {
      event.preventDefault();
      if (!event.repeat) void interact();
    }
  }

  function moveToward(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const origin = cameraOrigin(player.current);
    pointer.current = { id: event.pointerId, destination: {
      x: origin.x + (event.clientX - bounds.left) * viewSize.x / bounds.width,
      y: origin.y + (event.clientY - bounds.top) * viewSize.y / bounds.height,
    } };
  }

  function release(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current?.id === event.pointerId) pointer.current = null;
  }

  async function answer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!encounter || clueFound || !run.question || !canAnswer || answerValue === null || pending) return;
    const previous = submission.current;
    const submitted = previous?.step === clues && previous.value === answerValue
      ? previous : { reviewId: crypto.randomUUID(), step: clues, value: answerValue };
    submission.current = submitted;
    setPending(true);
    setActionError('');
    try {
      const { reviewId, step, value } = submitted;
      const result = await api<CheckResult>(`${path}/${run.id}/answer`, post({
        reviewId, step, ...(typeof value === 'number' ? { option: value } : { answer: value }),
      }));
      onReview(result.reviewAttempt);
      onChange(result.quest);
      if (result.quest.opened || result.quest.clues > submitted.step + Number(result.correct)) {
        player.current = checkpoint(map, result.quest.clues, result.quest.opened);
        setEncounter(null);
      } else {
        setWrong(!result.correct);
      }
      submission.current = null;
    } catch (error) {
      await recover(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <main
      className="space-page"
      aria-labelledby="space-quest-title"
      onKeyDown={handleKeyDown}
      onKeyUp={(event) => heldKeys.current.delete(event.key.toLowerCase())}
    >
      <div className="space-quest">
        <header className="space-header">
          <div>
            <h1 id="space-quest-title">{map.title}</h1>
            <p>{chapterTitle}</p>
            {actionError && !encounter && <p className="space-wrong" role="alert">{actionError}</p>}
          </div>
          <div className="space-header-actions">
            <a href={exitHref} className="space-close">Back</a>
          </div>
        </header>

        <div className="space-map">
          <canvas
            ref={canvas}
            width={viewSize.x}
            height={viewSize.y}
            tabIndex={paused ? -1 : 0}
            aria-label={`${map.title} map. Move with WASD, arrow keys, or by holding a point on the map. Press E to interact.`}
            onPointerDown={(event) => {
              if (paused || event.button !== 0 || pointer.current) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              moveToward(event);
            }}
            onPointerMove={(event) => {
              if (pointer.current?.id === event.pointerId) moveToward(event);
            }}
            onPointerUp={release}
            onPointerCancel={release}
            onLostPointerCapture={release}
          />
          {(encounter || opened) && (
            <div className="space-dialog-layer">
              <section className="space-message" aria-labelledby="space-message-title">
                <h2 id="space-message-title">{encounter?.name ?? 'Treasure found!'}</h2>
                {encounter && !clueFound ? (
                  <>
                    <p id="space-question"><RenderedStudyText text={run.question?.question ?? ''} inline /></p>
                    <form onSubmit={(event) => void answer(event)}>
                      {hasOptions ? <fieldset className="space-options" aria-labelledby="space-question" disabled={pending}>
                        {run.question?.options.map((option, index) => (
                          <label key={index} className="space-option">
                            <input ref={index === 0 ? firstInput : undefined} type="radio" name="space-answer"
                              checked={value === index} onChange={() => { setValue(index); setWrong(false); }} />
                            <RenderedStudyText text={option} inline />
                          </label>
                        ))}
                      </fieldset> : (
                        <input ref={firstInput} className="space-written" type="text" aria-label="Your answer"
                          aria-describedby="space-question" placeholder="Type your answer" maxLength={1500}
                          disabled={pending} value={typeof value === 'string' ? value : ''}
                          onChange={(event) => { setValue(event.target.value); setWrong(false); }} />
                      )}
                      <div className="space-answer">
                        <button type="submit" disabled={!canAnswer || pending}>{pending ? 'Checking …' : 'Check answer'}</button>
                      </div>
                    </form>
                    {actionError && <p className="space-wrong" role="alert">{actionError}</p>}
                    {wrong && <p className="space-wrong" role="status">Try again.</p>}
                    <button type="button" className="space-close" disabled={pending} onClick={() => setEncounter(null)}>Back to map</button>
                  </>
                ) : (
                  <>
                    <p>{encounter?.clue ?? `You followed all three clues and recovered the ${map.treasureName}.`}</p>
                    {encounter
                      ? <button type="button" ref={continueButton} onClick={() => setEncounter(null)}>Back to map</button>
                      : (
                        <div className="space-answer">
                          <a ref={returnLink} href={exitHref}>Back to learning path</a>
                          <button type="button" disabled={preparing} onClick={restart}>
                            {preparing ? 'Generating questions …' : 'Play again'}
                          </button>
                        </div>
                      )}
                    {opened && launchError && <p className="space-wrong" role="alert">{launchError}</p>}
                  </>
                )}
              </section>
            </div>
          )}
        </div>

        <footer className="space-footer">
          {latestClue && <p className="space-hint">{latestClue.clue}</p>}
          <button type="button" disabled={!nearby || paused} onClick={() => void interact()} aria-keyshortcuts="E">
            E to interact
          </button>
        </footer>
      </div>
    </main>
  );
}
