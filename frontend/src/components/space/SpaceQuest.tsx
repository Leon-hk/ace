import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { matchesAnswer } from './answers';
import {
  cameraOrigin, canWalk, createBackdrop, directions, encounters, nearestTarget, paintFrame, spawn, viewSize,
  type Direction, type Encounter, type Point, type Target,
} from './world';
import './space.css';

const keys: Partial<Record<string, Direction>> = {
  arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down',
  arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
};

export default function SpaceQuest({ exitHref }: { exitHref: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const answerInput = useRef<HTMLInputElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const returnLink = useRef<HTMLAnchorElement>(null);
  const player = useRef({ ...spawn });
  const heldKeys = useRef(new Set<string>());
  const pointer = useRef<{ id: number; destination: Point } | null>(null);
  const facing = useRef(0);
  const [clues, setClues] = useState(0);
  const [nearby, setNearby] = useState<Target | null>(null);
  const [encounter, setEncounter] = useState<Encounter | null>(null);
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState(false);
  const [opened, setOpened] = useState(false);

  const latestClue = clues ? encounters[clues - 1] : undefined;
  const clueFound = encounter !== null && latestClue?.id === encounter.id;
  const paused = encounter !== null || opened;

  useEffect(() => {
    const target = opened ? returnLink.current : encounter
      ? (clueFound ? continueButton.current : answerInput.current) : canvas.current;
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
    const backdrop = createBackdrop();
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
        if (canWalk(nextX)) player.current = nextX;
        const nextY = { x: player.current.x, y: player.current.y + y * distance };
        if (canWalk(nextY)) player.current = nextY;
        if (x) facing.current = Math.sign(x);
      }

      const next = nearestTarget(player.current, clues, opened);
      if (target !== next) {
        target = next;
        setNearby(next);
      }
      paintFrame(context, backdrop, player.current, clues, opened, now, Boolean(length), facing.current);
      frame = requestAnimationFrame(animate);
    }

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [clues, opened, paused]);

  function interact() {
    if (paused) return;
    const target = nearestTarget(player.current, clues, opened);
    if (!target) return;
    heldKeys.current.clear();
    pointer.current = null;
    setTyped('');
    setWrong(false);
    if (target === 'treasure') setOpened(true);
    else setEncounter(target);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && encounter) {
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
      if (!event.repeat) interact();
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

  function answer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!encounter || clueFound) return;
    if (!matchesAnswer(typed, encounter.expected)) {
      setWrong(true);
      answerInput.current?.focus();
      return;
    }
    setWrong(false);
    setClues(clues + 1);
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
            <h1 id="space-quest-title">Lagrange Outpost</h1>
            <p>{latestClue ? latestClue.clue : 'Follow the clues to uncover the treasure.'}</p>
          </div>
          <div className="space-header-actions">
            <span className="space-count" aria-live="polite">{clues}/{encounters.length} clues</span>
            <a href={exitHref} className="space-close">Back to learning path</a>
          </div>
        </header>

        <div className="space-map">
          <canvas
            ref={canvas}
            width={viewSize.x}
            height={viewSize.y}
            tabIndex={paused ? -1 : 0}
            aria-label="Lagrange Outpost map. Move with WASD, arrow keys, or by holding a point on the map. Press E to interact."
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
          {paused && (
            <div className="space-dialog-layer">
              <section className="space-message" aria-labelledby="space-message-title">
                <h2 id="space-message-title">{encounter?.name ?? 'Treasure found!'}</h2>
                {encounter && !clueFound ? (
                  <>
                    <p id="space-question">{encounter.question}</p>
                    <form className="space-answer" onSubmit={answer}>
                      <input ref={answerInput} type="text" aria-label="Your answer" aria-describedby="space-question"
                        autoComplete="off" maxLength={100} placeholder="Your answer" value={typed}
                        onChange={(event) => { setTyped(event.target.value); setWrong(false); }} />
                      <button type="submit" disabled={!typed.trim()}>Check answer</button>
                    </form>
                    {wrong && <p className="space-wrong" role="status">Try again.</p>}
                    <button type="button" className="space-close" onClick={() => setEncounter(null)}>Back to map</button>
                  </>
                ) : (
                  <>
                    <p>{encounter?.clue ?? 'You followed all three clues and recovered the star crystal.'}</p>
                    {encounter
                      ? <button type="button" ref={continueButton} onClick={() => setEncounter(null)}>Back to map</button>
                      : <a ref={returnLink} href={exitHref}>Back to learning path</a>}
                  </>
                )}
              </section>
            </div>
          )}
        </div>

        <footer className="space-footer">
          <button type="button" disabled={!nearby || paused} onClick={interact} aria-keyshortcuts="E">
            E to interact
          </button>
        </footer>
      </div>
    </main>
  );
}
