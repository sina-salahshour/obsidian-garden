import {
  animate,
  cancelFrame,
  frame,
  useSpring,
  type AnimationPlaybackControls,
} from "motion/react";
import { useEffect, useRef, type RefObject } from "react";
import { spring } from "~/lib/motion";
import { coverTracks, type CoverShape, type Point3 } from "./cover-geometry";

const spacing = 22;
const formed = 0.995;
const radialDelay = 0.38;
const travelDelay = 0.06;
const exitDuration = 0.78;
const exitStagger = 0.54;
const clamp = (value: number, limit = 1) => Math.max(-limit, Math.min(limit, value));
type Cursor = { x: number; y: number };

/** The field sleeps once the dots settle. React's orbits keep turning while hovered. */
export function CoverGravity({
  card,
  shape,
}: {
  card: RefObject<HTMLElement | null>;
  shape: CoverShape;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const amount = useSpring(0, spring.gravity);
  const yaw = useSpring(0, spring.soft);
  const pitch = useSpring(0, spring.soft);

  useEffect(() => {
    const article = card.current;
    const element = canvas.current;
    const cover = element?.parentElement;
    if (!article || !element || !cover) return;

    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    let hovered = false;
    let focused =
      article.contains(document.activeElement) && document.activeElement?.matches(":focus-visible");
    let paint: ReturnType<typeof makeField>;
    let size: { width: number; height: number } | null = null;
    let cursor: Cursor | null = null;
    let pointerOrigin: Cursor | null = null;
    let lastProgress = 0;
    let target = 0;
    let exit: AnimationPlaybackControls | undefined;
    const reset = () => {
      element.hidden = true;
      lastProgress = 0;
      paint?.rest();
      cover.style.removeProperty("--cover-art-opacity");
      cover.style.removeProperty("--cover-grid-opacity");
    };
    const draw = () => {
      const progress = Math.max(0, clamp(amount.get()));
      if (progress < 0.001) {
        if (!element.hidden) reset();
        return;
      }
      paint ??= makeField(element, shape);
      size ??= { width: cover.clientWidth, height: cover.clientHeight };
      if (!paint || !size.width || !size.height) return;
      const live = paint.draw(size, progress, yaw.get(), pitch.get(), {
        spin: hovered && shape === "react" && !preference.matches,
        cursor,
        reduced: preference.matches,
      });
      if (live) frame.render(draw);
      if (progress !== lastProgress) {
        // Keep a faint reference grid as the particles leave the paper.
        cover.style.setProperty(
          "--cover-grid-opacity",
          String(1 - 0.84 * Math.min(1, progress * 3)),
        );
        cover.style.setProperty("--cover-art-opacity", String(Math.max(0, 1 - progress * 1.5)));
        lastProgress = progress;
      }
      if (element.hidden) element.hidden = false;
    };
    const queueDraw = () => frame.render(draw);
    const sync = () => {
      const next = hovered || focused ? 1 : 0;
      const changed = next !== target;
      const progress = Math.max(0, clamp(amount.get()));
      if (changed) {
        target = next;
        paint?.retarget(target, progress);
      }
      if (changed || preference.matches) exit?.stop();
      if (preference.matches) {
        cursor = null;
        pointerOrigin = null;
        amount.jump(target);
        yaw.jump(0);
        pitch.jump(0);
      } else if (changed) {
        if (target === 1) {
          amount.set(1);
        } else {
          amount.jump(progress);
          // Give the return wave a steady clock. Each dot eases over its own short window.
          exit = animate(progress, 0, {
            duration: exitDuration * Math.max(0.35, progress),
            ease: "linear",
            onUpdate: (value) => amount.jump(value),
          });
        }
      }
      queueDraw();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || preference.matches) return;
      const bounds = cover.getBoundingClientRect();
      const { clientX, clientY } = event;
      const x = clientX - bounds.left - bounds.width / 2;
      const y = clientY - bounds.top - bounds.height / 2;
      cursor =
        Math.abs(x) <= bounds.width / 2 && Math.abs(y) <= bounds.height / 2 ? { x, y } : null;
      // Keep the camera still until the field forms, then turn relative to the resting pointer.
      if (!pointerOrigin || amount.get() < formed) {
        pointerOrigin = { x: clientX, y: clientY };
      } else {
        yaw.set(clamp(((clientX - pointerOrigin.x) / bounds.width) * 0.65, 0.23));
        pitch.set(clamp(((pointerOrigin.y - clientY) / bounds.height) * 0.55, 0.18));
      }
      queueDraw();
    };
    const enter = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      hovered = true;
      move(event);
      sync();
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      hovered = false;
      cursor = null;
      pointerOrigin = null;
      yaw.set(0);
      pitch.set(0);
      sync();
    };
    const focus = (event: FocusEvent) => {
      focused = event.target instanceof Element && event.target.matches(":focus-visible");
      sync();
    };
    const blur = (event: FocusEvent) => {
      if (event.relatedTarget instanceof Node && article.contains(event.relatedTarget)) return;
      focused = false;
      sync();
    };

    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    article.addEventListener("pointerenter", enter, options);
    article.addEventListener("pointermove", move, options);
    article.addEventListener("pointerleave", leave, options);
    article.addEventListener("pointercancel", leave, options);
    article.addEventListener("focusin", focus, options);
    article.addEventListener("focusout", blur, options);
    preference.addEventListener("change", sync, options);
    const unsubscribe = [amount, yaw, pitch].map((value) => value.on("change", queueDraw));
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      size = { width, height };
      queueDraw();
    });
    resize.observe(cover);
    const palette = new MutationObserver(() => {
      paint?.updateColors();
      queueDraw();
    });
    palette.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-palette"],
    });
    sync();
    return () => {
      exit?.stop();
      listeners.abort();
      resize.disconnect();
      palette.disconnect();
      unsubscribe.forEach((stop) => stop());
      cancelFrame(draw);
      reset();
    };
  }, [amount, card, pitch, shape, yaw]);

  return (
    <canvas
      ref={canvas}
      hidden
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full text-accent-strong"
    />
  );
}

