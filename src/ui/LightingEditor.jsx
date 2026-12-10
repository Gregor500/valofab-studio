import lightingFields from './lightingFields.json';
import React, { useEffect, useMemo, useRef, useState, useId } from 'react';
import {
  createPointLayout,
  effectiveMarkSize,
  generateCentresAsync,
  addCentre,
  moveCentre,
  checkCentreFit,
  buildWireGuide,
  influenceFrameAsync,
  calculateLightingAsync,
  calculatePlacementAsync,
  revalidatePlacementAsync,
  applyLightingProposal,
  auditLighting,
  editModule,
  addModule,
  deleteModule,
  moduleFootprint,
  createProjectWireRequest,
  autoWireAsync,
  projectLightingSnapshot,
  projectCableEntries,
  createWireSettings,
  retainWireReference,
  nearestCentreDistances,
  prepareFeatureApplicationAsync,
  PRODUCTS,
  createLightingIntent,
  createAdaptiveIntent,
} from '../lighting/index.js';
import { buildGeometryExact, isVerifiedGeometry } from '../geometry/index.js';
import { prepareCentreReference } from './referenceExport.js';
import PlanViewport, { partsLoops, ringPath } from './PlanViewport.jsx';
import LightingFeatures from './LightingFeatures.jsx';
import LightingMethod from './LightingMethod.jsx';
import LightingAdvanced from './LightingAdvanced.jsx';
import { validatePhysicalData } from '../lighting/physicalData.js';
import { resolveInfluenceDistance } from '../lighting/influencePreview.js';
import { retainedInfluenceBytes } from '../lighting/relativeInfluenceMemory.js';
import { engineeringDigest, canonicalJSON } from '../lighting/digest.js';
import { metricProductSnapshot } from '../lighting/metric/integration.js';
import { draftSVG, draftPrintHTML } from '../lighting/print.js';
import { adoptManualProduct } from '../lighting/metric/manualLayout.js';
import { resolveAdaptiveSettings } from '../lighting/metric/adaptiveSettings.js';
import { wireReferenceSVG } from '../lighting/autoWire/reference.js';
import { preparePlacementRequest, legacyAutomaticCandidates, narrowAutomaticCandidates } from '../lighting/mapped/adapter.js';
import { Disclosure, useWorkspace, Modal, Button, IconButton, NumberField, SelectField, Segment, Toggle, FieldGroup, Fields, Notice, clone, fmt, download } from './shared.jsx';

let lightingWorkerUrl;
const workerUrl = () => (lightingWorkerUrl ||= window.__VALOFAB_WORKER_SOURCE__ ? URL.createObjectURL(new Blob([window.__VALOFAB_WORKER_SOURCE__], { type: 'application/javascript' })) : new URL('centres-worker.js', document.baseURI));
function useGuardedMemo(read, dependencies, recover = null) {
  return useMemo(() => {
    try {
      return read();
    } catch (error) {
      return typeof recover === 'function' ? recover(error) : recover;
    }
  }, dependencies);
}
const Findings = ({ title, issues, count = false }) =>
  issues?.length > 0 && (
    <Disclosure title={title + (count ? ` (${issues.length})` : '')}>
      {issues.map((issue, index) => (
        <p key={index} className="small muted">
          {typeof issue === 'string' ? issue : issue.message || issue.reason}
        </p>
      ))}
    </Disclosure>
  );
