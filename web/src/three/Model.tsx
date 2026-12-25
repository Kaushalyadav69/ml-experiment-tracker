import { useEffect, useRef } from 'react';
import { show, type Kind, type Look } from './objects';

/** A small 3D object. It is only decoration: the words beside it say the same thing. */
export default function Model({ kind, color, count, gold, className = '' }: { kind: Kind; className?: string } & Look) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { try { return show(canvas.current!, kind, { color, count, gold }); } catch { /* no WebGL: leave the space empty */ } }, [kind, color, count, gold]);
  return <canvas ref={canvas} className={`model ${className}`} aria-hidden="true" />;
}