function makeField(canvas: HTMLCanvasElement, shape: CoverShape) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const tracks = coverTracks(shape);
  const lines = tracks
    .filter((track) => track.line > 0)
    .map((track) => ({
      ...track,
      points: Array.from({ length: track.steps + 1 }, (_, i) => track.point(i / track.steps)),
    }));
  let width = 0;
  let height = 0;
  let density = 1;
  let scale = 1;
  let particles: ReturnType<typeof seedParticles> = [];
  let ink = "";
  let halo: CanvasGradient | null = null;
  let phase = 0;
  let previousTime = 0;
  let previousCursor: Cursor | null = null;
  let returning = false;
  let startProgress = 0;

  const updateColors = () => {
    ink = getComputedStyle(canvas).color;
    halo = null;
  };
  updateColors();

  return {
    updateColors,
    retarget(target: number, progress: number) {
      returning = target === 0;
      startProgress = progress;
      for (const dot of particles) dot.startPull = dot.pull;
    },
    rest() {
      phase = 0;
      previousTime = 0;
      previousCursor = null;
      for (const dot of particles) {
        dot.scatter = null;
        dot.pull = 0;
        dot.momentum = randomMomentum();
      }
    },
    draw(
      size: { width: number; height: number },
      progress: number,
      yaw: number,
      pitch: number,
      { cursor, spin, reduced }: { cursor: Cursor | null; spin: boolean; reduced: boolean },
    ) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (width !== size.width || height !== size.height || density !== dpr) {
        ({ width, height } = size);
        density = dpr;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
        scale = Math.min(width * 0.35, height * 0.4);
        particles = seedParticles(width, height, scale, tracks);
        halo = null;
      }

      const now = performance.now();
      const dt = previousTime ? Math.min(0.032, (now - previousTime) / 1000) : 1 / 60;
      previousTime = now;
      const turning = spin && progress > formed;
      if (turning) phase += dt;
      const sweep =
        progress > 0.94 && cursor && previousCursor && pointerSweep(previousCursor, cursor);
      previousCursor = cursor;
      let stillScattering = false;

      ctx.clearRect(0, 0, width, height);
      if (!halo) {
        halo = ctx.createRadialGradient(
          width / 2,
          height / 2,
          0,
          width / 2,
          height / 2,
          scale * 1.48,
        );
        halo.addColorStop(0, ink);
        halo.addColorStop(1, "transparent");
      }
      ctx.globalAlpha = 0.12 * progress;
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);

      const arrival = Math.max(0, (progress - 0.68) / 0.32);
      const tilt = arrival * arrival * (3 - 2 * arrival);
      const project = projector(scale, yaw * tilt, pitch * tilt);

      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      ctx.lineWidth = 1.05;
      ctx.lineCap = "round";
      const reveal = Math.max(0, (progress - 0.82) / 0.18);
      if (reveal > 0) {
        for (const line of lines) {
          ctx.globalAlpha = line.line * reveal;
          ctx.setLineDash(line.dashes ?? []);
          ctx.beginPath();
          for (const point of line.points) {
            const [x, y] = project(point);
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      for (const dot of particles) {
        const { x, y, target, delay, exitHold, startPull, momentum, dust, orbit, electron } = dot;
        let pull = entryPull(progress, delay, reduced ? 0 : momentum);
        if (!reduced && startProgress > 0) {
          const entryAtStart = entryPull(startProgress, delay, momentum);
          if (returning) {
            const elapsed = 1 - progress / startProgress;
            const local = Math.max(0, clamp((elapsed - exitHold) / (1 - exitStagger)));
            pull = (startPull ?? entryAtStart) * (1 - local * local * (3 - 2 * local));
          } else if (startPull !== null && progress < 1) {
            // Blend back into the hover trajectory if the pointer returns mid-exit.
            const remaining = (1 - progress) / Math.max(1 - startProgress, 0.001);
            pull = Math.max(0, pull + (startPull - entryAtStart) * clamp(remaining));
          }
        }
        dot.pull = pull;
        const [tx, ty, depth] = project(orbit && !reduced ? orbit(phase) : target);
        const px = x + (tx - x) * pull;
        const py = y + (ty - y) * pull;
        const appearance = Math.min(1, pull);
        const radius =
          0.84 +
          appearance * (dust ? -0.15 + depth * 0.3 : 0.37 + depth * 0.5 + (electron ? 0.95 : 0));
        const alpha = dust ? -0.14 + depth * 0.16 : 0.28 + depth * 0.27 + (electron ? 0.2 : 0);
        if (reduced) dot.scatter = null;
        const offset = dot.scatter;
        if (offset) {
          const { stiffness, damping, mass } = spring.soft;
          offset.vx += ((-stiffness * offset.x - damping * offset.vx) / mass) * dt;
          offset.vy += ((-stiffness * offset.y - damping * offset.vy) / mass) * dt;
          offset.x += offset.vx * dt;
          offset.y += offset.vy * dt;
          if (
            Math.abs(offset.x) + Math.abs(offset.y) <= 0.08 &&
            Math.abs(offset.vx) + Math.abs(offset.vy) <= 0.8
          ) {
            dot.scatter = null;
          }
        }
        // New impulses belong to this frame, after any elapsed time on an existing offset.
        const kick = sweep && sweep(px, py);
        if (kick) {
          const scatter = (dot.scatter ??= { x: 0, y: 0, vx: 0, vy: 0 });
          scatter.vx = clamp(scatter.vx + kick.x, 330);
          scatter.vy = clamp(scatter.vy + kick.y, 330);
        }
        if (dot.scatter) stillScattering = true;
        ctx.globalAlpha = Math.min(1, progress * 4) * (0.42 + appearance * alpha);
        ctx.beginPath();
        ctx.arc(px + (dot.scatter?.x ?? 0), py + (dot.scatter?.y ?? 0), radius, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();
      return turning || stillScattering;
    },
  };
}

function entryPull(progress: number, delay: number, momentum: number) {
  const local = Math.max(0, (progress - delay) / (1 - delay));
  const pull = local * local * (2 - local);
  // A small launch boost becomes an overshoot near the target and disappears at rest.
  return pull + momentum * pull * (1 - pull) * (0.08 + pull ** 3);
}

function randomMomentum() {
  return 1.85 + Math.random() * 2.7;
}

function projector(scale: number, yaw = 0, pitch = 0) {
  const tilt = 0.13 + pitch;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosX = Math.cos(tilt);
  const sinX = Math.sin(tilt);
  return ([x, y, z]: Point3) => {
    const across = x * cosY + z * sinY;
    const depth = z * cosY - x * sinY;
    const near = depth * cosX + y * sinX;
    const perspective = 3.8 / (3.8 - near);
    return [
      across * perspective * scale,
      (y * cosX - depth * sinX) * perspective * scale,
      near,
    ] as const;
  };
}

/** A swept hit test catches fast passes between pointer samples. */
function pointerSweep(from: Cursor, to: Cursor) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.5) return;
  const reach = 21;
  return (x: number, y: number) => {
    const closest = Math.max(
      0,
      Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / (length * length)),
    );
    const awayX = x - (from.x + dx * closest);
    const awayY = y - (from.y + dy * closest);
    const distance = Math.hypot(awayX, awayY);
    if (distance >= reach) return;
    const impulse = 280 * (1 - distance / reach);
    return {
      x: impulse * (distance > 0.5 ? awayX / distance : -dy / length),
      y: impulse * (distance > 0.5 ? awayY / distance : dx / length),
    };
  };
}

