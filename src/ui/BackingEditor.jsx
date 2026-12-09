import React, { useEffect, useMemo, useRef, useState } from 'react';
import PlanViewport, { loopPoints, partsLoops } from './PlanViewport.jsx';
import { buildGeometry, buildGeometryExact } from '../geometry/index.js';
import { dragFrameLines, editFrameEndpointWithAttachments, moveFrameLineWithAttachments, resolveFrameSnap } from '../geometry/frame.js';
import { useWorkspace, Modal, Button, IconButton, NumberField, Fields, SelectField, Toggle, Segment, Notice, FieldGroup, clone, uid, fmt } from './shared.jsx';

const nearestBoundary = (parts, point) => {
  let best = null;
  for (const part of parts) {
    const ring = part.rings?.[0] || loopPoints(partsLoops(part)[0]);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      const x = a.x + t * dx, y = a.y + t * dy, d = Math.hypot(point.x - x, point.y - y);
      if (!best || d < best.distance) best = { x, y, distance: d, partId: part.componentId || part.id };
    }
  }
  return best;
};

export default function BackingEditor({ onClose, initialTab = 'supports' }) {
  const { project, editor, store, commitEditor, toast, guard } = useWorkspace();
  const baseRevision = useRef(store.revision);
  const [stage, setStage] = useState(() => clone(editor));
  const [tab, setTab] = useState(initialTab);
  const [tool, setTool] = useState('select');
  const [selected, setSelected] = useState(null);
  const [first, setFirst] = useState(null);
  const [hover, setHover] = useState(null);
  const [ortho, setOrtho] = useState(true);
  const [near, setNear] = useState(true);
  const [increment, setIncrement] = useState(false);
  const [snap, setSnap] = useState(10);
  const [diameter, setDiameter] = useState(null);
  const [clearance, setClearance] = useState(null);
  const [notchDiameter, setNotchDiameter] = useState(stage.backingDrainage?.circularDiameterMm || 6);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [localHistory, setLocalHistory] = useState([]);
  const drag = useRef();
  const abort = useRef();
  useEffect(() => () => abort.current?.abort(), []);
  const stagedProject = useMemo(() => ({ ...project, editors: { ...project.editors, [project.activeMode]: stage } }), [project, stage]);
  const model = useMemo(() => {
    try {
      return buildGeometry(stagedProject);
    } catch {
      return { parts: {}, issues: [] };
    }
  }, [stagedProject]);
  const parts = model.parts?.backing || [];
  const loops = parts.flatMap(partsLoops);
  const lines = stage.manualRearFrameLines || [];
  const holes = stage.backingEntries?.holes || [];
  const notches = stage.backingDrainage?.cutouts || [];
  const dirty = JSON.stringify(stage) !== JSON.stringify(editor);
  const update = fn => {
    setLocalHistory(h => [...h.slice(-39), clone(stage)]);
    setStage(s => {
      const d = clone(s);
      fn(d);
      return d;
    });
    setError('');
  };
  const apply = async () => {
    if (!guard()) return;
    if (store.revision !== baseRevision.current) {
      setError('The job changed. Close this edit and reopen the current backing.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      abort.current = new AbortController();
      const check = await buildGeometryExact(stagedProject, { signal: abort.current.signal });
      const issues = (check.issues || []).filter(i => i.severity === 'error' && !/joint|qualification/i.test(i.message || i.reason || String(i)));
      if (issues.length) throw new Error(issues.map(i => i.message || i.reason || String(i)).join(' '));
      if (store.revision !== baseRevision.current) throw new Error('The job changed during preparation. The staged edit was retained.');
      const result = commitEditor(
        'Edit backing and supports',
        e => {
          for (const key of ['manualRearFrameLines', 'backingEntries', 'backingDrainage', 'rearFrameProfileWidth', 'rearFrameHoleSpacing', 'rearFrameEdgeClearance']) e[key] = clone(stage[key]);
        },
        { acceptedBacking: { mode: project.activeMode, entries: check.entryModel?.confirmed ? check.entryModel.digest : null, drainage: check.drainageModel?.confirmed ? check.drainageModel.digest : null } },
      );
      if (result?.ok === false) throw new Error(result.reason);
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const snapOptions = { ortho, near, increment: increment ? snap : 0 };
  const snapPoint = (p, alt = false) => (alt ? p : resolveFrameSnap(lines, p, first, snapOptions).point);
  const click = (p, event) => {
    if (tool !== 'add' || busy) return;
    if (tab === 'supports') {
      const point = snapPoint(p, event.altKey);
      if (!first) {
        setFirst(point);
        return;
      }
      if (Math.hypot(point.x - first.x, point.y - first.y) < 0.1) return;
      update(e => {
        e.manualRearFrameLines.push({ start: first, end: point, trimRole: 'through' });
      });
      setFirst(null);
      setSelected(lines.length);
    } else if (tab === 'cable') {
      if (!(diameter > 0) || !(clearance >= 0)) {
        setError('Enter the new hole diameter and required edge clearance first.');
        return;
      }
      const owner = nearestBoundary(parts, p);
      if (!owner) {
        setError('No current backing material is available.');
        return;
      }
      const hole = { id: uid('entry'), componentId: owner.partId, x: p.x, y: p.y, diameterMm: diameter, clearanceMm: clearance, installationDiameterMm: null, installationUnknown: true, confirmationDigest: null };
      update(e => {
        e.backingEntries.enabled = true;
        e.backingEntries.holes.push(hole);
      });
      setSelected(hole.id);
    } else {
      const anchor = nearestBoundary(parts, p);
      if (!anchor) return;
      const notch = { id: uid('drain'), preDrainageComponentId: anchor.partId, x: anchor.x, y: anchor.y, angleDeg: null, widthMm: null, depthMm: null, shape: 'circular-edge-notch', confirmationDigest: null };
      update(e => {
        e.backingDrainage.enabled = true;
        e.backingDrainage.circularDiameterMm = notchDiameter;
        e.backingDrainage.cutouts.push(notch);
      });
      setSelected(notch.id);
    }
  };
  const remove = () =>
    update(e => {
      if (tab === 'supports') e.manualRearFrameLines.splice(selected, 1);
      if (tab === 'cable') e.backingEntries.holes = e.backingEntries.holes.filter(h => h.id !== selected);
      if (tab === 'drainage') e.backingDrainage.cutouts = e.backingDrainage.cutouts.filter(h => h.id !== selected);
      setSelected(null);
    });
  const selectedLine = tab === 'supports' && Number.isInteger(selected) ? lines[selected] : null;
  const selectedHole = tab === 'cable' ? holes.find(h => h.id === selected) : notches.find(h => h.id === selected);
  const patchLine = (key, value) =>
    update(e => {
      if (key === 'start' || key === 'end') e.manualRearFrameLines = editFrameEndpointWithAttachments(e.manualRearFrameLines, selected, key, value);
      else e.manualRearFrameLines[selected][key] = value;
    });
  const patchHole = (key, value) =>
    update(e => {
      const h = (tab === 'cable' ? e.backingEntries.holes : e.backingDrainage.cutouts).find(h => h.id === selected);
      if (h) {
        h[key] = value;
        h.confirmationDigest = null;
        if (key === 'installationDiameterMm') h.installationUnknown = value == null;
      }
    });
  const confirmFeature = async kind => {
    if (!guard()) return;
    setBusy(true);
    setError('');
    abort.current = new AbortController();
    try {
      const exact = await buildGeometryExact(stagedProject, { signal: abort.current.signal });
      const check = kind === 'cable' ? exact.entryModel : exact.drainageModel;
      if (!check?.digest) throw Error('Repair the current geometry before confirming this feature.');
      if (check.issues?.length) throw Error(check.issues.map(i => (typeof i === 'string' ? i : i.code?.replaceAll('-', ' ') || i.message)).join('; '));
      if (store.revision !== baseRevision.current) throw Error('The job changed before confirmation. Close this edit and reopen the current backing.');
      update(e => {
        const collection = kind === 'cable' ? e.backingEntries.holes : e.backingDrainage.cutouts;
        collection.forEach(f => {
          f.confirmationDigest = check.digest;
        });
      });
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message);
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };
  const cancel = () => {
    if (busy) abort.current?.abort();
    if (first) {
      setFirst(null);
      return;
    }
    if (!dirty || confirm('Discard the staged backing edits?')) onClose();
  };
  const cancelDrag = () => {
    if (drag.current) setStage(drag.current.stage);
    drag.current = null;
  };
  const endDrag = () => {
    const current = drag.current;
    if (current?.latest && JSON.stringify(current.latest) !== JSON.stringify(current.stage)) setLocalHistory(h => [...h.slice(-39), current.stage]);
    drag.current = null;
  };
  const moveDrag = event => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (!current.active && Math.hypot(event.clientX - current.clientX, event.clientY - current.clientY) < 4) return;
    current.active = true;
    const next = clone(current.stage), position = new DOMPoint(event.clientX, event.clientY).matrixTransform(current.inverse), p = { x: position.x, y: position.y };
    if (current.kind !== 'hole') next.manualRearFrameLines = dragFrameLines(current.stage.manualRearFrameLines, current.key, current.endpoint, current.point, p, current.detachEndpoint, snapOptions);
    else {
      const position = current.type === 'drainage' ? nearestBoundary(parts, p) : p;
      if (!position) return;
      const hole = (current.type === 'cable' ? next.backingEntries.holes : next.backingDrainage.cutouts).find(h => h.id === current.key);
      hole.x = position.x;
      hole.y = position.y;
      hole.confirmationDigest = null;
    }
    current.latest = next;
    setStage(next);
  };
  const dragHandlers = (identity, coordinate) => ({
    onPointerDown: event => {
      if (busy || event.button !== 0 || !event.isPrimary || tool !== 'select' || (identity.kind === 'hole' && identity.type !== tab)) return;
      event.stopPropagation();
      const svg = event.currentTarget.closest('svg'), inverse = svg.getScreenCTM().inverse();
      svg.focus();
      setSelected(identity.key);
      drag.current = { ...identity, stage: clone(stage), point: coordinate(event), inverse, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, detachEndpoint: identity.kind === 'endpoint' && event.altKey };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: event => moveDrag(event),
    onPointerUp: event => {
      if (drag.current?.pointerId !== event.pointerId) return;
      event.stopPropagation();
      moveDrag(event);
      endDrag();
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    },
    onPointerCancel: cancelDrag,
    onLostPointerCapture: cancelDrag,
  });
  const keyboard = e => {
    if (busy) return false;
    if (e.key === 'Escape' && (drag.current || first)) {
      e.preventDefault();
      e.stopPropagation();
      cancelDrag();
      setFirst(null);
      return true;
    }
    if (e.key === 'Tab') {
      const roster = tab === 'supports' ? lines.map((_, i) => i) : (tab === 'cable' ? holes : notches).map(h => h.id);
      if (!roster.length) return false;
      e.preventDefault();
      const i = roster.indexOf(selected);
      setSelected(roster[(i + (e.shiftKey ? -1 : 1) + roster.length) % roster.length]);
      return true;
    }
    if (selected == null) return false;
    if (['Delete', 'Backspace'].includes(e.key)) {
      e.preventDefault();
      remove();
      return true;
    }
    if (!e.key.startsWith('Arrow')) return false;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1, dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    if (selectedLine)
      update(s => {
        const line = s.manualRearFrameLines[selected];
        s.manualRearFrameLines = moveFrameLineWithAttachments(s.manualRearFrameLines, selected, { ...line, start: { x: line.start.x + dx, y: line.start.y + dy }, end: { x: line.end.x + dx, y: line.end.y + dy } });
      });
    else if (selectedHole)
      update(s => {
        const h = (tab === 'cable' ? s.backingEntries.holes : s.backingDrainage.cutouts).find(h => h.id === selected);
        h.x += dx;
        h.y += dy;
        h.confirmationDigest = null;
      });
    return true;
  };
  return (
    <Modal
      title="Backing & rear supports"
      onClose={cancel}
      wide
      footer={
        <>
          <span className="muted">{dirty ? 'Staged changes · one Undo on Apply' : 'Current committed backing'}</span>
          <Button onClick={cancel} label={'Cancel'} />
          <Button variant="primary" disabled={busy || !dirty} onClick={apply} label={busy ? 'Checking geometry…' : 'Apply backing edits'} />
        </>
      }>
      <div className="editor-toolbar" inert={busy ? '' : undefined}>
        <Segment
          label="Backing tool"
          options={[
            { value: 'supports', label: 'Rear supports' },
            { value: 'cable', label: 'Cable holes' },
            { value: 'drainage', label: 'Drainage notches' },
          ]}
          value={tab}
          onChange={v => {
            setTab(v);
            setSelected(null);
            setFirst(null);
            setTool('select');
          }}
        />
        <div className="button-group">
          <Button
            icon="cursor"
            active={tool === 'select'}
            onClick={() => {
              setTool('select');
              setFirst(null);
            }}
            label={'Edit / drag'}
          />
          <Button icon="plus" active={tool === 'add'} onClick={() => setTool('add')} label={tab === 'supports' ? 'New centreline' : 'Add'} />
          <IconButton
            icon="undo"
            label="Undo backing edit"
            disabled={!localHistory.length}
            onClick={() => {
              setStage(localHistory.at(-1));
              setLocalHistory(h => h.slice(0, -1));
            }}
          />
          <IconButton icon="trash" label="Delete selected" disabled={selected == null} onClick={remove} />
        </div>
      </div>
      {error && <Notice tone="error" label={error} />}
      <div className="drawing-editor-layout" inert={busy ? '' : undefined}>
        <PlanViewport loops={loops} bores={parts.flatMap(p => p.bores || [])} label="Backing · inner face" identity={project.id + '-backing-stage'} tool={tool === 'add' ? 'add' : 'pan'} onClick={click} onMove={(p, e) => setHover(snapPoint(p, e.altKey))} onKeyDown={keyboard}>
          {({ coordinate, view }) => (
            <>
              {lines.map((line, index) => (
                <g key={index} data-frame-member={index} {...dragHandlers({ kind: 'member', key: index }, coordinate)}>
                  <path d={`M${line.start.x},${line.start.y}L${line.end.x},${line.end.y}`} stroke={line.trimRole === 'trimmed' ? '#cf994e' : '#526d82'} strokeWidth={stage.rearFrameProfileWidth || 30} opacity={selected === index ? 0.6 : 0.3} />
                  <path d={`M${line.start.x},${line.start.y}L${line.end.x},${line.end.y}`} stroke={selected === index ? '#ff7547' : '#526d82'} strokeWidth={1} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
                  {['start', 'end'].map(endpoint => (
                    <rect
                      key={endpoint}
                      data-frame-endpoint={`${index}-${endpoint}`}
                      x={line[endpoint].x - view.width / 140}
                      y={line[endpoint].y - view.width / 140}
                      width={view.width / 70}
                      height={view.width / 70}
                      fill={selected === index ? '#ff7547' : '#fafbf9'}
                      stroke="#526d82"
                      vectorEffect="non-scaling-stroke"
                      {...dragHandlers({ kind: 'endpoint', key: index, endpoint }, coordinate)}
                    />
                  ))}
                </g>
              ))}
              {first && hover && <path d={`M${first.x},${first.y}L${hover.x},${hover.y}`} stroke="#ff7547" strokeWidth={1.5} strokeDasharray="6 3" vectorEffect="non-scaling-stroke" />}
              {[...holes.map(h => ({ ...h, radius: h.diameterMm / 2, type: 'cable' })), ...notches.map(h => ({ ...h, radius: (stage.backingDrainage.circularDiameterMm || notchDiameter) / 2, type: 'drainage' }))].map(h => (
                <g key={h.id} {...dragHandlers({ kind: 'hole', key: h.id, type: h.type }, coordinate)}>
                  <circle cx={h.x} cy={h.y} r={Math.max(h.radius, view.width / 100)} fill="transparent" />
                  {h.shape === 'rectangular-edge-notch' ? (
                    <rect x={-h.widthMm / 2} y={0} width={h.widthMm} height={h.depthMm} transform={`translate(${h.x},${h.y}) rotate(${h.angleDeg})`} fill="#ff754720" stroke="#b47737" vectorEffect="non-scaling-stroke" />
                  ) : (
                    <circle cx={h.x} cy={h.y} r={h.radius} fill={h.type === 'cable' ? '#fafbf9' : '#ff754720'} stroke={selected === h.id ? '#ff7547' : '#b47737'} strokeWidth={1.5} strokeDasharray={h.type === 'drainage' ? '4 3' : undefined} vectorEffect="non-scaling-stroke" />
                  )}
                  <path d={`M${h.x - 2},${h.y}h4M${h.x},${h.y - 2}v4`} stroke="#ff7547" vectorEffect="non-scaling-stroke" />
                </g>
              ))}
            </>
          )}
        </PlanViewport>
        <aside className="editor-inspector">
          {tab === 'supports' && (
            <>
              <FieldGroup title="Construction">
                <Toggle checked={ortho} onChange={setOrtho} label={'Ortho'} />
                <Toggle checked={near} onChange={setNear} label={'Snap near points & members'} />
                <Toggle checked={increment} onChange={setIncrement} label={'Increment'} />
                {increment && <NumberField label="Increment" value={snap} min={0.01} onCommit={setSnap} />}
                <Fields
                  values={stage}
                  fields={['rearFrameProfileWidth', { key: 'rearFrameHoleSpacing', label: 'Mount-hole spacing', min: 1 }]}
                  onChange={(key, value) =>
                    update(e => {
                      e[key] = value;
                    })
                  }
                />
              </FieldGroup>
              {selectedLine && (
                <FieldGroup title={`Member ${selected + 1}`}>
                  <SelectField
                    label="Crossing role"
                    value={selectedLine.trimRole || 'through'}
                    options={[
                      { value: 'through', label: 'Through' },
                      { value: 'trimmed', label: 'Trimmed' },
                    ]}
                    onChange={v => patchLine('trimRole', v)}
                  />
                  <div className="field-grid">{['start', 'end'].flatMap(end => ['x', 'y'].map(axis => <NumberField key={end + axis} label={`${end} ${axis.toUpperCase()}`} value={selectedLine[end][axis]} onCommit={v => patchLine(end, { ...selectedLine[end], [axis]: v })} />))}</div>
                  <div className="data-row">
                    <span>Length</span>
                    <strong className="mono">{fmt(Math.hypot(selectedLine.end.x - selectedLine.start.x, selectedLine.end.y - selectedLine.start.y))} mm</strong>
                  </div>
                </FieldGroup>
              )}
              <p className="small muted">Connected endpoints follow member edits. Hold Alt when starting an endpoint drag to detach it. At a crossing, choose one Through member and one Trimmed member.</p>
              {lines.length > 0 && (
                <Button
                  icon="trash"
                  onClick={() =>
                    update(e => {
                      e.manualRearFrameLines = [];
                      setSelected(null);
                    })
                  }
                  label={'Clear frame'}
                />
              )}
            </>
          )}
          {tab === 'cable' && (
            <FieldGroup title="New cable hole">
              <NumberField label="Diameter" value={diameter} min={0.01} nullable onCommit={setDiameter} />
              <NumberField label="Required edge clearance" value={clearance} min={0} nullable onCommit={setClearance} />
              <p className="small muted">Set both values, then Add and choose a position.</p>
              {holes.length > 0 && <Button onClick={() => confirmFeature('cable')} label={'Confirm entries · INNER face UP'} />}
              {holes.length > 0 && (
                <Button
                  disabled={!(diameter > 0)}
                  onClick={() =>
                    update(e => {
                      e.backingEntries.holes.forEach(h => {
                        h.diameterMm = diameter;
                        h.confirmationDigest = null;
                      });
                    })
                  }
                  label={'Resize all holes'}
                />
              )}
            </FieldGroup>
          )}
          {tab === 'drainage' && (
            <FieldGroup title="Circular drainage notch">
              <NumberField
                label="Cutter diameter"
                value={notchDiameter}
                min={0.01}
                onCommit={v => {
                  setNotchDiameter(v);
                  update(e => {
                    e.backingDrainage.circularDiameterMm = v;
                  });
                }}
              />
              <NumberField
                label="Installation down"
                value={stage.backingDrainage.installationDownDeg}
                nullable
                unit="°"
                onCommit={v =>
                  update(e => {
                    e.backingDrainage.installationDownDeg = v;
                  })
                }
              />
              <p className="small muted">Add places the cutter on the nearest outer edge. Confirm the installed low point in your drawing.</p>
              {notches.length > 0 && <Button onClick={() => confirmFeature('drainage')} label={'Confirm installed low point'} />}
            </FieldGroup>
          )}
          {selectedHole && (
            <FieldGroup title={tab === 'cable' ? 'Selected cable hole' : 'Selected drainage notch'}>
              <Fields values={selectedHole} fields={['x', 'y', ...(tab === 'cable' ? ['diameterMm', 'clearanceMm', 'installationDiameterMm'] : selectedHole.shape === 'rectangular-edge-notch' ? ['widthMm', 'depthMm', 'angleDeg'] : [])]} onChange={patchHole} />
            </FieldGroup>
          )}
        </aside>
      </div>
    </Modal>
  );
}
