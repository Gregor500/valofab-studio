import React, { useEffect, useMemo, useRef, useState } from 'react';
import { fmt, IconButton } from './shared.jsx';

export function loopPoints(loop) {
  if (Array.isArray(loop)) return loop;
  return loop?.points || loop?.polygon?.points || loop?.samplePoints || [];
}
export function ringPath(points) {
  if (!points?.length) return '';
  return points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ') + 'Z';
}
export function loopPath(loop) {
  if (!loop) return '';
  if ((loop.kind === 'circle' || loop.type === 'circle') && Number.isFinite(loop.radius ?? loop.r)) {
    const c = loop.center || { x: loop.cx, y: loop.cy };
    const r = loop.radius ?? loop.r;
    return `M${c.x - r},${c.y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
  }
  return ringPath(loopPoints(loop));
}
export function partsLoops(part) {
  return part?.loops || part?.contours || part?.rings || [];
}
export function geometryBounds(loops, extra = [], padded = true) {
  const points = loops
    .flatMap(l => {
      if ((l?.kind === 'circle' || l?.type === 'circle') && Number.isFinite(l.radius ?? l.r)) {
        const c = l.center || { x: l.cx, y: l.cy };
        const r = l.radius ?? l.r;
        return [
          { x: c.x - r, y: c.y - r },
          { x: c.x + r, y: c.y + r },
        ];
      }
      return loopPoints(l);
    })
    .concat(extra)
    .filter(p => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (!points.length) return { x: -15, y: -15, width: 330, height: 180 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  if (!padded) return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  const pad = Math.max(5, Math.max(maxX - minX, maxY - minY) * 0.08);
  return { x: minX - pad, y: minY - pad, width: Math.max(1, maxX - minX) + pad * 2, height: Math.max(1, maxY - minY) + pad * 2 };
}

export default function PlanViewport({
  loops = [],
  guides = [],
  bores = [],
  points = [],
  supports = [],
  selected,
  onSelect,
  onClick,
  onDoubleClick,
  onPress,
  onMove,
  onRelease,
  onKeyDown,
  children,
  className = '',
  compact = false,
  identity,
  color = '#d5e0e5',
  label = 'Plan drawing',
  tool = 'pan',
  showDimensions = true,
  extraBounds = [],
  workArea = 'default',
}) {
  const svgRef = useRef();
  const wrapRef = useRef();
  const [aspect, setAspect] = useState(1.7);
  const area = useMemo(() => {
    const dimensions = { '2500x1250': [2500, 1250], '3000x1500': [3000, 1500] }[workArea];
    if (!dimensions) return null;
    const bounds = geometryBounds(loops, [...points, ...extraBounds], false);
    return { x: bounds.x + (bounds.width - dimensions[0]) / 2, y: bounds.y + (bounds.height - dimensions[1]) / 2, width: dimensions[0], height: dimensions[1] };
  }, [loops, points, extraBounds, workArea]);
  const fit = useMemo(() => {
    if (!area) return geometryBounds(loops, [...points, ...extraBounds]);
    const bounds = geometryBounds(loops, [...points, ...extraBounds, area, { x: area.x + area.width, y: area.y + area.height }], false);
    return { x: bounds.x - 100, y: bounds.y - 100, width: bounds.width + 200, height: bounds.height + 200 };
  }, [loops, points, extraBounds, area]);
  const [camera, setCamera] = useState(fit);
  const gesture = useRef(null);
  const reset = () => setCamera(fit);
  useEffect(() => {
    setCamera(fit);
  }, [identity, workArea]);
  useEffect(() => {
    const observer = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) setAspect(width / height);
    });
    if (wrapRef.current) observer.observe(wrapRef.current);
    return () => observer.disconnect();
  }, []);
  const view = useMemo(() => {
    const w = Math.max(camera.width, camera.height * aspect), h = w / aspect;
    return { x: camera.x - (w - camera.width) / 2, y: camera.y - (h - camera.height) / 2, width: w, height: h };
  }, [camera, aspect]);
  const scale = 600 / view.width;
  const coordinate = event => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const zoom = (factor, origin) =>
    setCamera(c => {
      const width = Math.max(fit.width / 32, Math.min(fit.width * 2, c.width * factor));
      const ratio = width / c.width;
      const p = origin || { x: c.x + c.width / 2, y: c.y + c.height / 2 };
      return { x: p.x + (c.x - p.x) * ratio, y: p.y + (c.y - p.y) * ratio, width, height: c.height * ratio };
    });
  const handlePointerDown = e => {
    if (e.button !== 0 || !e.isPrimary) return;
    const p = coordinate(e);
    gesture.current = { client: { x: e.clientX, y: e.clientY }, p, camera, tool, moved: false };
    onPress?.(p, e);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handlePointerMove = e => {
    const p = coordinate(e);
    onMove?.(p, e, !!gesture.current);
    const g = gesture.current;
    if (!g) return;
    if (Math.hypot(e.clientX - g.client.x, e.clientY - g.client.y) > 5) g.moved = true;
    if (g.tool === 'pan' && g.moved) {
      const r = svgRef.current.getBoundingClientRect();
      setCamera({ ...g.camera, x: g.camera.x - ((e.clientX - g.client.x) * view.width) / r.width, y: g.camera.y - ((e.clientY - g.client.y) * view.height) / r.height });
    }
  };
  const handlePointerUp = e => {
    const g = gesture.current;
    gesture.current = null;
    if (g && !g.moved) onClick?.(coordinate(e), e);
    onRelease?.(coordinate(e), e);
  };
  const paths = loops.map(loopPath).join(' ');
  const allBo = bores.map(b => ({ x: b.x ?? b.center?.x, y: b.y ?? b.center?.y, r: b.radius ?? b.r ?? b.diameter / 2 }));
  const actual = geometryBounds(loops, [], false);
  const sizeText = loops.length ? `${fmt(actual.width)} × ${fmt(actual.height)} mm` : 'No geometry';
  return (
    <div className={`plan-viewport ${compact ? 'compact' : ''} ${className}`}>
      <div ref={wrapRef} className="plan-surface">
        <svg
          ref={svgRef}
          viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
          role="img"
          aria-label={label}
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            gesture.current = null;
          }}
          onLostPointerCapture={() => {
            gesture.current = null;
          }}
          onDoubleClick={e => onDoubleClick?.(coordinate(e), e)}
          onWheel={e => {
            e.preventDefault();
            zoom(e.deltaY < 0 ? 1 / 1.12 : 1.12);
          }}
          onKeyDown={e => {
            if (onKeyDown?.(e)) return;
            if (e.key === '+' || e.key === '=') {
              e.preventDefault();
              zoom(0.8);
            }
            if (e.key === '-') {
              e.preventDefault();
              zoom(1.25);
            }
            if (e.key === '0' || e.key === 'Home') {
              e.preventDefault();
              reset();
            }
            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
              e.preventDefault();
              setCamera(c => ({ ...c, x: c.x + (e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0) * c.width, y: c.y + (e.key === 'ArrowUp' ? -0.1 : e.key === 'ArrowDown' ? 0.1 : 0) * c.height }));
            }
          }}>
          <defs>
            <pattern id={`dots-${label.replace(/\W/g, '')}`} width={20} height={20} patternUnits="userSpaceOnUse">
              <circle r={0.35} fill="#b9c7ce" />
            </pattern>
          </defs>
          <rect x={view.x} y={view.y} width={view.width} height={view.height} fill={`url(#dots-${label.replace(/\W/g, '')})`} className="drawing-grid" />
          {area && <rect {...area} fill="none" stroke="#9ca3af" strokeWidth={2} strokeDasharray="10 10" vectorEffect="non-scaling-stroke" aria-label={`${area.width} × ${area.height} mm reference work area`} />}
          <path d={paths} fill={color} fillRule="evenodd" stroke="#526d82" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {loops.map((loop, i) => (
            <path
              key={loop.id || i}
              d={loopPath(loop)}
              fill="transparent"
              fillRule="evenodd"
              stroke={selected === (loop.id || i) ? '#ff7547' : 'transparent'}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              style={{ cursor: onSelect ? 'pointer' : undefined }}
              onPointerDown={
                onSelect
                  ? e => {
                      e.stopPropagation();
                      onSelect(loop.id || i, e);
                    }
                  : undefined
              }
            />
          ))}
          {supports.map((line, i) => (
            <line
              key={line.id || i}
              x1={line.start?.x ?? line.a?.x ?? line.x1}
              y1={line.start?.y ?? line.a?.y ?? line.y1}
              x2={line.end?.x ?? line.b?.x ?? line.x2}
              y2={line.end?.y ?? line.b?.y ?? line.y2}
              stroke={line.trimRole === 'trimmed' ? '#d09242' : '#526d82'}
              strokeWidth={line.width || 30}
              opacity={0.32}
            />
          ))}
          {allBo.map((b, i) => (
            <circle key={i} cx={b.x} cy={b.y} r={b.r} fill="#fafbf9" stroke="#526d82" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {guides.map((g, i) => (
            <path key={g.id || i} d={g.path || (g.points ? g.points.map((p, j) => `${j ? 'L' : 'M'}${p.x},${p.y}`).join(' ') : loopPath(g))} fill="none" stroke={g.color || '#c18e43'} strokeWidth={1.2} strokeDasharray={g.dashed === false ? undefined : '5 4'} vectorEffect="non-scaling-stroke" />
          ))}
          {points.map((p, i) => (
            <g key={p.id || i} className="led-point">
              <path d={`M${p.x - (p.markSize || 5) / 2},${p.y}h${p.markSize || 5}M${p.x},${p.y - (p.markSize || 5) / 2}v${p.markSize || 5}`} fill="none" stroke="#ff7547" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          {typeof children === 'function' ? children({ view, coordinate, svgRef, scale, fit, zoom, reset }) : children}
        </svg>
        {!loops.length && <span className="empty-drawing">Import a drawing or start a Box</span>}
      </div>
      {!compact && (
        <div className="viewport-footer">
          <span className="mono">
            {label}
            {showDimensions ? ` · ${sizeText}` : ''}
          </span>
          <div className="button-group">
            <IconButton icon="minus" label={`Zoom out ${label}`} onClick={() => zoom(1.25)} />
            <IconButton icon="fit" label={`Fit ${label}`} onClick={reset} />
            <IconButton icon="plus" label={`Zoom in ${label}`} onClick={() => zoom(0.8)} />
          </div>
        </div>
      )}
    </div>
  );
}