interface ParticleTarget {
  target: Point3;
  orbit?: (phase: number) => Point3;
  electron?: boolean;
  dust?: boolean;
}

function seedParticles(
  width: number,
  height: number,
  scale: number,
  tracks: ReturnType<typeof coverTracks>,
) {
  // Match the CSS background tiles exactly so each point lifts from an existing grid dot.
  const grid: Cursor[] = [];
  for (let row = -Math.floor(height / (2 * spacing)); row <= height / (2 * spacing); row++) {
    for (let col = -Math.floor(width / (2 * spacing)); col <= width / (2 * spacing); col++) {
      grid.push({ x: col * spacing, y: row * spacing });
    }
  }
  const total = grid.length;
  const dustCount = Math.round(total * 0.13);
  const weight = tracks.reduce((sum, track) => sum + track.weight, 0);
  let end = 0;
  let start = 0;
  const points = tracks.flatMap((track): ParticleTarget[] => {
    end += (track.weight / weight) * (total - dustCount);
    const count = Math.round(end) - start;
    start += count;
    const speed = track.orbit;
    return Array.from({ length: count }, (_, i) => {
      const t = (i + 0.5) / count;
      return {
        target: track.point(t),
        orbit: speed ? (phase) => track.point(t + phase * speed) : undefined,
        electron: !!speed && i === Math.floor(count * 0.28),
      };
    });
  });
  // The golden angle scatters the leftover dots around the silhouette without another animation.
  for (let i = 0; i < dustCount; i++) {
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const radius = 0.87 + 0.53 * ((i * 0.737) % 1);
    const depth = 1.4 * ((i * 0.381) % 1) - 0.7;
    points.push({
      target: [Math.cos(angle) * radius, Math.sin(angle) * radius * 0.84, depth],
      dust: true,
    });
  }
  const project = projector(scale);
  const destinations = points.map((point) => {
    const [x, y] = project(point.target);
    return { point, x, y };
  });
  const range = Math.min(width, height) * 0.46;
  const diagonal = Math.hypot(width / 2, height / 2);
  return matchParticles(grid, destinations).map(({ x, y, destination }) => {
    const distance = Math.hypot(x - destination.x, y - destination.y);
    const fromCenter = Math.hypot(x, y) / diagonal;
    return {
      ...destination.point,
      x,
      y,
      delay: radialDelay * fromCenter + travelDelay * Math.min(1, distance / range),
      exitHold: exitStagger * (1 - fromCenter),
      momentum: randomMomentum(),
      pull: 0,
      startPull: null as number | null,
      scatter: null as { x: number; y: number; vx: number; vy: number } | null,
    };
  });
}