export default function LightingEditor({ onClose }) {
  const { project, editor, store, model, commitEditor, commitField, toast, durableCheckpoint } = useWorkspace();
  const [mode, setMode] = useState('centres');
  const [tool, setTool] = useState('select');
  const [selection, setSelection] = useState(null);
  const [ghost, setGhost] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [exactGeometry, setExactGeometry] = useState(null);
  const [previewResult, setPreviewResult] = useState({ frame: null });
  const [quality, setQuality] = useState('balanced');
  const [display, setDisplay] = useState({ bodies: true, labels: true, roles: false, broad: false, narrow: false, cones: false });
  const [cone, setCone] = useState({ gap: null, angle: 120 });
  const previewOwner = useRef(), clipPrefix = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [wire, setWire] = useState(null);
  const [scope, setScope] = useState([]), [legacyIds, setLegacyIds] = useState([]), [narrowIds, setNarrowIds] = useState([]);
  const wireOwner = useRef();
  const eraseStart = useRef();
  const abort = useRef();
  const gesture = useRef();
  const dataFile = useRef();
  const layout = editor.pointLayout || createPointLayout();
  const lighting = editor.lighting;
  const preview = editor.lightingPreview;
  const influence = preview.visible, radiusScale = preview.radiusScale ?? 0.75;
  const wireSettings = editor.installation?.autoWire || createWireSettings();
  const nominalLoad = lighting.modules.every(module => module.product.nominalW !== null) ? lighting.modules.reduce((sum, module) => sum + module.product.nominalW, 0) : null;
  const wireLimits = { maxLinkMm: wireSettings.maxLinkMm, maxStrandMm: wireSettings.maxStrandMm, maxModulesPerStrand: wireSettings.maxModulesPerStrand, authority: 'operator-declared-proposal-ceilings' };
  const currentGeometry = exactGeometry?.revision === store.revision ? exactGeometry.model : model;
  const parts = currentGeometry.parts?.backing || [];
  const scopedComponents = scope.filter(id => parts.some(part => (part.componentId ?? part.id) === id));
  const legacyCandidates = legacyAutomaticCandidates(lighting, scopedComponents), narrowCandidates = narrowAutomaticCandidates(lighting, scopedComponents);
  const currentPoints = mode === 'centres' ? ghost || layout.points : ghost || lighting.modules;
  const cableEntries = useGuardedMemo(() => projectCableEntries(project, currentGeometry).holes, [project, currentGeometry], editor.backingEntries.holes);
  const lightingOptions = geometry => ({ depthMm: editor.joint?.D ?? editor.sideDepth ?? 100, snapshot: projectLightingSnapshot(project, geometry), jobId: project.id, mode: project.activeMode });
  const options = useGuardedMemo(
    () => lightingOptions(currentGeometry),
    [currentGeometry, project],
    error => ({ error: error.message }),
  );
  const fit = useGuardedMemo(() => checkCentreFit(parts, layout), [parts, layout], { issues: [] });
  const audit = useGuardedMemo(
    () => (options.error ? { ok: false, issues: [options.error] } : auditLighting(lighting, parts, options)),
    [parts, lighting, options],
    error => ({ ok: false, issues: [error.message] }),
  );
  const guide = useGuardedMemo(() => (layout.guide ? buildWireGuide(parts, layout.points) : null), [parts, layout]);
  useEffect(() => {
    setPreviewResult({ frame: null });
    if (!influence) return;
    const controller = new AbortController();
    try {
      const receiving = currentGeometry.parts?.glass?.length ? currentGeometry.parts.glass : parts;
      const distance = resolveInfluenceDistance(lighting, preview.opticalGapMm);
      if (preview.version === 2 && distance.status !== 'ready') throw Error(distance.reason);
      const input = {
        targets: options.snapshot?.targets ?? receiving.map(part => ({ id: part.componentId ?? part.id, outer: part.rings[0], holes: part.rings.slice(1) })),
        seats: currentPoints.map(point => ({ key: point.id, componentId: point.partId ?? point.componentId, x: point.x, y: point.y, angle: point.angle ?? 0 })),
        h: distance.status === 'ready' ? distance.h : 1,
        beamAngleDeg: mode === 'modules' ? (lighting.product.beamAngleDeg ?? 120) : 120,
        requestedQuality: quality,
      };
      input.identity = engineeringDigest(input);
      input.retainedBytes = previewOwner.current ? retainedInfluenceBytes(previewOwner.current.input, previewOwner.current.frame) : 0;
      const pitch = mode === 'centres' ? layout.pitchMm : lighting.metric?.version === 3 && lighting.metric.target.mode === 'value' ? lighting.metric.target.mm : lighting.manualSpacing?.alongMm || lighting.product.factoryPitchMm || 50;
      influenceFrameAsync(input, preview.version, preview.version === 1 ? 30 : pitch * radiusScale, { signal: controller.signal, workerUrl: workerUrl(), deadlineMs: 3000 })
        .then(frame => {
          previewOwner.current = { input, frame };
          setPreviewResult({ frame, targets: input.targets });
        })
        .catch(error => {
          if (error.name !== 'AbortError') setPreviewResult({ frame: null, error: error.message });
        });
    } catch (error) {
      setPreviewResult({ frame: null, error: error.message });
    }
    return () => controller.abort();
  }, [parts, currentGeometry, currentPoints, influence, radiusScale, layout.pitchMm, mode, preview.version, preview.opticalGapMm, quality, options]);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    setProposal(null);
    if (wireOwner.current?.revision !== store.revision) setWire(null);
  }, [project.updatedAt]);
  const setLayout = (next, label = 'Edit LED centres') => commitField('pointLayout', next, label);
  const setLighting = (next, label = 'Edit physical LEDs', options) => commitField('lighting', next, label, options);
  const setParameter = (key, value) => setLighting({ ...lighting, [key]: value, acceptedDigest: null }, `Change LED ${key}`);
  const setPreview = (key, value) => commitField(['lightingPreview', key], value, 'Change influence preview');
  const setWireSetting = (key, value) => commitField(['installation', 'autoWire'], { ...wireSettings, [key]: value }, 'Edit wiring settings');
  const run = async (action, checkpoint) => {
    abort.current?.abort();
    const controller = new AbortController();
    setPending(true);
    setError('');
    abort.current = controller;
    try {
      if (checkpoint) await durableCheckpoint(checkpoint);
      if (controller.signal.aborted) throw new DOMException('Calculation cancelled.', 'AbortError');
      const revision = store.revision;
      const workerOptions = { signal: controller.signal, workerUrl: workerUrl(), isCurrent: () => abort.current === controller && store.revision === revision };
      await action(workerOptions);
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message);
    } finally {
      if (abort.current === controller) {
        setPending(false);
        abort.current = null;
      }
    }
  };
  const runExact = (action, checkpoint) =>
    run(async workerOptions => {
      const exact = await buildGeometryExact(project, { signal: workerOptions.signal });
      if (!workerOptions.isCurrent()) throw Error('The job changed before preparation.');
      setExactGeometry({ model: exact, revision: store.revision });
      return action(exact, lightingOptions(exact), workerOptions);
    }, checkpoint);
  const generate = () =>
    runExact(async (exact, _, workerOptions) => {
      const points = await generateCentresAsync(exact.parts.backing, layout.pitchMm, workerOptions);
      if (layout.points.length && !confirm(`Replace all ${layout.points.length} saved centres with ${points.length} generated centres? One Undo restores the previous layout.`)) return;
      if (!workerOptions.isCurrent()) throw Error('The job changed before replacement.');
      const result = setLayout({ ...layout, points }, 'Regenerate LED centres');
      if (result.ok) setSelection(null);
    });
  const calculate = (regenerate = true, extended = false, action = regenerate ? 'whole' : 'calculate', previousRequest) => {
    const whole = action === 'whole', replacing = ['components', 'legacy', 'narrow'].includes(action);
    if (
      !previousRequest &&
      whole &&
      lighting.modules.length &&
      !confirm(
        lighting.metric ? 'Save a before-version and propose a new whole layout? Pins, counts, exclusions and locked strands are released only in the proposal.' : 'Save a before-version and reposition eligible automatic Classic LEDs? Pins, manual records, counts and protected strands remain.',
      )
    )
      return;
    if (!previousRequest && replacing && !confirm(`Propose ${action === 'components' ? 'a replacement for the selected components' : 'replacement of the selected saved LED records'}? Other records remain protected until you review and Apply.`)) return;
    return runExact(
      async (exact, exactOptions, workerOptions) => {
        const result =
          lighting.metric?.version === 3
            ? await calculatePlacementAsync(
                preparePlacementRequest(lighting, projectLightingSnapshot(project, exact), {
                  action,
                  extended,
                  consent: whole || replacing,
                  componentIds: previousRequest?.componentIds ?? scopedComponents,
                  recordIds: previousRequest?.recordIds ?? (action === 'legacy' ? legacyIds.filter(id => legacyCandidates.some(m => m.id === id)) : action === 'narrow' ? narrowIds.filter(id => narrowCandidates.some(m => m.id === id)) : []),
                }),
                workerOptions,
              )
            : await calculateLightingAsync(lighting, exact.parts.backing, { ...exactOptions, regenerate, extended }, workerOptions);
        setProposal(result);
      },
      whole && !previousRequest ? 'Before whole-layout LED Regenerate' : null,
    );
  };
  const importPhysical = async file => {
    if (!file) return;
    const revision = store.revision;
    try {
      if (file.size > 20 * 1024 * 1024) throw Error('Supplied electrical data exceeds 20 MiB.');
      const value = JSON.parse(await file.text()), physicalData = value.physicalData ?? value;
      validatePhysicalData(physicalData);
      if (store.revision !== revision) throw Error('The job changed before the supplied data was ready.');
      setParameter('physicalData', physicalData);
    } catch (error) {
      setError(error.message);
    } finally {
      if (dataFile.current) dataFile.current.value = '';
    }
  };
  const applyFeatures = () =>
    runExact(async (exact, _, workerOptions) => {
      const prepared = await prepareFeatureApplicationAsync(project, exact, workerOptions);
      commitEditor('Apply LED features to Backing', draft => Object.assign(draft, prepared), { acceptedMode: project.activeMode, acceptedFeatures: true });
    });
  const adoptProduct = () =>
    runExact(async exact => {
      const settings = resolveAdaptiveSettings(lighting.metric, editor.joint?.D ?? editor.sideDepth);
      if (settings.status !== 'selected') throw Error(settings.issue);
      const next = adoptManualProduct(lighting, projectLightingSnapshot(project, exact).domains, settings.product, settings.edgeMm, settings.gapMm);
      setLighting(next, 'Apply product to manual LED positions');
    });
  const wireLayout = () =>
    runExact(async (exact, _, workerOptions) => {
      if (!wireSettings.entry) throw Error('Choose a cable hole or an explicit wiring point.');
      const request = createProjectWireRequest(project, exact, wireSettings.entry, wireLimits);
      const result = await autoWireAsync(request, workerOptions);
      if (['complete-unverified', 'supplied-data-feasible'].includes(result.status)) {
        const next = retainWireReference(wireSettings, request, result);
        const committed = commitField(['installation', 'autoWire'], next, 'Auto-wire LEDs');
        if (!committed.ok) throw Error(committed.reason || 'The verified wiring reference could not be saved.');
        setExactGeometry({ model: exact, revision: store.revision });
      }
      wireOwner.current = { request, revision: store.revision };
      setWire(result);
      if (result.issues?.length) setError(result.issues.join('; '));
    });
  const downloadWire = () => {
    try {
      if (wireOwner.current?.revision !== store.revision) throw Error('The job changed. Calculate the wire reference again.');
      const request = createProjectWireRequest(project, currentGeometry, wireSettings.entry, wireLimits);
      download(wireReferenceSVG(request, retainWireReference(wireSettings, request, wire)), 'led-wiring-reference.svg', 'image/svg+xml');
    } catch (error) {
      setError(error.message);
    }
  };
  const downloadCentres = () =>
    run(async workerOptions => {
      const result = await prepareCentreReference(project, { signal: workerOptions.signal });
      if (!workerOptions.isCurrent()) throw Error('The job changed before the reference was ready.');
      download(result.bytes, result.name, result.mime);
    });
  const printReference = kind =>
    runExact(async (exact, exactOptions, workerOptions) => {
      const calculated = await calculateLightingAsync(lighting, exact.parts.backing, exactOptions, workerOptions);
      if (!calculated.ok || !calculated.result.annotations) throw Error('A current complete reference calculation is required.');
      download((kind === 'svg' ? draftSVG : draftPrintHTML)(calculated.result.annotations, lighting.stockSide, lighting.stockSideConfirmed), 'led-stock-reference.' + kind, kind === 'svg' ? 'image/svg+xml' : 'text/html');
    });
  const applyProposal = () =>
    runExact(async (exact, exactOptions, workerOptions) => {
      const next = proposal.mapped ? await revalidatePlacementAsync(lighting, exactOptions.snapshot, proposal, workerOptions) : applyLightingProposal(lighting, proposal, exact.parts.backing, exactOptions);
      const committed = setLighting(next, 'Apply regenerated LED layout', { acceptedMode: project.activeMode });
      if (!committed.ok) throw Error(committed.reason || 'The reviewed layout could not be committed.');
      setProposal(null);
    });
  const saveModulePose = (id, fields, label) => {
    if (!lighting.metric && !isVerifiedGeometry(currentGeometry, project)) throw Error('Calculate or refresh current manufacturing geometry before Classic body edits.');
    return setLighting(editModule(lighting, id, fields, options.snapshot), label);
  };
  const click = (p, event) => {
    if (pending) return;
    if (tool === 'erase' && mode === 'centres') {
      const radius = Math.max(effectiveMarkSize(layout), event.currentTarget.viewBox.baseVal.width / 80);
      const hit = [...layout.points].reverse().find(point => Math.hypot(point.x - p.x, point.y - p.y) <= radius);
      if (hit?.id && hit.id === eraseStart.current) setLayout({ ...layout, points: layout.points.filter(point => point.id !== hit.id) }, 'Erase LED centre');
      return;
    }
    if (tool === 'entry' && wireSettings.entry?.kind === 'point') {
      setWireSetting('entry', { ...wireSettings.entry, point: p });
      return;
    }
    if (tool !== 'add') return;
    try {
      if (mode === 'centres') {
        const next = addCentre(layout, parts, p);
        setLayout(next.layout, 'Add LED centre');
        setSelection(next.centre.id);
      } else {
        runExact(async (exact, exactOptions) => {
          const settings = lighting.metric?.version === 3 ? resolveAdaptiveSettings(lighting.metric, exactOptions.depthMm) : null;
          if (settings && settings.status !== 'selected') throw Error(settings.issue);
          const next = addModule(lighting, exact.parts.backing, p, settings ? metricProductSnapshot(settings.product) : lighting.product, exactOptions);
          setLighting(next, 'Add LED module');
          setSelection(next.modules.at(-1).id);
        });
      }
    } catch (e) {
      setError(e.message);
    }
  };
  const remove = () => {
    try {
      if (mode === 'centres') setLayout({ ...layout, points: layout.points.filter(p => p.id !== selection) }, 'Remove LED centre');
      else setLighting(deleteModule(lighting, selection), 'Remove LED module');
      setSelection(null);
    } catch (error) {
      setError(error.message);
    }
  };
  const selected = currentPoints.find(p => p.id === selection);
  const changePose = (key, value) => {
    try {
      if (mode === 'centres') return setLayout(moveCentre(layout, parts, selection, { x: key === 'x' ? value : selected.x, y: key === 'y' ? value : selected.y }));
      return saveModulePose(selection, { [key]: value });
    } catch (e) {
      return { ok: false, reason: e.message };
    }
  };
  const endpointPoint = endpoint =>
    endpoint.kind === 'free'
      ? endpoint.point
      : endpoint.kind === 'module'
        ? lighting.modules.find(module => module.id === endpoint.id)
        : endpoint.kind === 'hole'
          ? editor.backingEntries.holes.find(hole => hole.id === endpoint.id)
          : lighting.source.envelope
            ? { x: lighting.source.envelope.x + lighting.source.envelope.width / 2, y: lighting.source.envelope.y + lighting.source.envelope.height / 2 }
            : null;
  const guideLines = [
    ...(guide?.runs || []).map((run, i) => ({ id: 'guide' + i, points: run.points })),
    ...(wire?.strands || wireSettings.saved?.strands || []).flatMap((strand, i) => (strand.paths || []).map((path, j) => ({ id: `strand-${i}-${j}`, points: path.points || path, color: i ? '#ab6e90' : '#c28642', dashed: false }))),
    ...(mode === 'modules' ? lighting.authoredCurves.map(curve => ({ id: curve.id, points: curve.points, color: '#826f97' })) : []),
    ...(mode === 'modules' ? editor.installation.routes.map(route => ({ id: route.id, points: [endpointPoint(route.start), ...route.waypoints, endpointPoint(route.end)].filter(point => point && Number.isFinite(point.x) && Number.isFinite(point.y)), color: '#78927b' })) : []),
  ];
  const sourceValue = (key, value) => setLighting({ ...lighting, source: { ...lighting.source, [key]: value }, acceptedDigest: null }, 'Change power-source facts');
  return (
    <Modal
      title="Lighting"
      wide
      onClose={() => {
        if (pending) abort.current?.abort();
        onClose();
      }}
      footer={
        <>
          <span className="muted">{mode === 'centres' ? 'Product-independent centre references' : lighting.enabled ? 'Physical LED layout' : 'Physical LEDs are off · saved layout retained'}</span>
          <Button onClick={onClose} label={'Done'} />
        </>
      }>
      <div className="editor-toolbar">
        <Segment
          label="Lighting workspace"
          value={mode}
          options={lightingFields.workspaces}
          onChange={v => {
            setMode(v);
            setSelection(null);
            setGhost(null);
          }}
        />
        <div className="button-group">
          <Toggle checked={influence} onChange={value => setPreview('visible', value)} label={'Influence'} />
          <Button icon="cursor" active={tool === 'select'} onClick={() => setTool('select')} label={'Select'} />
          <Button icon="plus" active={tool === 'add'} onClick={() => setTool('add')} label={'Add'} />
          {mode === 'centres' && <Button icon="trash" active={tool === 'erase'} onClick={() => setTool('erase')} label={'Eraser'} />}
          <IconButton icon="trash" label="Delete selected light" disabled={!selection} onClick={remove} />
        </div>
      </div>
      {error && <Notice tone="error" label={error} />}
      {previewResult.error && <Notice tone="warning" label={previewResult.error} />}
      <div className="drawing-editor-layout">
        <PlanViewport
          loops={parts.flatMap(partsLoops)}
          bores={parts.flatMap(p => p.bores || [])}
          guides={guideLines}
          label="Lighting · inner face"
          identity={project.id + project.activeMode}
          tool={tool === 'add' || tool === 'entry' ? 'add' : 'pan'}
          onPress={(p, e) => {
            eraseStart.current = e.target.closest('[data-light-id]')?.getAttribute('data-light-id') || null;
          }}
          onClick={click}
          onKeyDown={e => {
            if (e.key === 'Tab' && currentPoints.length) {
              e.preventDefault();
              const index = currentPoints.findIndex(p => p.id === selection);
              setSelection(currentPoints[(index + (e.shiftKey ? -1 : 1) + currentPoints.length) % currentPoints.length].id);
              return true;
            }
            if (!selected) return false;
            if (['Delete', 'Backspace'].includes(e.key)) {
              e.preventDefault();
              remove();
              return true;
            }
            if (e.key.startsWith('Arrow')) {
              e.preventDefault();
              const step = e.shiftKey ? 10 : 1;
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') changePose('x', selected.x + (e.key === 'ArrowLeft' ? -step : step));
              else changePose('y', selected.y + (e.key === 'ArrowUp' ? -step : step));
              return true;
            }
            return false;
          }}>
          {({ coordinate, view, svgRef }) => (
            <>
              {mode === 'modules' &&
                display.roles &&
                proposal?.roleMap &&
                Object.entries(
                  proposal.roleMap.fragments.reduce((paths, fragment) => {
                    paths[fragment.role] = (paths[fragment.role] || '') + [fragment.outer, ...fragment.holes].map(ring => ringPath(ring)).join(' ');
                    return paths;
                  }, {}),
                ).map(([role, d]) => <path key={role} d={d} fill={{ broad: '#68a5ba', narrow: '#b2a448', 'transition/junction': '#bf8cb6', unknown: '#b7b2aa' }[role]} fillOpacity={0.25} fillRule="evenodd" pointerEvents="none" />)}
              {mode === 'modules' &&
                display.broad &&
                proposal?.placementTrace?.broad.map((region, i) => (
                  <path key={i} d={region.edges.map(([a, b]) => `M${region.points[a].x},${region.points[a].y}L${region.points[b].x},${region.points[b].y}`).join(' ')} fill="none" stroke="#518c9d" strokeWidth={0.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />
                ))}
              {mode === 'modules' && display.narrow && proposal?.placementTrace?.narrow.map((line, i) => <polyline key={i} points={line.points.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#8c7850" strokeWidth={1} vectorEffect="non-scaling-stroke" pointerEvents="none" />)}
              {mode === 'modules' &&
                editor.installation.componentMarks.map(mark => (
                  <g key={mark.id} pointerEvents="none">
                    {[mark.x, mark.y, mark.widthMm, mark.heightMm].every(Number.isFinite) ? <rect x={mark.x} y={mark.y} width={mark.widthMm} height={mark.heightMm} fill="none" stroke="#78927b" strokeDasharray="3 3" /> : <circle cx={mark.x ?? 0} cy={mark.y ?? 0} r={3} fill="none" stroke="#78927b" />}
                    <text x={mark.x ?? 0} y={(mark.y ?? 0) - 3} fontSize={(12 * view.width) / (svgRef.current?.clientWidth || 600)} fill="#5b755e">
                      {mark.label}
                      {mark.widthMm === null || mark.heightMm === null ? ' · envelope unknown' : ''}
                    </text>
                  </g>
                ))}
              {previewResult.frame?.components.map((component, index) => (
                <g key={component.componentId} pointerEvents="none">
                  <defs>
                    <clipPath id={clipPrefix + index}>
                      <path d={[previewResult.targets[index].outer, ...previewResult.targets[index].holes].map(ring => ringPath(ring)).join(' ')} clipRule="evenodd" fillRule="evenodd" />
                    </clipPath>
                  </defs>
                  <path d={component.path} clipPath={`url(#${clipPrefix + index})`} fill={preview.color} />
                </g>
              ))}
              {currentPoints.map((p, i) => (
                <g
                  key={p.id}
                  data-light-id={p.id}
                  onPointerDown={e => {
                    if (tool !== 'select' || pending) return;
                    e.stopPropagation();
                    e.currentTarget.closest('svg').focus();
                    setSelection(p.id);
                    gesture.current = { id: p.id, start: coordinate(e), original: clone(p), points: clone(currentPoints), revision: store.revision };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={e => {
                    const d = gesture.current;
                    if (!d || d.id !== p.id) return;
                    const q = coordinate(e);
                    d.next = { ...d.original, x: d.original.x + q.x - d.start.x, y: d.original.y + q.y - d.start.y };
                    setGhost(d.points.map(p => (p.id === d.id ? d.next : p)));
                  }}
                  onPointerUp={e => {
                    const d = gesture.current;
                    gesture.current = null;
                    setGhost(null);
                    if (!d?.next || d.revision !== store.revision) return;
                    try {
                      if (mode === 'centres') setLayout(moveCentre(layout, parts, d.id, d.next), 'Move LED centre');
                      else saveModulePose(d.id, { x: d.next.x, y: d.next.y }, 'Move LED module');
                    } catch (error) {
                      setError(error.message);
                    }
                  }}
                  onPointerCancel={() => {
                    gesture.current = null;
                    setGhost(null);
                  }}
                  onLostPointerCapture={() => {
                    if (gesture.current) {
                      gesture.current = null;
                      setGhost(null);
                    }
                  }}>
                  {mode === 'centres' ? (
                    <>
                      <circle cx={p.x} cy={p.y} r={Math.max(effectiveMarkSize(layout), view.width / 80)} fill="transparent" />
                      <path
                        d={`M${p.x - effectiveMarkSize(layout) / 2},${p.y}h${effectiveMarkSize(layout)}M${p.x},${p.y - effectiveMarkSize(layout) / 2}v${effectiveMarkSize(layout)}`}
                        fill="none"
                        stroke={selection === p.id ? '#ff7547' : fit.issues.some(f => f.id === p.id) ? '#c43e26' : '#526d82'}
                        strokeWidth={selection === p.id ? 2.2 : 1.3}
                        vectorEffect="non-scaling-stroke"
                      />
                    </>
                  ) : (
                    <>
                      <circle cx={p.x} cy={p.y} r={view.width / 80} fill="transparent" />
                      {display.bodies && <path d={ringPath(moduleFootprint(p))} fill={selection === p.id ? '#ffe4cd' : '#fcf5dd'} stroke={selection === p.id ? '#ff7547' : '#9e8a55'} strokeWidth={1.3} vectorEffect="non-scaling-stroke" />}
                      {display.cones && cone.gap !== null && <circle cx={p.x} cy={p.y} r={cone.gap * Math.tan((cone.angle * Math.PI) / 360)} fill="none" stroke="#d5b9a2" strokeDasharray="4 3" strokeWidth={0.7} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
                      <circle cx={p.x} cy={p.y} r={1.2} fill="#ff7547" />
                      {display.labels && (
                        <text x={p.x} y={p.y - 5} textAnchor="middle" fontSize={(12 * view.width) / (svgRef.current?.clientWidth || 600)} fill="#665d43" pointerEvents="none">
                          {p.label}
                        </text>
                      )}
                    </>
                  )}
                  {selection === p.id && <circle cx={p.x} cy={p.y} r={view.width / 70} stroke="#ff7547" fill="none" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
                </g>
              ))}
              {mode === 'centres' &&
                selected &&
                nearestCentreDistances(selected, currentPoints).map(({ p, d }) => (
                  <g key={'distance-' + p.id} pointerEvents="none">
                    <line x1={selected.x} y1={selected.y} x2={p.x} y2={p.y} stroke="#bb7242" strokeWidth={0.8} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
                    <text
                      x={(selected.x + p.x) / 2}
                      y={(selected.y + p.y) / 2 - (5 * view.width) / (svgRef.current?.clientWidth || 600)}
                      fontSize={(14 * view.width) / (svgRef.current?.clientWidth || 600)}
                      textAnchor="middle"
                      stroke="#fafbf9"
                      strokeWidth={(3 * view.width) / (svgRef.current?.clientWidth || 600)}
                      paintOrder="stroke"
                      fill="#805337">
                      {fmt(d, 1)} mm
                    </text>
                  </g>
                ))}
              {proposal?.result?.seats?.map((p, i) => (
                <path key={'proposal' + i} d={ringPath(moduleFootprint({ ...p, product: proposal.candidate.product }))} fill="#ff754730" stroke="#ff7547" strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
              ))}
            </>
          )}
        </PlanViewport>
        <aside className="editor-inspector">
          {mode === 'centres' ? (
            <FieldGroup title="Centre layout">
              <NumberField label="Preferred spacing" value={layout.pitchMm} min={0.1} max={1e6} onCommit={v => setLayout({ ...layout, pitchMm: v }, 'Change centre spacing')} />
              <NumberField label="Cross mark size" value={effectiveMarkSize(layout)} min={0.01} onCommit={v => setLayout({ ...layout, markSizeMm: v }, 'Change centre mark size')} />
              <Toggle checked={layout.guide} onChange={v => setLayout({ ...layout, guide: v }, 'Toggle wire guide')} label={'Wire guide'} />
              <Button icon="light" variant="primary" disabled={pending || !parts.length} onClick={generate} label={pending ? 'Generating…' : 'Regenerate centres'} />
              <Button icon="download" disabled={pending || !layout.points.length} onClick={downloadCentres} label={'Download POINT reference'} />
              <div className="data-row">
                <span>Placed centres</span>
                <strong className="mono">{layout.points.length}</strong>
              </div>
              {fit.issues.length > 0 && (
                <Notice tone="warning">
                  {fit.issues.length} centre mark{fit.issues.length > 1 ? 's' : ''} need attention.
                </Notice>
              )}
            </FieldGroup>
          ) : (
            <>
              <FieldGroup title="Physical modules">
                <Toggle
                  checked={lighting.enabled}
                  onChange={enabled => setLighting(enabled && canonicalJSON(lighting) === canonicalJSON(createLightingIntent()) ? { ...createAdaptiveIntent(editor.joint?.D ?? editor.sideDepth), enabled } : { ...lighting, enabled }, 'Toggle LEDs')}
                  label={'LED modules on'}
                />
                <LightingMethod lighting={lighting} onChange={setLighting} run={run} adoptProduct={adoptProduct} />
                <NumberField label="Confirmed depth" value={lighting.confirmedSourceDepthMm} min={0.00001} nullable onCommit={value => setParameter('confirmedSourceDepthMm', value)} />
                <Toggle checked={lighting.unitsConfirmed} onChange={v => setParameter('unitsConfirmed', v)} label={'Drawing units confirmed'} />
                <Button icon="light" disabled={pending || !parts.length || (lighting.metric && lighting.metric.version !== 3)} onClick={() => calculate(true)} label={pending ? 'Calculating…' : lighting.metric ? 'Regenerate layout' : 'Reposition automatic Classic LEDs'} />
                <Button disabled={pending || !parts.length} onClick={() => calculate(false)} label={'Check / calculate current intent'} />
                <Button disabled={pending || !parts.length} onClick={() => calculate(false, true)} label={'Calculate larger job · 30 s'} />
                {lighting.metric?.version === 3 && (
                  <>
                    <Button disabled={pending || !lighting.modules.length} onClick={() => calculate(false, false, 'check')} label={'Check saved positions'} />
                    <Disclosure title="Replace selected automatic regions">
                      {parts.map(part => {
                        const id = part.componentId ?? part.id;
                        return <Toggle key={id} checked={scopedComponents.includes(id)} onChange={checked => setScope(checked ? [...scope, id] : scope.filter(value => value !== id))} label={part.name || part.id} />;
                      })}
                      <Button disabled={pending || !scopedComponents.length || lighting.metric.manualLayout} onClick={() => calculate(false, false, 'components')} label={'Regenerate selected components'} />
                      {[
                        ['Legacy automatic LEDs', legacyCandidates, legacyIds, setLegacyIds, 'legacy', 'Replace selected legacy automatic LEDs'],
                        ['Narrow / transition LEDs', narrowCandidates, narrowIds, setNarrowIds, 'narrow', 'Rebuild selected narrow-run LEDs'],
                      ].map(([title, candidates, ids, setIds, action, button]) => (
                        <Disclosure key={action} title={title + ' (' + candidates.length + ')'}>
                          <Button disabled={!candidates.length} onClick={() => setIds(candidates.map(m => m.id))} label={'Select all eligible records'} />
                          {candidates.map(module => (
                            <Toggle key={module.id} checked={ids.includes(module.id)} onChange={checked => setIds(checked ? [...ids, module.id] : ids.filter(id => id !== module.id))}>
                              {module.label} · {module.id}
                            </Toggle>
                          ))}
                          <Button disabled={pending || !ids.some(id => candidates.some(m => m.id === id))} onClick={() => calculate(false, false, action)} label={button} />
                        </Disclosure>
                      ))}
                    </Disclosure>
                  </>
                )}
                {proposal && (
                  <>
                    <p className="small muted">
                      {proposal.count} proposed modules · {proposal.result.status}
                    </p>
                    <Button variant="primary" disabled={pending || !proposal.ok} onClick={applyProposal} label={'Apply layout'} />
                    <Button onClick={() => setProposal(null)} label={'Discard proposal'} />
                    {proposal.request && <Button disabled={pending} onClick={() => calculate(false, proposal.request.generationPolicy === 'extended', proposal.request.action, proposal.request)} label={'Revalidate calculation'} />}
                    {proposal.roleMap && (
                      <p className="small muted">
                        Prepared regions:{' '}
                        {Object.entries(proposal.roleMap.fragments.reduce((counts, fragment) => ({ ...counts, [fragment.role]: (counts[fragment.role] ?? 0) + 1 }), {}))
                          .map(([role, count]) => `${count} ${role}`)
                          .join(' · ')}
                      </p>
                    )}
                    <Findings title="Calculation findings" issues={proposal.result.issues} count />
                  </>
                )}
                <div className="data-row">
                  <span>Saved modules</span>
                  <strong className="mono">{lighting.modules.length}</strong>
                </div>
                <div className="data-row">
                  <span>Nominal load</span>
                  <strong className="mono">{nominalLoad === null ? 'Unknown' : fmt(nominalLoad) + ' W'}</strong>
                </div>
              </FieldGroup>
              <Disclosure title="Layout view & evidence">
                {Object.entries({ bodies: 'Module footprints', labels: 'Module labels', roles: 'Prepared placement roles', broad: 'Broad triangulation', narrow: 'Narrow centreline', cones: 'Assumed full-cone outlines' }).map(([key, label]) => (
                  <Toggle key={key} checked={display[key]} onChange={value => setDisplay({ ...display, [key]: value })} label={label} />
                ))}
                {display.cones && (
                  <>
                    <NumberField label="Cone optical gap assumption" value={cone.gap} nullable min={0.00001} onCommit={gap => setCone({ ...cone, gap })} />
                    <NumberField label="Full cone angle assumption" value={cone.angle} min={1} max={179} unit="°" onCommit={angle => setCone({ ...cone, angle })} />
                  </>
                )}
                <p className="small muted">Role and path evidence belongs to the current calculation. Cone outlines are geometric illustrations, not photometry.</p>
              </Disclosure>
              <Disclosure title="Power & wiring">
                <FieldGroup title="Power source">
                  <Fields values={lighting.source} fields={lightingFields.source} onChange={sourceValue} />
                  <NumberField label="Power reserve" unit="%" value={100 * lighting.source.reserveFraction} min={0} max={99} onCommit={value => sourceValue('reserveFraction', value / 100)} />
                  <p className="small muted">Unknown module ratings and supply ratings remain unknown. Wire paths are references; their physical installation is checked separately.</p>
                  <input ref={dataFile} type="file" accept=".json,application/json" hidden onChange={event => importPhysical(event.target.files?.[0])} />
                  <Button onClick={() => dataFile.current?.click()} label={'Import supplied electrical data'} />
                  {lighting.physicalData && (
                    <>
                      <p className="small muted">
                        {lighting.physicalData.productPorts.length} product port records · {lighting.physicalData.feeds.length} rated feed records
                      </p>
                      <Button onClick={() => download(JSON.stringify(lighting.physicalData, null, 2), 'supplied-electrical-data.json', 'application/json')} label={'Download supplied data'} />
                      <Button onClick={() => setParameter('physicalData', null)} label={'Clear supplied data'} />
                    </>
                  )}
                </FieldGroup>
                <FieldGroup title="Auto-wire reference">
                  <SelectField
                    label="Cable entry"
                    value={wireSettings.entry?.kind === 'point' ? 'point' : wireSettings.entry?.id || ''}
                    options={[{ value: '', label: 'Choose an entry' }, { value: 'point', label: 'Explicit wiring point' }, ...cableEntries.map((hole, index) => ({ value: hole.id, label: `Entry ${index + 1} · ${fmt(hole.x)}, ${fmt(hole.y)}` }))]}
                    onChange={value => setWireSetting('entry', value === 'point' ? { kind: 'point', componentId: parts[0]?.componentId ?? parts[0]?.id ?? '', point: { x: parts[0]?.rings[0][0].x || 0, y: parts[0]?.rings[0][0].y || 0 } } : value ? { kind: 'hole', id: value } : null)}
                  />
                  {wireSettings.entry?.kind === 'point' && (
                    <>
                      <SelectField label="Entry part" value={wireSettings.entry.componentId} options={parts.map(part => ({ value: part.componentId ?? part.id, label: part.name || part.id }))} onChange={value => setWireSetting('entry', { ...wireSettings.entry, componentId: value })} />
                      <Fields values={wireSettings.entry.point} fields={lightingFields.wirePoint} onChange={(key, value) => setWireSetting('entry', { ...wireSettings.entry, point: { ...wireSettings.entry.point, [key]: value } })} />
                      <Button active={tool === 'entry'} onClick={() => setTool(tool === 'entry' ? 'select' : 'entry')} label={'Place entry point'} />
                    </>
                  )}
                  <Fields values={wireSettings} fields={lightingFields.wireLimits} onChange={setWireSetting} columns={false} />
                  {(lighting.physicalData?.feeds || []).map(feed => (
                    <Toggle key={feed.id} checked={wireSettings.feedIds.includes(feed.id)} onChange={checked => setWireSetting('feedIds', checked ? [...wireSettings.feedIds, feed.id] : wireSettings.feedIds.filter(id => id !== feed.id))}>
                      {feed.id} · rated feed
                    </Toggle>
                  ))}
                  <Button disabled={pending || !lighting.enabled || !lighting.modules.length} onClick={wireLayout} label={'Auto-wire'} />
                  <Button disabled={pending || !wire || !['complete-unverified', 'supplied-data-feasible'].includes(wire.status)} onClick={downloadWire} label={'Download wiring SVG'} />
                  <Button disabled={pending} onClick={() => runExact(() => {})} label={'Refresh manufacturing geometry'} />
                  {wire && (
                    <>
                      <p className="small muted">
                        {wire.strands?.length || 0} strands · {wire.status}
                        <br />
                        {wire.unassigned?.length || 0} modules unassigned
                      </p>
                      <Findings title="Data still required" issues={wire.missing} />
                    </>
                  )}
                  {wireSettings.saved && (
                    <>
                      <p className="small muted">{wireSettings.saved.strands.length} saved NONCUT strand references. Recalculate to check them against the current job.</p>
                      <Button onClick={() => setWireSetting('saved', null)} label={'Remove saved wire reference'} />
                    </>
                  )}
                </FieldGroup>
              </Disclosure>
              <LightingFeatures parts={parts} pending={pending} onApply={applyFeatures} />
              <LightingAdvanced parts={parts} members={options.snapshot?.finishedMembers || lighting.members} lighting={lighting} onChange={setLighting} wireSettings={wireSettings} setWireSetting={setWireSetting} />
              <Disclosure title="Stock reference & print">
                <SelectField label="Stock reference side" value={lighting.stockSide} options={['front-interior', 'back-exterior']} onChange={value => setLighting({ ...lighting, stockSide: value, stockSideConfirmed: false }, 'Change stock reference side')} />
                <Toggle checked={lighting.stockSideConfirmed} onChange={value => setLighting({ ...lighting, stockSideConfirmed: value }, 'Confirm stock reference side')} label={'Stock side confirmed'} />
                <Button disabled={pending || !lighting.enabled || !parts.length} onClick={() => printReference('svg')} label={'Download 1:1 stock SVG'} />
                <Button disabled={pending || !lighting.enabled || !parts.length} onClick={() => printReference('html')} label={'Download tiled print'} />
              </Disclosure>
              <Findings title="Layout checks" issues={audit.issues} count />
            </>
          )}
          {selected && (
            <FieldGroup title={mode === 'centres' ? 'Selected centre' : 'Selected module'}>
              <div className="field-grid">
                <NumberField label="X" value={selected.x} onCommit={v => changePose('x', v)} />
                <NumberField label="Y" value={selected.y} onCommit={v => changePose('y', v)} />
              </div>
              {mode === 'modules' && <NumberField label="Rotation" value={selected.angle} unit="°" onCommit={v => changePose('angle', v)} />}
              {mode === 'modules' && <Toggle checked={selected.pinned} onChange={value => changePose('pinned', value)} label={'Pin this module'} />}
              {mode === 'modules' && selected.pinned && !lighting.metric && (
                <SelectField
                  label="Pinned module product"
                  value={selected.product.id}
                  options={[...PRODUCTS, ...(!PRODUCTS.some(p => p.id === selected.product.id) ? [selected.product] : [])].map(product => ({ value: product.id, label: product.name }))}
                  onChange={value => changePose('product', clone(PRODUCTS.find(product => product.id === value) || selected.product))}
                />
              )}
            </FieldGroup>
          )}
          {influence && (
            <FieldGroup title="Illustrative influence">
              <SelectField label="Influence model" value={preview.version} options={lightingFields.influenceModels} onChange={value => setPreview('version', Number(value))} />
              {preview.version === 3 && <NumberField label="Influence radius / spacing" value={radiusScale} min={0.01} unit="×" onCommit={value => setPreview('radiusScale', value)} />}
              {preview.version === 3 && <Button onClick={() => setPreview('radiusScale', 0.75)} label={'Reset influence radius'} />}
              {preview.version === 2 && (
                <>
                  <NumberField label="Assumed optical gap" value={preview.opticalGapMm} nullable min={0.00001} onCommit={value => setPreview('opticalGapMm', value)} />
                  <SelectField label="Influence quality" value={quality} options={['coarse', 'balanced', 'fine']} onChange={setQuality} />
                  <p className="small muted">{previewResult.frame?.quality || 'No completed field yet.'}</p>
                </>
              )}
              <label className="text-field">
                <span>Influence color</span>
                <input aria-label="Influence color" type="color" value={preview.color} onChange={event => setPreview('color', event.target.value)} />
              </label>
              <Button onClick={() => setPreview('visible', false)} label={'Cancel influence'} />
            </FieldGroup>
          )}
          {pending && <Button onClick={() => abort.current?.abort()} label={'Cancel calculation'} />}
        </aside>
      </div>
    </Modal>
  );
}
