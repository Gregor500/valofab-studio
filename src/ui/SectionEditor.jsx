import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { resolveProfile, sectionEntities, sectionDimensions, outputOrigins, partControls, editPart, editDimension, snapMm, partMeta, dimensionMeta, recipes, compatibleLighting } from '../profile/index.js';
import { Disclosure, Button, IconButton, NumberField, Segment, SelectField, Toggle, Notice, FieldGroup, fmt, useWorkspace } from './shared.jsx';

const priorities = {
  front: ['T_f', 'g', 'd', 'w', 'h_l', 'skin', 'c_g', 'c_f', 'a', 'a_inner'],
  body: ['r', 't_m', 'H_m', 'D', 'z_g', 'L_o', 'c_n', 'z_0'],
  back: ['b', 'T_b', 'c_b', 'D'],
  retainer: ['t_s', 'h_s', 'c_s', 'c_z', 'e', 'g', 'w', 'c_g'],
  hood: ['h', 't_a', 'H_a', 'z_g', 'c_n', 'L_o'],
  ring: ['v', 't_c', 'c_p', 'overall_depth'],
  skirt: ['t_c', 'H_c', 'c_p', 'cap_body_gap'],
  trim: ['s', 'c_c', 'e_o', 'p_z', 'H_c', 'v', 'z_0'],
  wall: ['S', 'wall_plane'],
};
const defaultRefs = part => ({ u: part === 'skirt' ? 1 : 0, z: part === 'back' || part === 'ring' ? 1 : 0 });
const controlLabel = c => (c.kind === 'position' ? `${c.axis === 'u' ? 'Inward' : 'Rearward'} position` : c.axis === 'u' ? 'Width' : 'Length');
const pointsText = points => points.map(p => p.join(',')).join(' ');
const signature = intent => JSON.stringify(intent);
const number = raw => (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw.trim()) && Number.isFinite(Number(raw)) ? Number(raw) : null);

function sceneBounds(entities) {
  const points = entities.flatMap(e => [...e.points, ...e.lines.flat()]);
  return points.length ? { minU: Math.min(...points.map(p => p[0])), maxU: Math.max(...points.map(p => p[0])), minZ: Math.min(...points.map(p => p[1])), maxZ: Math.max(...points.map(p => p[1])) } : { minU: 0, maxU: 25, minZ: 0, maxZ: 80 };
}

function fitCamera(bounds, size) {
  const width = Math.max(12, bounds.maxU - bounds.minU);
  const height = Math.max(8, bounds.maxZ - bounds.minZ);
  const scale = Math.max(0.35, Math.min((size.width - 190) / width, (size.height - 195) / height, 24));
  return { scale, x: (size.width - width * scale) / 2 - bounds.minU * scale, y: 154 - bounds.minZ * scale };
}