// Balance the two point clouds spatially before assigning individual dots. A few exchange passes
// then shorten any paired routes where each dot is closer to the other's destination in aggregate.
function matchParticles<T extends Cursor>(grid: Cursor[], destinations: T[]) {
  const matches: (Cursor & { destination: T })[] = [];
  const partition = (sources: Cursor[], targets: T[], axis: "x" | "y") => {
    if (sources.length === 1) {
      matches.push({ ...sources[0]!, destination: targets[0]! });
      return;
    }
    const otherAxis = axis === "x" ? "y" : "x";
    const sort = (a: Cursor, b: Cursor) => a[axis] - b[axis] || a[otherAxis] - b[otherAxis];
    sources.sort(sort);
    targets.sort(sort);
    const middle = Math.floor(sources.length / 2);
    partition(sources.slice(0, middle), targets.slice(0, middle), otherAxis);
    partition(sources.slice(middle), targets.slice(middle), otherAxis);
  };
  partition(grid, destinations, "x");
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let i = 0; i < matches.length; i++) {
      const a = matches[i]!;
      for (let j = i + 1; j < matches.length; j++) {
        const b = matches[j]!;
        const p = a.destination;
        const q = b.destination;
        if ((a.x - b.x) * (p.x - q.x) + (a.y - b.y) * (p.y - q.y) < -0.01) {
          a.destination = q;
          b.destination = p;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return matches;
}
