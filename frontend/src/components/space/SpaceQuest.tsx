import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  canWalk, createBackdrop, directions, encounters, nearestTarget, paintFrame, spawn, viewSize,
  type Direction, type Encounter, type EncounterId, type Target,
} from './world';
import './space.css';

const keys: Partial<Record<string, Direction>> = {
  arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down',
  arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
};

const pad = [
  { direction: 'up', symbol: '↑' },
  { direction: 'left', symbol: '←' },
  { direction: 'down', symbol: '↓' },
  { direction: 'right', symbol: '→' },
] as const;

export default function SpaceQuest({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const firstAnswer = useRef<HTMLButtonElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const player = useRef({ ...spawn });
  const heldKeys = useRef(new Set<string>());
  const heldPointers = useRef(new Map<number, Direction>());
  const facing = useRef(0);
  const [clues, setClues] = useState<Set<EncounterId>>(() => new Set());
  const [nearby, setNearby] = useState<Target | null>(null);
  const [encounter, setEncounter] = useState<Encounter | null>(null);
  const [wrong, setWrong] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    modal.showModal();
    return () => modal.close();
  }, []);

  const clueFound = encounter !== null && clues.has(encounter.id);
  const paused = Boolean(encounter) || opened;

  useEffect(() => {
    const target = encounter && !clueFound ? firstAnswer.current
      : paused ? continueButton.current : canvas.current;
    target?.focus();
  }, [encounter, clueFound, paused]);

  useEffect(() => {
    const clear = () => {
      heldKeys.current.clear();
      heldPointers.current.clear();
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
        const pressed = new Set(heldPointers.current.values());
        for (const key of heldKeys.current) {
          const direction = keys[key];
          if (direction) pressed.add(direction);
        }
        for (const direction of pressed) {
          x += directions[direction].x;
          y += directions[direction].y;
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
    heldPointers.current.clear();
    setWrong(false);
    if (target === 'treasure') setOpened(true);
    else setEncounter(target);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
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

  function press(event: PointerEvent<HTMLButtonElement>, direction: Direction) {
    event.currentTarget.setPointerCapture(event.pointerId);
    heldPointers.current.set(event.pointerId, direction);
  }

  function release(event: PointerEvent<HTMLButtonElement>) {
    heldPointers.current.delete(event.pointerId);
  }

  function answer(choice: number) {
    if (!encounter || clueFound) return;
    if (choice !== encounter.correct) {
      setWrong(true);
      return;
    }
    setWrong(false);
    setClues((current) => new Set([...current, encounter.id]));
  }

  return (
    <dialog
      ref={dialog}
      className="space-quest"
      aria-labelledby="space-quest-title"
      onKeyDown={handleKeyDown}
      onKeyUp={(event) => heldKeys.current.delete(event.key.toLowerCase())}
      onCancel={(event) => {
        event.preventDefault();
        if (encounter) setEncounter(null);
        else onClose();
      }}
    >
      <header className="space-header">
        <div>
          <h2 id="space-quest-title">Lagrange Outpost</h2>
          <p>Find three clues to uncover the treasure.</p>
        </div>
        <div className="space-header-actions">
          <span className="space-count" aria-live="polite">{clues.size}/{encounters.length} clues</span>
          <button type="button" onClick={onClose} className="space-close">Exit space</button>
        </div>
      </header>

      <div className="space-map">
        <canvas
          ref={canvas}
          width={viewSize.x}
          height={viewSize.y}
          tabIndex={paused ? -1 : 0}
          aria-label="Lagrange Outpost map. Use arrow keys or WASD to move. Press E to interact."
        />
        {paused && (
          <div className="space-dialog-layer">
            <section className="space-message" aria-labelledby="space-message-title">
              <h3 id="space-message-title">{encounter?.name ?? 'Treasure found!'}</h3>
              {encounter && !clueFound ? (
                <>
                  <p>{encounter.question}</p>
                  <div className="space-answers">
                    {encounter.options.map((option, index) => (
                      <button key={option} type="button" ref={index === 0 ? firstAnswer : undefined}
                        onClick={() => answer(index)}>
                        {option}
                      </button>
                    ))}
                  </div>
                  {wrong && <p className="space-wrong" role="status">Try another answer.</p>}
                  <button type="button" className="space-close" onClick={() => setEncounter(null)}>Back to map</button>
                </>
              ) : (
                <>
                  <p>{encounter?.clue ?? 'You followed all three clues and recovered the star crystal.'}</p>
                  <button type="button" ref={continueButton}
                    onClick={() => encounter ? setEncounter(null) : onClose()}>
                    {encounter ? 'Back to map' : 'Back to learning path'}
                  </button>
                </>
              )}
            </section>
          </div>
        )}
      </div>

      <footer className="space-footer">
        <div className="space-controls">
          <div className="space-pad" aria-label="Movement controls">
            {pad.map(({ direction, symbol }) => (
              <button key={direction} type="button" aria-label={`Move ${direction}`} disabled={paused}
                onPointerDown={(event) => press(event, direction)} onPointerUp={release}
                onPointerCancel={release} onLostPointerCapture={release}>
                {symbol}
              </button>
            ))}
          </div>
          <p className="space-keyboard">Arrow keys / WASD to move</p>
          <button type="button" className="space-interact" disabled={!nearby || paused} onClick={interact}>
            <kbd>E</kbd>{nearby === 'treasure' ? 'Open chest' : nearby ? `Talk to ${nearby.name.split(',')[0]}` : 'Interact'}
          </button>
        </div>
        {clues.size > 0 && (
          <ul className="space-clues" aria-label="Clues collected">
            {encounters.filter((entry) => clues.has(entry.id)).map((entry) => <li key={entry.id}>{entry.clue}</li>)}
          </ul>
        )}
      </footer>
    </dialog>
  );
}