export default function SectionEditor({ joint, onChange, expanded = false, onExpand, readonly = false }) {
  const workspace = useWorkspace();
  const viewport = useRef(null), svg = useRef(null), input = useRef(null);
  const latest = useRef({ joint, onChange });
  latest.current = { joint, onChange };
  const gridId = useId().replace(/:/g, '');
  const [size, setSize] = useState({ width: 640, height: expanded ? 660 : 520 });
  const [camera, setCamera] = useState({ x: 200, y: 100, scale: 4 });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const [selected, setSelected] = useState('front');
  const [references, setReferences] = useState({});
  const [increment, setIncrement] = useState('0.1');
  const [preview, setPreview] = useState(null);
  const [dragInfo, setDragInfo] = useState(null);
  const [error, setError] = useState('');
  const [numeric, setNumeric] = useState(null);
  const numericRef = useRef(numeric);
  numericRef.current = numeric;
  const [activeDimension, setActiveDimension] = useState(null);
  const [selectedOrigin, setSelectedOrigin] = useState(null);
  const [showOrigins, setShowOrigins] = useState(true);
  const [showAssembly, setShowAssembly] = useState(false);
  const [showDimensions, setShowDimensions] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const gesture = useRef(null);
  const shown = preview ?? joint;
  const result = useMemo(() => resolveProfile(shown), [shown]);
  const entities = useMemo(() => sectionEntities(shown, { cropMm: 25 }), [shown]);
  const dimensions = useMemo(() => sectionDimensions(shown), [shown]);
  const origins = useMemo(() => outputOrigins(shown), [shown]);
  const part = Object.hasOwn(result.section.parts, selected) ? selected : 'front';
  const refs = references[part] ?? defaultRefs(part);
  const effectiveRefs = { ...refs, u: part === 'front' || part === 'back' ? 0 : refs.u };
  const controls = useMemo(() => partControls(shown, part, effectiveRefs), [shown, part, effectiveRefs.u, effectiveRefs.z]);
  const selectedEntity = entities.find(e => e.id === part);
  const bounds = sceneBounds(entities);
  const selectedBounds = sceneBounds(selectedEntity ? [selectedEntity] : entities);
  const selectedFields = (priorities[part] || []).map(id => dimensions.find(d => d.id === id)).filter(Boolean);
  const visibleOrigins = origins.filter(o => (o.group === 'outputs' ? showOrigins : showAssembly));
  const activeOrigin = origins.find(o => o.id === selectedOrigin);
  const screen = (u, z) => ({ x: camera.x + u * camera.scale, y: camera.y + z * camera.scale });

  const cancelGesture = (message = '') => {
    const g = gesture.current;
    gesture.current = null;
    if (g?.raf) cancelAnimationFrame(g.raf);
    if (g && svg.current?.hasPointerCapture(g.pointerId)) svg.current.releasePointerCapture(g.pointerId);
    setPreview(null);
    setDragInfo(null);
    if (message) setError(message);
  };
  const clearNumeric = () => {
    numericRef.current = null;
    setNumeric(null);
    workspace?.setDraft?.('section-inline', null);
  };
  useEffect(() => {
    const observer = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) setSize({ width, height });
    });
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    cancelGesture();
    setCamera(fitCamera(sceneBounds(sectionEntities(joint, { cropMm: 25 })), size));
  }, [joint.recipe, size.width, size.height]);
  useEffect(() => {
    const g = gesture.current;
    if (g && (g.owner !== workspace?.store?.revision || g.baseKey !== signature(joint))) cancelGesture('The section changed; the active drag was cancelled.');
    const n = numericRef.current;
    if (n && (n.owner !== workspace?.store?.revision || n.baseKey !== signature(joint))) setNumeric({ ...n, error: 'The section changed. Escape restores its current value.' });
  }, [joint, workspace?.store?.revision]);
  useEffect(() => {
    const keydown = event => {
      if (event.key !== 'Escape') return;
      if (gesture.current) {
        event.preventDefault();
        cancelGesture();
      }
      if (numericRef.current) {
        event.preventDefault();
        clearNumeric();
      }
    };
    window.addEventListener('keydown', keydown);
    return () => {
      window.removeEventListener('keydown', keydown);
      if (gesture.current?.raf) cancelAnimationFrame(gesture.current.raf);
      workspace?.setDraft?.('section-inline', null);
    };
  }, []);
  useEffect(() => {
    if (!numeric) return;
    workspace?.setDraft?.('section-inline', { label: dimensionMeta[numeric.id]?.name || numeric.id, focus: () => input.current?.focus(), discard: clearNumeric });
    input.current?.focus();
    input.current?.select();
  }, [numeric?.id]);

  function commitDimension(id, value) {
    if (readonly) return { ok: false, reason: 'This section is read only.' };
    const edit = editDimension(latest.current.joint, id, value);
    if (edit.ok) {
      setError('');
      if (signature(edit.intent) !== signature(latest.current.joint)) latest.current.onChange(edit.intent, `Change ${dimensionMeta[id]?.name || id}`);
    } else setError(edit.reason);
    return edit;
  }
  function commitNumeric() {
    const current = numericRef.current;
    if (!current) return true;
    if (current.owner !== workspace?.store?.revision || current.baseKey !== signature(latest.current.joint)) {
      setNumeric({ ...current, error: 'The section changed. Escape restores its current value.' });
      return false;
    }
    const value = number(current.raw);
    if (value === null) {
      setNumeric({ ...current, error: 'Enter a complete finite measurement.' });
      input.current?.focus();
      return false;
    }
    const edit = editDimension(latest.current.joint, current.id, value);
    if (!edit.ok) {
      setNumeric({ ...current, error: edit.reason });
      input.current?.focus();
      return false;
    }
    clearNumeric();
    if (signature(edit.intent) !== current.baseKey) {
      const callback = latest.current.onChange;
      latest.current = { ...latest.current, joint: edit.intent };
      callback(edit.intent, `Change ${dimensionMeta[current.id]?.name || current.id}`);
    }
    return true;
  }
  function openDimension(dimension, x, y) {
    if (readonly || !commitNumeric()) return;
    cancelGesture();
    setActiveDimension(dimension.id);
    setError('');
    const next = { id: dimension.id, raw: dimension.value === null ? '' : String(dimension.value), baseKey: signature(latest.current.joint), owner: workspace?.store?.revision, x: Math.max(8, Math.min(size.width - 190, x - 75)), y: Math.max(8, Math.min(size.height - 110, y + 18)), error: '' };
    numericRef.current = next;
    setNumeric(next);
  }
  function selectPart(id) {
    if (!commitNumeric()) return false;
    setSelected(id);
    setSelectedOrigin(null);
    setError('');
    return true;
  }
  function beginPointer(event, id = null, control = null) {
    if (event.button !== 0 || event.isPrimary === false || gesture.current || !commitNumeric()) return;
    if (id && !selectPart(id)) return;
    if (id && readonly) return;
    event.preventDefault();
    event.stopPropagation();
    const base = latest.current.joint;
    const chosenRefs = references[id] ?? defaultRefs(id);
    const available = id ? partControls(base, id, { ...chosenRefs, u: id === 'front' || id === 'back' ? 0 : chosenRefs.u }) : [];
    if (control && (!control.enabled || control.value === null)) {
      setError(control.reason || 'Measure this value before dragging.');
      return;
    }
    gesture.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, base, baseKey: signature(base), owner: workspace?.store?.revision, camera: { ...cameraRef.current }, part: id, control, available, moved: false, candidate: null, raf: null };
    svg.current.setPointerCapture(event.pointerId);
    svg.current.focus({ preventScroll: true });
    setError('');
  }
  function updateGesture(g, point) {
    if (g !== gesture.current) return null;
    if (g.owner !== workspace?.store?.revision || g.baseKey !== signature(latest.current.joint)) {
      cancelGesture('The section changed; the drag was cancelled.');
      return null;
    }
    const dx = point.clientX - g.startX, dy = point.clientY - g.startY;
    if (!g.moved && Math.hypot(dx, dy) < 4) return null;
    g.moved = true;
    if (!g.part) {
      setCamera({ ...g.camera, x: g.camera.x + dx, y: g.camera.y + dy });
      return null;
    }
    if (!g.control) {
      const wanted = Math.abs(dx) >= Math.abs(dy) ? 'u' : 'z';
      const possible = g.available.filter(c => c.kind === 'position' && c.enabled && c.value !== null);
      g.control = possible.find(c => c.axis === wanted) || possible[0];
      if (!g.control) {
        setError('This part has no free position. Use an enabled resize handle or dimension.');
        return null;
      }
    }
    const c = g.control;
    const delta = (c.axis === 'u' ? dx : dy) / g.camera.scale;
    const multiplier = c.kind === 'size' ? (c.anchor === 1 ? -1 : c.anchor === 0.5 ? 2 : 1) : 1;
    const target = c.value + delta * multiplier;
    const value = point.altKey ? target : snapMm(target, Number(increment));
    const edited = editPart(g.base, { part: g.part, axis: c.axis, kind: c.kind, anchor: c.anchor, value });
    g.candidate = edited.ok ? edited.intent : null;
    g.failure = edited.ok ? '' : edited.reason;
    setPreview(g.candidate);
    setDragInfo({ part: g.part, control: c, value, delta, invalid: !edited.ok });
    setError(g.failure);
    return g.candidate;
  }
  function movePointer(event) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.pointerId) return;
    g.point = { clientX: event.clientX, clientY: event.clientY, altKey: event.altKey };
    if (!g.raf)
      g.raf = requestAnimationFrame(() => {
        g.raf = null;
        updateGesture(g, g.point);
      });
  }
  function finishPointer(event) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.pointerId) return;
    if (g.raf) cancelAnimationFrame(g.raf);
    updateGesture(g, { clientX: event.clientX, clientY: event.clientY, altKey: event.altKey });
    const candidate = g.candidate, current = g.owner === workspace?.store?.revision && g.baseKey === signature(latest.current.joint);
    cancelGesture();
    if (g.moved && g.part && candidate && current && signature(candidate) !== g.baseKey) latest.current.onChange(candidate, `${g.control.kind === 'size' ? 'Resize' : 'Move'} ${partMeta[g.part]?.name || g.part}`);
    else if (g.failure) setError(`${g.failure} The drag was not applied.`);
  }
  function zoomAt(clientX, clientY, factor) {
    if (gesture.current) return;
    const rect = svg.current.getBoundingClientRect();
    const px = clientX - rect.left, py = clientY - rect.top;
    setCamera(c => {
      const scale = Math.max(0.02, Math.min(300, c.scale * factor));
      return { scale, x: px - ((px - c.x) * scale) / c.scale, y: py - ((py - c.y) * scale) / c.scale };
    });
  }
  useEffect(() => {
    const node = svg.current;
    const wheel = event => {
      event.preventDefault();
      zoomAt(event.clientX, event.clientY, Math.exp(-event.deltaY * 0.0015));
    };
    node?.addEventListener('wheel', wheel, { passive: false });
    return () => node?.removeEventListener('wheel', wheel);
  }, []);
  function keyboardMove(event, focused) {
    if (readonly || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const axis = event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? 'u' : 'z';
    const control = focused ? (focused.axis === axis && focused.enabled && focused.value !== null ? focused : null) : controls.find(c => c.axis === axis && c.kind === 'position' && c.enabled && c.value !== null);
    if (!control) {
      setError('This direction is constrained. Choose a resize control or edit its dimension.');
      return;
    }
    const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const step = Number(increment) > 0 ? Number(increment) : 0.1;
    commitControl(control, snapMm(control.value + direction * step * (event.shiftKey ? 10 : 1) * (control.kind === 'size' ? (control.anchor === 1 ? -1 : control.anchor === 0.5 ? 2 : 1) : 1), step));
  }
  function commitControl(control, value) {
    const edit = editPart(latest.current.joint, { part, axis: control.axis, kind: control.kind, anchor: control.anchor, value });
    if (edit.ok) {
      setError('');
      if (signature(edit.intent) !== signature(latest.current.joint)) onChange(edit.intent, `${control.kind === 'size' ? 'Resize' : 'Move'} ${partMeta[part]?.name || part}`);
    } else setError(edit.reason);
    return edit;
  }
  function fit(detail = false) {
    cancelGesture();
    const b = sceneBounds(sectionEntities(joint, { cropMm: 25 }));
    if (detail) b.maxZ = Math.min(b.maxZ, Math.max((joint.T_f || 10) + 8, 16));
    setCamera(fitCamera(b, size));
  }
  const focusDimensions = selectedFields.slice(0, 3);
  if (activeDimension && !focusDimensions.some(d => d.id === activeDimension)) {
    const dimension = dimensions.find(d => d.id === activeDimension);
    if (dimension) focusDimensions.push(dimension);
  }
  let uIndex = 0, zIndex = 0;
  const annotations = focusDimensions
    .filter(d => d.value !== null)
    .map(d => {
      if (d.axis === 'u') {
        const y = Math.max(24, camera.y + bounds.minZ * camera.scale - 28 - uIndex++ * 44);
        const x0 = camera.x + d.start * camera.scale, x1 = camera.x + d.end * camera.scale;
        return { d, x0, x1, y0: y, y1: y, x: (x0 + x1) / 2, y: y - 10 };
      }
      const side = zIndex++ % 2 === 0 ? -1 : 1;
      const x = side < 0 ? Math.max(92, camera.x + bounds.minU * camera.scale - 27) : Math.min(size.width - 92, camera.x + bounds.maxU * camera.scale + 27);
      const y0 = camera.y + d.start * camera.scale, y1 = camera.y + d.end * camera.scale;
      return { d, x0: x, x1: x, y0, y1, x: x + side * 49, y: (y0 + y1) / 2 };
    });
  const handleInfo = controls
    .filter(c => c.enabled && c.value !== null)
    .map(c => {
      const b = selectedBounds;
      const low = c.axis === 'u' ? b.minU : b.minZ, high = c.axis === 'u' ? b.maxU : b.maxZ;
      const value = c.kind === 'position' ? c.value : c.anchor === 1 ? low : high;
      const u = c.axis === 'u' ? value : (b.minU + b.maxU) / 2;
      const z = c.axis === 'z' ? value : (b.minZ + b.maxZ) / 2;
      const origin = screen(u, z);
      return { c, origin, x: origin.x + (c.axis === 'z' ? (c.kind === 'position' ? -24 : 24) : 0), y: origin.y + (c.axis === 'u' ? (c.kind === 'position' ? 22 : -22) : 0) };
    });
  const gridSpacing = (camera.scale < 1 ? 20 : camera.scale < 3 ? 10 : 5) * camera.scale;
  const profileName = recipes.find(r => r.id === joint.recipe)?.name || joint.recipe;

  return (
    <section className={`section-editor ${expanded ? 'expanded' : ''}`} aria-label="Driving section editor">
      <div className="section-toolbar">
        <div className="section-heading">
          <span className="eyebrow">Driving section</span>
          <strong>{profileName}</strong>
        </div>
        <div className="section-view-tools">
          <IconButton icon="fit" label="Fit full section" onClick={() => fit()} />
          <Button label="Fit selected" onClick={() => setCamera(fitCamera(selectedBounds, size))} />
          {[0.8, 1.25].map(factor => (
            <Button
              key={factor}
              label={factor < 1 ? '−' : '+'}
              aria-label={factor < 1 ? 'Zoom section out' : 'Zoom section in'}
              onClick={() => {
                const r = svg.current.getBoundingClientRect();
                zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
              }}
            />
          ))}
          <Button onClick={() => fit(true)} label={'Joint detail'} />
          <IconButton icon="grid" label="Toggle section grid" active={showGrid} onClick={() => setShowGrid(v => !v)} />
          {onExpand && (
            <IconButton
              icon="expand"
              label={expanded ? 'Close expanded section' : 'Expand section'}
              onClick={() => {
                if (commitNumeric()) onExpand();
              }}
            />
          )}
        </div>
      </div>
      <div className="section-body">
        <div className="section-canvas-column">
          <div ref={viewport} className="section-viewport">
            <svg
              ref={svg}
              className="section-svg"
              width="100%"
              height="100%"
              viewBox={`0 0 ${size.width} ${size.height}`}
              tabIndex={0}
              role="application"
              aria-label="Section drawing. Select a part or dimension. Drag handles to change dimensions; drag the background to pan."
              style={{ touchAction: 'none', display: 'block' }}
              onPointerDown={e => beginPointer(e)}
              onPointerMove={movePointer}
              onPointerUp={finishPointer}
              onPointerCancel={() => cancelGesture()}
              onLostPointerCapture={() => {
                if (gesture.current) cancelGesture();
              }}
              onKeyDown={keyboardMove}>
              <defs>
                <pattern id={gridId} width={gridSpacing} height={gridSpacing} patternUnits="userSpaceOnUse" x={camera.x % gridSpacing} y={camera.y % gridSpacing}>
                  <circle cx="1" cy="1" r="0.7" fill="currentColor" opacity="0.14" />
                </pattern>
              </defs>
              {showGrid && <rect width="100%" height="100%" fill={`url(#${gridId})`} />}
              <line x1={camera.x} y1="16" x2={camera.x} y2={size.height - 18} stroke="#cc8577" strokeWidth="1" strokeDasharray="5 5" opacity="0.65" pointerEvents="none" />
              <line x1="20" y1={camera.y} x2={size.width - 20} y2={camera.y} stroke="#8795a0" strokeWidth="1" strokeDasharray="5 5" opacity="0.45" pointerEvents="none" />
              <text x={camera.x + 5} y={size.height - 12} fill="#b77f70" fontSize="10" pointerEvents="none">
                F = C(0) · fixed front cut
              </text>
              <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}>
                {entities.map(entity => (
                  <g key={entity.id} className={`section-part ${part === entity.id ? 'selected' : ''}`} onPointerDown={e => beginPointer(e, entity.id)}>
                    {entity.points.length > 0 && (
                      <>
                        <polygon points={pointsText(entity.points)} fill={entity.color} fillOpacity={part === entity.id ? 0.7 : 0.37} stroke={part === entity.id ? '#e4f3ef' : entity.color} strokeWidth={part === entity.id ? 2 : 1.2} vectorEffect="non-scaling-stroke" />
                        <polygon points={pointsText(entity.points)} fill="transparent" stroke="transparent" strokeWidth="16" vectorEffect="non-scaling-stroke">
                          <title>{entity.name} · select and drag a free axis</title>
                        </polygon>
                      </>
                    )}
                    {entity.lines.map((line, i) => (
                      <g key={i}>
                        <polyline points={pointsText(line)} fill="none" stroke={entity.color} strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
                        <polyline points={pointsText(line)} fill="none" stroke="transparent" strokeWidth="20" vectorEffect="non-scaling-stroke" />
                      </g>
                    ))}
                  </g>
                ))}
                {visibleOrigins
                  .filter(o => o.offset !== null && (o.id === selectedOrigin || o.part === part))
                  .map(origin => {
                    const owner = entities.find(e => e.id === origin.part), ob = owner ? sceneBounds([owner]) : bounds;
                    return (
                      <line
                        key={origin.id}
                        x1={origin.offset}
                        x2={origin.offset}
                        y1={ob.minZ}
                        y2={ob.maxZ}
                        stroke={origin.id === selectedOrigin ? '#e5c980' : '#f5ead1'}
                        strokeWidth={origin.id === selectedOrigin ? 3 : 1.4}
                        strokeDasharray={origin.kind === 'centre' ? '4 3' : undefined}
                        vectorEffect="non-scaling-stroke"
                        pointerEvents="none"
                      />
                    );
                  })}
                {dragInfo?.invalid &&
                  (() => {
                    const entity = entities.find(e => e.id === dragInfo.part);
                    const du = dragInfo.control.axis === 'u' ? dragInfo.delta : 0, dz = dragInfo.control.axis === 'z' ? dragInfo.delta : 0;
                    return entity?.points.length ? <polygon points={pointsText(entity.points)} transform={`translate(${du} ${dz})`} fill="#df756d" fillOpacity="0.15" stroke="#e98d7e" strokeWidth="2" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" pointerEvents="none" /> : null;
                  })()}
              </g>
              {showDimensions &&
                annotations.map(a => (
                  <g key={a.d.id} className={`section-dimension ${a.d.driving ? 'driving' : 'following'}`} onPointerDown={e => e.stopPropagation()}>
                    {[a.d.from, a.d.to].map((surface, i) => {
                      const owner = entities.find(entity => entity.surfaces.includes(surface));
                      if (!owner || owner.unresolved) return null;
                      const b = sceneBounds([owner]);
                      const from = a.d.axis === 'u' ? screen(i ? a.d.end : a.d.start, b.minZ) : screen(b.minU, i ? a.d.end : a.d.start);
                      return <line key={surface} x1={from.x} y1={from.y} x2={i ? a.x1 : a.x0} y2={i ? a.y1 : a.y0} stroke="#718b84" strokeWidth="0.7" strokeDasharray="2 3" opacity="0.7" pointerEvents="none" />;
                    })}
                    <line x1={a.x0} y1={a.y0} x2={a.x1} y2={a.y1} stroke={a.d.driving ? '#bbd7d0' : '#84949b'} strokeWidth="1" />
                    {[
                      { x: a.x0, y: a.y0 },
                      { x: a.x1, y: a.y1 },
                    ].map((p, i) => (
                      <line key={i} x1={p.x - 3} y1={p.y + 3} x2={p.x + 3} y2={p.y - 3} stroke="#bacacb" strokeWidth="1" />
                    ))}
                    <g
                      transform={`translate(${a.x} ${a.y})`}
                      role="button"
                      tabIndex={0}
                      aria-label={`Edit ${a.d.name}: ${fmt(a.d.value)} millimetres`}
                      onClick={() => openDimension(a.d, a.x, a.y)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openDimension(a.d, a.x, a.y);
                        }
                      }}>
                      <rect x="-42" y="-12" width="84" height="25" rx="5" fill="#263536" fillOpacity="0.94" stroke={activeDimension === a.d.id ? '#a8d7c8' : '#50615f'} />
                      <rect x="-48" y="-22" width="96" height="44" fill="transparent" />
                      <text x="0" y="4" textAnchor="middle" fill={a.d.driving ? '#f0f3e7' : '#a9bcb7'} fontSize="10.5">
                        {a.d.id} {fmt(a.d.value)}
                      </text>
                    </g>
                  </g>
                ))}
              {!readonly &&
                handleInfo.map(({ c, origin, x, y }) => (
                  <g
                    key={c.axis + c.kind}
                    className="section-handle"
                    role="button"
                    tabIndex={0}
                    aria-label={`${c.kind === 'size' ? 'Resize' : 'Move'} ${partMeta[part]?.name} ${c.axis === 'u' ? 'horizontally' : 'vertically'}`}
                    onPointerDown={e => beginPointer(e, part, c)}
                    onKeyDown={e => {
                      keyboardMove(e, c);
                      if (e.key === 'Enter') {
                        const field = viewport.current.parentElement.parentElement.querySelector(`[aria-label="${controlLabel(c)}"]`);
                        field?.focus();
                      }
                    }}>
                    <line x1={origin.x} y1={origin.y} x2={x} y2={y} stroke="#aecbc2" strokeWidth="1" strokeDasharray="2 3" pointerEvents="none" />
                    <circle cx={x} cy={y} r="22" fill="transparent" />
                    <circle cx={x} cy={y} r={c.kind === 'size' ? 5 : 6} fill={c.kind === 'size' ? '#e8ede1' : '#80bca8'} stroke="#203b32" strokeWidth="1.5" />
                    <path d={c.axis === 'u' ? `M${x - 3} ${y}h6` : `M${x} ${y - 3}v6`} stroke="#25473b" strokeWidth="1.2" pointerEvents="none" />
                    <title>
                      {controlLabel(c)} · {fmt(c.value)} mm
                    </title>
                  </g>
                ))}
              {entities.filter(e => e.unresolved).length > 0 && (
                <text x="20" y="30" fontSize="12" fill="#d7be82">
                  Unmeasured parts stay symbolic. Enter their dimensions to resolve.
                </text>
              )}
            </svg>
            <div className="section-scale-badge">
              1:1 axes · mm <span>{Math.round(camera.scale * 100)}%</span>
            </div>
            {numeric && (
              <form
                className="section-inline-edit"
                style={{ position: 'absolute', left: numeric.x, top: numeric.y, zIndex: 5 }}
                onSubmit={event => {
                  event.preventDefault();
                  commitNumeric();
                }}
                onPointerDown={e => e.stopPropagation()}>
                <label>
                  {dimensionMeta[numeric.id]?.name || numeric.id}
                  <span className="number-input">
                    <input
                      ref={input}
                      aria-label={`Section ${numeric.id}`}
                      inputMode="decimal"
                      value={numeric.raw}
                      onChange={event => {
                        const next = { ...numericRef.current, raw: event.target.value, error: '' };
                        numericRef.current = next;
                        setNumeric(next);
                      }}
                    />
                    <span className="unit">mm</span>
                  </span>
                </label>
                {numeric.error && (
                  <p className="field-error" role="alert">
                    {numeric.error}
                  </p>
                )}
                <div className="button-row">
                  <Button type="submit" icon="check" label={'Set'} />
                  <IconButton type="button" icon="close" label="Cancel dimension" onClick={clearNumeric} />
                </div>
              </form>
            )}
          </div>
          <div className="section-status" aria-live="polite">
            <span>{dragInfo ? `${controlLabel(dragInfo.control)} ${fmt(dragInfo.value, 3)} mm${dragInfo.invalid ? ' · invalid' : ' · release to set'}` : `${partMeta[part]?.name || part} · drag handles or click a dimension`}</span>
            <span className="section-hint">Scroll to zoom · background to pan · Alt ignores snap</span>
          </div>
          {error && <Notice tone="error" label={error} />}
          {result.issues.length > 0 && <Notice tone={result.status === 'invalid' ? 'error' : 'warning'} label={result.issues.map(i => `${i.field}: ${i.rule}`).join(' · ')} />}
        </div>
        <aside className="section-inspector">
          {compatibleLighting(joint.recipe) && (
            <SelectField
              label="Joint lighting"
              value={joint.lighting || 'front'}
              disabled={readonly}
              options={[
                { value: 'front', label: 'Front' },
                { value: 'FRONT_PLUS_HALO', label: 'Front + halo' },
              ]}
              onChange={value => {
                if (!commitNumeric() || (workspace?.guard && !workspace.guard())) return;
                cancelGesture();
                const { lighting, S, ...base } = joint;
                onChange(value === 'front' ? base : { ...base, lighting: value, S: 20 }, 'Change joint lighting');
              }}
            />
          )}
          <FieldGroup title="Selected part">
            <select aria-label="Selected section part" value={part} onChange={e => selectPart(e.target.value)}>
              {Object.keys(result.section.parts).map(id => (
                <option key={id} value={id}>
                  {partMeta[id]?.name || id}
                </option>
              ))}
            </select>
            <div className="section-part-legend">
              {Object.keys(result.section.parts).map(id => (
                <button key={id} title={partMeta[id]?.name} aria-label={`Select ${partMeta[id]?.name}`} className={id === part ? 'active' : ''} onClick={() => selectPart(id)}>
                  <span style={{ background: partMeta[id]?.color }} />
                  {partMeta[id]?.name}
                </button>
              ))}
            </div>
          </FieldGroup>
          <FieldGroup title="Held reference" detail="Resizing keeps the chosen reference fixed.">
            {['u', 'z'].map(axis => (
              <React.Fragment key={axis}>
                <span className="field-label">{axis === 'u' ? 'Across section' : 'Along depth'}</span>
                <Segment
                  label={axis === 'u' ? 'Radial held reference' : 'Axial held reference'}
                  value={effectiveRefs[axis]}
                  options={(axis === 'u' ? ['Left', 'Centre', 'Right'] : ['Top', 'Centre', 'Bottom']).map((label, index) => ({ value: index / 2, label }))}
                  onChange={value => {
                    if (commitNumeric()) {
                      cancelGesture();
                      setReferences(v => ({ ...v, [part]: { ...refs, [axis]: value } }));
                    }
                  }}
                />
              </React.Fragment>
            ))}
            {controls.map(c => (
              <NumberField
                key={part + c.axis + c.kind + c.anchor}
                fieldKey={`section-${part}-${c.axis}-${c.kind}`}
                label={controlLabel(c)}
                value={c.value}
                disabled={readonly || !c.enabled}
                title={c.reason || `${c.kind === 'size' ? 'Resizes while holding' : 'Moves'} the selected reference.`}
                onCommit={value => commitControl(c, value)}
              />
            ))}
            <span className="field-label">Snap</span>
            <Segment label="Section snap" value={increment} options={['0.1', '0.5', '1', '5']} onChange={setIncrement} />
            <label className="number-field">
              <span className="field-label">Custom snap · 0 disables snapping</span>
              <input aria-label="Custom section snap" inputMode="decimal" value={increment} onChange={e => setIncrement(e.target.value)} />
            </label>
          </FieldGroup>
          <FieldGroup title="Driving dimensions" detail="Every dependent output uses this section.">
            {selectedFields.map(d => (
              <div key={d.id} className={`section-dimension-field ${d.driving ? 'driving' : 'following'}`}>
                <NumberField fieldKey={`joint-${joint.recipe}-${d.id}`} label={`${d.id} · ${d.name}`} value={d.value} title={d.description} disabled={readonly || !d.editable} onCommit={value => commitDimension(d.id, value)} />
                <span className="dimension-relation">
                  {d.driving ? 'Driving' : 'Following'}
                  {d.driverGroup ? ` · ${d.driverGroup}` : ''}
                  {d.driverGroup && !d.driving && d.value !== null && <Button disabled={readonly} label={`Hold ${d.id}`} onClick={() => commitDimension(d.id, d.value)} />}
                </span>
              </div>
            ))}
          </FieldGroup>
          <Disclosure className="section-output-details" open title="Output line origins">
            <Toggle checked={showOrigins} onChange={setShowOrigins} label={'Sheet and machining lines'} />
            <Toggle checked={showAssembly} onChange={setShowAssembly} label={'Assembly references'} />
            <div className="origin-list">
              {visibleOrigins.map(origin => (
                <button
                  key={origin.id}
                  className={`origin-row ${selectedOrigin === origin.id ? 'active' : ''}`}
                  onClick={() => {
                    if (commitNumeric()) {
                      setSelectedOrigin(origin.id);
                      setSelected(origin.part);
                    }
                  }}>
                  <span className="origin-code">{origin.code}</span>
                  <span>
                    {origin.label}
                    <small>{fmt(origin.offset)} mm</small>
                  </span>
                </button>
              ))}
            </div>
            {activeOrigin && (
              <div className="origin-description">
                <strong>
                  {activeOrigin.code} · {activeOrigin.source}
                </strong>
                <code>{activeOrigin.formula}</code>
                <p>{activeOrigin.meaning}</p>
              </div>
            )}
          </Disclosure>
          <Toggle checked={showDimensions} onChange={setShowDimensions} label={'Show dimensions'} />
          <p className="muted small">Front and back continue into the outline. Their drawn right edges are view crops.</p>
        </aside>
      </div>
    </section>
  );
}
