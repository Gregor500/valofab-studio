import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ProjectStore,
  createProject,
  parsePortable,
  serializePortable,
  BrowserStorage,
  attachAutosave,
  loadPresets,
  createPresetLibrary,
  savePresets,
  capturePreset,
  createSourceProvenance,
  presetById,
  settingsMatchPreset,
  applyDefaultPresets,
  decodeBase64,
  applyPreset as applySavedPreset,
} from '../project/index.js';
import { buildGeometry, runNativeTask, resetNativePreparation } from '../geometry/index.js';
import { recipes, resolveProfile, outputOrigins, isCurrentJoint } from '../profile/index.js';
import { Workspace, Button, IconButton, Icon, Modal, Notice, NumberField, SelectField, FieldGroup, Toggle, download, safeName, clone, fmt } from './shared.jsx';
import ProfileRail from './ProfileRail.jsx';
import SectionEditor from './SectionEditor.jsx';
import PlanViewport, { partsLoops } from './PlanViewport.jsx';
import Settings from './Settings.jsx';
import BackingEditor from './BackingEditor.jsx';
import LightingEditor from './LightingEditor.jsx';
import ShopReview from './ShopReview.jsx';
import SourceEditor from './SourceEditor.jsx';

const emptyModel = { parts: { glass: [], backing: [], vinyl: [], supports: [] }, source: { contours: [] }, bounds: {}, issues: [] };

export default function App() {
  const [store] = useState(() => new ProjectStore(createProject({ name: 'Untitled lightbox' })));
  const project = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const editor = project.editors[project.activeMode];
  const unsupportedJoint = !!editor.joint && !isCurrentJoint(editor.joint);
  const [ready, setReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState('loading');
  const [saveError, setSaveError] = useState('');
  const [rail, setRail] = useState(() => innerWidth >= 1100);
  const [settings, setSettings] = useState(false);
  const [modal, setModal] = useState(null);
  const unsupportedPanel = unsupportedJoint && (['section', 'backing', 'lighting', 'review', 'source'].includes(modal) || modal?.output);
  const [toastMessage, setToastMessage] = useState('');
  const toastTimer = useRef();
  const [drafts, setDrafts] = useState(new Map());
  const [library, setLibrary] = useState(() => {
    try {
      return loadPresets();
    } catch (error) {
      return { version: 6, presets: [], defaults: {}, readError: error.message };
    }
  });
  const [fileCandidate, setFileCandidate] = useState(null);
  const [fileUnits, setFileUnits] = useState('mm');
  const [retainOriginal, setRetainOriginal] = useState(true);
  const [fileError, setFileError] = useState('');
  const [busy, setBusy] = useState(true);
  const storage = useRef(new BrowserStorage());
  const autosave = useRef();
  const fileInput = useRef();
  const dxfInput = useRef();
  const savingAt = useRef(0);
  const savedTimer = useRef();
  const workerAbort = useRef();
  const model = useMemo(() => {
    if (unsupportedJoint) return emptyModel;
    try {
      return buildGeometry(project);
    } catch (error) {
      return { ...emptyModel, issues: [{ severity: 'error', message: error.message }] };
    }
  }, [project]);
  const resolved = isCurrentJoint(editor.joint) ? resolveProfile(editor.joint) : null;
  const toast = message => {
    clearTimeout(toastTimer.current);
    setToastMessage(message);
    toastTimer.current = setTimeout(() => setToastMessage(''), 5500);
  };
  const setDraft = (key, value) =>
    setDrafts(previous => {
      if (!value && !previous.has(key)) return previous;
      const next = new Map(previous);
      value ? next.set(key, value) : next.delete(key);
      return next;
    });
  const guard = action => {
    if (busy) {
      toast('Wait for the current preparation to finish, or cancel it.');
      return false;
    }
    if (drafts.size) {
      toast('Finish or discard the unfinished measurements first.');
      return false;
    }
    action?.();
    return true;
  };
  const commitEditor = (label, mutate, { replaceJoint = false, acceptedMode, acceptedFeatures, acceptedBacking } = {}) => {
    if (unsupportedJoint && !replaceJoint) return { ok: false, reason: 'Choose a supported construction before editing this retained job.' };
    if (busy) return { ok: false, reason: 'Finish the current preparation first.' };
    try {
      store.updateEditor(label, mutate, { acceptedMode, acceptedFeatures, acceptedBacking });
      return { ok: true };
    } catch (e) {
      toast(e.message);
      return { ok: false, reason: e.message };
    }
  };
  const commitField = (field, value, label = 'Change ' + [].concat(field).join('.'), options) =>
    commitEditor(
      label,
      editor => {
        const path = Array.isArray(field) ? field : [field], target = path.slice(0, -1).reduce((object, key) => object[key], editor), key = path.at(-1);
        if (!path.length) throw new Error('Choose a field to edit.');
        if (value === undefined) delete target[key];
        else target[key] = value;
      },
      options,
    );
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await storage.current.load();
        if (!active) return;
        if (saved) store.replace(saved.portable);
        autosave.current = attachAutosave(store, storage.current, {
          revision: saved?.revision || 0,
          saved: saved ? store.portable : undefined,
          onStatus: (status, error) => {
            clearTimeout(savedTimer.current);
            if (status === 'saving') savingAt.current = performance.now();
            if (status === 'saved') savedTimer.current = setTimeout(() => setSaveStatus('saved'), Math.max(0, 600 - (performance.now() - savingAt.current)));
            else setSaveStatus(status);
            if (error) setSaveError(error.message);
          },
        });
        setSaveStatus(saved ? 'saved' : 'unsaved');
        if (!saved) autosave.current.flush().catch(() => {});
      } catch (error) {
        setSaveStatus('error');
        setSaveError(error.message);
      } finally {
        if (active) {
          setReady(true);
          setBusy(false);
        }
      }
    })();
    return () => {
      active = false;
      autosave.current?.dispose();
      clearTimeout(savedTimer.current);
    };
  }, []);
  useEffect(() => {
    const keydown = event => {
      if (event.isComposing || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable || busy) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        guard(() => (event.shiftKey ? store.redo() : store.undo()));
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        guard(store.redo);
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        backup();
      }
    };
    const unload = event => {
      if (drafts.size || ['unsaved', 'saving', 'error'].includes(saveStatus)) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('keydown', keydown);
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('beforeunload', unload);
    };
  }, [drafts, saveStatus, busy, project]);
  useEffect(() => {
    // Test/automation surface exposes the committed model, never a manufacturing receipt.
    window.__VALOFAB__ = { store, getModel: () => buildGeometry(store.getSnapshot()), version: '0.1.2' };
    return () => {
      delete window.__VALOFAB__;
    };
  }, [store]);
  const openSettings = () => {
    if (unsupportedJoint) {
      toast('This construction is retained read only. Choose a supported profile to edit it.');
      return;
    }
    setSettings(v => !v);
    if (innerWidth < 1100) setRail(false);
  };
  const openRail = () => {
    setRail(v => !v);
    if (innerWidth < 1100) setSettings(false);
  };
  const backup = () => {
    try {
      download(serializePortable(store.portable), safeName(project.name) + '.lightbox.json', 'application/json');
      toast(drafts.size ? 'Committed job downloaded. Unfinished measurements are not included.' : 'Portable job downloaded.');
    } catch (error) {
      toast(error.message);
    }
  };
  const durableWrite = portable => {
    if (!autosave.current) throw new Error('Local storage is unavailable. Save a portable job before continuing.');
    return autosave.current.flush(portable);
  };
  const durableCheckpoint = name => store.checkpoint(name, durableWrite);
  const restoreVersion = id => store.restoreVersion(id, durableWrite);
  const changeJoint = (joint, label) => commitField('joint', joint, label || 'Edit section');
  const chooseProfile = (joint, meta) =>
    guard(() => {
      if (meta?.custom) {
        applyPreset(meta.id);
        return;
      }
      const result = commitField('joint', clone(joint), 'Change profile', { replaceJoint: true });
      if (result.ok) {
        setSettings(false);
        document.getElementById('construction')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  const persistLibrary = (next, message, reset = false) => {
    if (library.readError && !reset) {
      toast('Recover the unreadable profile library in Settings first.');
      return { ok: false, reason: library.readError };
    }
    try {
      setLibrary(savePresets(next));
      toast(message);
      return { ok: true };
    } catch (error) {
      toast(error.message);
      return { ok: false, reason: error.message };
    }
  };
  const saveCustomProfile = (name, joint) => {
    if (!guard()) return { ok: false, reason: 'Finish the pending operation or unfinished measurements first.' };
    if (!name) {
      name = prompt('Name this profile');
      if (!name) return { ok: false, reason: 'No name entered.' };
    }
    if (!name.trim() || name.trim().length > 80) return { ok: false, reason: 'Use a profile name of 1–80 characters.' };
    if (library.presets.some(p => p.mode === project.activeMode && p.name.toLowerCase() === name.trim().toLowerCase())) return { ok: false, reason: 'A profile with this name already exists. Choose another name.' };
    const preset = capturePreset(project, name);
    if (joint) preset.settings.joint = clone(joint);
    return { ...persistLibrary({ ...library, presets: [...library.presets, preset] }, 'Profile saved.'), id: preset.id };
  };
  const applyPreset = id =>
    guard(() => {
      const preset = presetById(library, project.activeMode, id);
      if (!preset) return;
      try {
        store.transact('Apply saved profile', () => applySavedPreset(project, preset));
      } catch (error) {
        toast(error.message);
      }
    });
  const setDefaultPreset = id => {
    if (!guard()) return;
    const preset = presetById(library, project.activeMode, id);
    if (preset?.origin === 'built-in' && !settingsMatchPreset(project, preset)) {
      toast('This built-in profile has modified settings. Save your dimensions as a custom profile before choosing a default.');
      return;
    }
    return persistLibrary({ ...library, defaults: { ...Object.fromEntries(Object.entries(library.defaults).filter(([mode]) => mode !== project.activeMode)), ...(id ? { [project.activeMode]: preset?.id ?? id } : {}) } }, 'Default saved for future new jobs.');
  };
  const managePreset = (id, remove = false) =>
    guard(() => {
      const saved = library.presets.find(p => p.id === id && p.origin === 'custom' && p.mode === project.activeMode);
      if (!saved || !confirm(remove ? `Delete saved profile “${saved.name}”? Existing jobs keep their settings.` : `Update “${saved.name}” with the current settings?`)) return;
      const presets = remove ? library.presets.filter(p => p.id !== id) : library.presets.map(p => (p.id === id ? { ...capturePreset(project, saved.name), id } : p));
      const defaults = Object.fromEntries(Object.entries(library.defaults).filter(([, value]) => !remove || value !== id));
      persistLibrary({ ...library, presets, defaults }, remove ? 'Saved profile deleted.' : 'Saved profile updated.');
    });
  const newJob = async mode => {
    if (!guard()) return;
    cancelImport();
    setModal('new');
    setBusy(true);
    try {
      const fresh = applyDefaultPresets(createProject({ mode, name: mode === 'letter' ? 'Untitled letter' : 'Untitled box', sample: false }), library);
      await store.replaceDurably(fresh, durableWrite);
      setModal(null);
      setDrafts(new Map());
    } catch (error) {
      toast(error.message);
    } finally {
      setBusy(false);
    }
  };
  const cancelImport = () => {
    if (workerAbort.current?.activating) return;
    workerAbort.current?.controller.abort();
    workerAbort.current = null;
    setBusy(false);
    setModal(null);
    setFileCandidate(null);
    setFileError('');
  };
  const ownsImport = owner => workerAbort.current === owner && !owner.controller.signal.aborted && owner.revision === store.revision;
  useEffect(() => {
    const unsubscribe = store.subscribe(() => {
      const owner = workerAbort.current;
      if (owner && !owner.activating && owner.revision !== store.revision) {
        cancelImport();
        toast('The job changed; the pending import was cancelled.');
      }
    });
    return () => {
      unsubscribe();
      workerAbort.current?.controller.abort();
    };
  }, []);
  const selectFile = async (file, type) => {
    if (!file || (!workerAbort.current && !guard())) return;
    workerAbort.current?.controller.abort();
    workerAbort.current = null;
    if (type === 'dxf' && unsupportedJoint) {
      cancelImport();
      toast('Choose a supported construction before replacing this retained source.');
      return;
    }
    if (file.size > 20 * 1024 * 1024 || (type === 'dxf' && !/\.dxf$/i.test(file.name))) {
      cancelImport();
      toast('Choose one supported file smaller than 20 MiB.');
      return;
    }
    const owner = { controller: new AbortController(), revision: store.revision };
    workerAbort.current = owner;
    setBusy(true);
    setFileError('');
    setModal('import');
    const candidate = { type, name: file.name, size: file.size, revision: owner.revision };
    setFileCandidate({ ...candidate, phase: 'reading' });
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!ownsImport(owner)) return;
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (type === 'project') setFileCandidate({ ...candidate, phase: 'ready', portable: parsePortable(text) });
      else {
        setFileCandidate({ ...candidate, phase: 'inspecting' });
        resetNativePreparation({ text });
        const inventory = await runNativeTask('inspect-import', { text, options: { units: 'mm' } }, { signal: owner.controller.signal });
        if (!ownsImport(owner)) return;
        setFileUnits(inventory.units.unit);
        setRetainOriginal(file.size <= 10 * 1024 * 1024);
        setFileCandidate({ ...candidate, phase: 'ready', text, bytes, inventory });
      }
    } catch (error) {
      if (ownsImport(owner)) {
        setFileError(error.message);
        setFileCandidate({ ...candidate, phase: 'failed' });
      }
    } finally {
      if (workerAbort.current === owner) setBusy(false);
    }
  };
  const acceptFile = async () => {
    const owner = workerAbort.current, candidate = fileCandidate;
    if (!owner || !ownsImport(owner) || candidate.phase !== 'ready') return;
    setBusy(true);
    setFileError('');
    try {
      if (candidate.type === 'project') {
        owner.activating = true;
        await store.replaceDurably(candidate.portable, durableWrite, { expectedRevision: owner.revision });
        workerAbort.current = null;
      } else {
        const result = await runNativeTask('parse-import', { text: candidate.text, options: { units: fileUnits, filename: candidate.name, retainOriginal, acknowledgeOmissions: true } }, { signal: owner.controller.signal });
        if (!ownsImport(owner)) return;
        if (result.diagnostics?.some(d => d.severity === 'error'))
          throw new Error(
            result.diagnostics
              .filter(d => d.severity === 'error')
              .map(d => d.message || d.reason)
              .join(' '),
          );
        const provenance = createSourceProvenance(result, candidate.bytes, { retainOriginal, displayName: candidate.name });
        if (!ownsImport(owner)) return;
        workerAbort.current = null;
        store.importSource({ ...provenance, expectedRevision: owner.revision });
      }
      cancelImport();
      setDrafts(new Map());
      toast('File opened.');
    } catch (error) {
      owner.activating = false;
      if (workerAbort.current === owner || (!workerAbort.current && !owner.controller.signal.aborted)) {
        setFileError(error.message);
        setBusy(false);
      }
    } finally {
      if (workerAbort.current === owner) setBusy(false);
    }
  };
  const sourceLoops = unsupportedJoint ? editor.borders || [] : model.source?.contours || editor.borders || [];
  const outputs = [
    { key: 'glass', title: 'Glass', code: 'A', subtitle: editor.joint ? 'Front · section-driven' : 'Front sheet & rear rebate', color: '#cfdee5' },
    { key: 'backing', title: 'Backing', code: 'B', subtitle: 'Rear sheet · seats & apertures', color: '#dce0db' },
    { key: 'vinyl', title: 'Vinyl', code: 'V', subtitle: 'Artwork & color regions', color: '#eaded7' },
    ...(model.vinylColors || []).map(group => ({ key: 'vinyl', title: `Vinyl · ${group.color}`, code: 'V', subtitle: 'Assigned artwork color', color: group.color, colorGroup: group.color, parts: group.parts })),
    ...(model.parts?.supports?.length || editor.manualRearFrameLines?.length ? [{ key: 'supports', title: 'Rear supports', code: 'R', subtitle: 'Shared mounting bores', color: '#d5dce1' }] : []),
  ];
  const context = {
    unsupportedJoint,
    backup,
    durableCheckpoint,
    flush: durableWrite,
    restoreVersion,
    project,
    editor,
    store,
    model,
    resolved,
    commitEditor,
    commitField,
    guard,
    toast,
    drafts,
    setDraft,
    revealField: node => {
      if (node?.closest('.settings-drawer')) {
        setSettings(true);
        if (innerWidth < 1100) setRail(false);
      }
    },
    busy,
    setBusy,
    saveCustomProfile,
    presets: library.presets.filter(p => p.mode === project.activeMode),
    applyPreset,
    setDefaultPreset,
    managePreset,
    presetError: library.readError,
    recoverPresets: () => {
      try {
        const raw = localStorage.getItem('valofab-studio-presets-v1') ?? localStorage.getItem('lightbox-manufacturing-presets-v1');
        if (raw) download(raw, 'Valofab_Profiles_Retained.json', 'application/json');
        if (confirm('A retained copy was downloaded. Start a fresh profile library? Existing jobs remain unchanged.')) persistLibrary(createPresetLibrary(), 'Fresh profile library saved.', true);
      } catch (error) {
        toast(error.message);
      }
    },
    defaultPreset: library.defaults?.[project.activeMode],
  };
  return (
    <Workspace.Provider value={context}>
      <header className="app-header" inert={!ready ? '' : undefined}>
        <a
          className="brand"
          href="#"
          onClick={e => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}>
          valofab<span>studio</span>
        </a>
        <div className="header-divider" />
        <Button icon="profile" active={rail} onClick={openRail} label={'Profiles'} />
        <div className="job-title">
          <button
            title="Rename job"
            disabled={busy}
            onClick={() => {
              const name = prompt('Job name', project.name);
              if (name?.trim()) {
                try {
                  store.transact('Rename job', p => {
                    p.name = name.trim().slice(0, 160);
                  });
                } catch (e) {
                  toast(e.message);
                }
              }
            }}>
            {project.name}
            <Icon name="down" size={13} />
          </button>
          <span className={`save-status ${saveStatus === 'error' ? 'error' : ''}`}>{saveStatus === 'saved' ? 'Saved on this device' : saveStatus === 'saving' || saveStatus === 'unsaved' ? 'Saving…' : saveStatus === 'loading' ? 'Opening…' : 'Not saved — download your job'}</span>
        </div>
        <div className="header-actions">
          <div className="button-group history-buttons">
            <IconButton icon="undo" label={`Undo${store.undoLabel ? ' ' + store.undoLabel : ''}`} disabled={!store.canUndo || busy} onClick={() => guard(store.undo)} />
            <IconButton icon="redo" label={`Redo${store.redoLabel ? ' ' + store.redoLabel : ''}`} disabled={!store.canRedo || busy} onClick={() => guard(store.redo)} />
          </div>
          <Button icon="plus" onClick={() => guard(() => setModal('new'))} label={'New'} />
          <Button icon="folder" onClick={() => guard(() => fileInput.current.click())} label={'Open'} />
          <IconButton icon="save" label={drafts.size ? 'Download committed job' : 'Download job'} onClick={backup} />
          <IconButton icon="clock" label="Saved versions and originals" onClick={() => guard(() => setModal('versions'))} />
          <IconButton icon="settings" label="Settings" active={settings} disabled={unsupportedJoint} onClick={openSettings} />
          <Button icon="download" variant="primary" onClick={() => guard(() => setModal('review'))} label={'Review & export'} />
        </div>
        {[
          [fileInput, '.json,.lightbox.json', 'project'],
          [dxfInput, '.dxf', 'dxf'],
        ].map(([ref, accept, type]) => (
          <input
            key={type}
            ref={ref}
            hidden
            type="file"
            accept={accept}
            onChange={event => {
              selectFile(event.target.files[0], type);
              event.target.value = '';
            }}
          />
        ))}
      </header>
      <div className={`app-layout ${rail ? 'rail-open' : ''} ${settings ? 'settings-open' : ''}`}>
        {rail && (
          <ProfileRail
            joint={editor.joint}
            onSelect={chooseProfile}
            onClose={() => setRail(false)}
            customProfiles={library.presets.filter(p => p.mode === project.activeMode && p.origin === 'custom').map(p => ({ ...p, joint: p.settings.joint }))}
            onSave={unsupportedJoint ? undefined : saveCustomProfile}
            defaultId={presetById(library, project.activeMode, library.defaults?.[project.activeMode])?.origin === 'built-in' ? presetById(library, project.activeMode, library.defaults?.[project.activeMode])?.settings.joint?.recipe : library.defaults?.[project.activeMode]}
            onDefault={setDefaultPreset}
          />
        )}
        <main className="workspace-main" inert={!ready ? '' : undefined}>
          {saveError && (
            <Notice tone="error">
              {saveError}
              <Button onClick={backup} label={'Download current job'} />
              <Button
                onClick={() => {
                  if (confirm('Reload the saved job? Download your current work first; unsaved edits will be discarded.')) location.reload();
                }}
                label="Reload saved copy"
              />
              <Button
                onClick={() => {
                  location.href = 'recovery.html';
                }}
                label={'Recovery'}
              />
            </Notice>
          )}
          {!!drafts.size && (
            <div className="draft-banner">
              <Icon name="warning" />
              <strong>
                {drafts.size} unfinished measurement{drafts.size !== 1 ? 's' : ''}
              </strong>
              {[...drafts].map(([key, d]) => (
                <span key={key}>
                  <button onClick={d.focus}>Edit {d.label}</button>
                  <button
                    onClick={() => {
                      d.discard?.();
                      setDraft(key, null);
                    }}>
                    Discard
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="workspace-heading">
            <div>
              <span className="eyebrow">{project.activeMode === 'box' ? 'Rectangular lightbox' : 'Illuminated letter'} / millimetres</span>
              <h1>{editor.joint ? recipes.find(r => r.id === editor.joint.recipe)?.name || 'Construction' : 'Design workspace'}</h1>
            </div>
            <div className="workspace-tools">
              <Button icon="layers" disabled={unsupportedJoint} onClick={() => guard(() => setModal('source'))} label={project.activeMode === 'box' ? 'Box dimensions' : 'Artwork & colors'} />
              <Button icon="grid" disabled={unsupportedJoint} onClick={() => guard(() => setModal('backing'))} label={'Backing & supports'} />
              <Button icon="light" disabled={unsupportedJoint} onClick={() => guard(() => setModal('lighting'))} label={'Lighting'} />
            </div>
          </div>
          <section
            className="source-strip"
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              if (e.dataTransfer.files.length !== 1) toast('Import one DXF at a time.');
              else selectFile(e.dataTransfer.files[0], 'dxf');
            }}>
            <div className="source-thumbnail">
              <PlanViewport loops={sourceLoops} compact identity={project.id + project.activeMode} label="Source" />
            </div>
            <div className="source-copy">
              <span className="eyebrow">{project.activeMode === 'box' ? 'Driving rectangle' : 'Source drawing'}</span>
              <strong>{project.activeMode === 'box' ? `${fmt(editor.boxWidth)} × ${fmt(editor.boxHeight)} mm` : `${sourceLoops.length} outline${sourceLoops.length !== 1 ? 's' : ''}`}</strong>
              <span className="small muted">{project.activeMode === 'box' ? 'One source for every part' : editor.isImported ? 'Native DXF · original coordinates' : 'Editable geometry · drawing units in mm'}</span>
            </div>
            {project.activeMode === 'box' ? (
              <div className="box-size-fields">
                {['Width', 'Height'].map(label => (
                  <NumberField key={label} label={label} disabled={unsupportedJoint} value={editor['box' + label]} min={50} max={3000} onCommit={value => commitField('box' + label, value, 'Change box ' + label.toLowerCase())} />
                ))}
              </div>
            ) : (
              <Button icon="folder" disabled={unsupportedJoint} onClick={() => guard(() => dxfInput.current.click())} label={'Import DXF'} />
            )}
            <span className="source-hint">{unsupportedJoint ? 'Original source retained · read only' : project.activeMode === 'letter' ? 'Drop a DXF here' : 'Width and height remain editable'}</span>
          </section>
          <section className="construction-card" id="construction">
            <div className="card-heading">
              <div>
                <span className="eyebrow">Shared construction</span>
                <h2>Driving section</h2>
              </div>
              <div className="button-group">
                <span className="badge">{editor.joint ? editor.joint.recipe.replaceAll('_', ' ') : 'Ordinary profile'}</span>
                {isCurrentJoint(editor.joint) && <IconButton icon="expand" label="Expand driving section" onClick={() => guard(() => setModal('section'))} />}
              </div>
            </div>
            {unsupportedJoint ? (
              <UnsupportedConstruction
                joint={editor.joint}
                backup={backup}
                onChoose={() => {
                  setRail(true);
                  setSettings(false);
                }}
              />
            ) : editor.joint ? (
              <SectionEditor joint={editor.joint} onChange={changeJoint} onExpand={() => guard(() => setModal('section'))} />
            ) : (
              <div className="empty-section">
                <div className="empty-section-icon">
                  <Icon name="profile" size={40} />
                </div>
                <h3>Choose how this lightbox is built</h3>
                <p>Select a profile to make its physical section the shared source of dimensions for every output.</p>
                <div className="button-row">
                  <Button
                    icon="profile"
                    variant="primary"
                    onClick={() => {
                      setRail(true);
                      if (innerWidth < 1100) setSettings(false);
                    }}
                    label={'Choose construction'}
                  />
                  <Button
                    onClick={() => {
                      setSettings(true);
                      if (innerWidth < 1100) setRail(false);
                    }}
                    label={'Edit ordinary offsets'}
                  />
                </div>
                <span className="small muted">This job retains its original {editor.activeProfile || 'Box'} settings.</span>
              </div>
            )}
          </section>
          <div className="section-heading-row">
            <div>
              <span className="eyebrow">Linked to the same section</span>
              <h2>Outputs</h2>
            </div>
            <span className="muted small">Preview · dimensions in mm</span>
          </div>
          <div className="output-grid">
            {outputs.map(output => (
              <OutputCard
                key={output.key + (output.colorGroup || '')}
                output={output}
                parts={output.parts || model.parts?.[output.key] || []}
                identity={project.id}
                disabled={unsupportedJoint}
                sectionLinked={!!editor.joint}
                onOpen={() => guard(() => setModal({ output: output.key, color: output.colorGroup }))}
              />
            ))}
          </div>
          {(model.issues || []).length > 0 && (
            <details className="geometry-details">
              <summary>
                {model.issues.length} geometry note{model.issues.length !== 1 ? 's' : ''}
              </summary>
              {model.issues.map((i, n) => (
                <p key={n}>{i.message || i.reason || String(i)}</p>
              ))}
            </details>
          )}
          {isCurrentJoint(editor.joint) && (
            <div className="inspection-banner">
              <Icon name="info" />
              <span>Joint profiles produce inspection drawings. Their cutting qualification is unchanged.</span>
              <button onClick={() => guard(() => commitField('joint', undefined, 'Use ordinary profile'))}>Use ordinary profile</button>
            </div>
          )}
          <footer className="workspace-footer">
            <span>valofab studio · local workspace</span>
            <span>Review dimensions and setup before fabrication.</span>
            <button onClick={() => setModal('about')}>About this build</button>
          </footer>
        </main>
        <Settings open={settings && !unsupportedJoint} onClose={() => setSettings(false)} />
      </div>
      {isCurrentJoint(editor.joint) && modal === 'section' && (
        <Modal title="Driving section" wide onClose={() => guard(() => setModal(null))}>
          <SectionEditor expanded joint={editor.joint} onChange={changeJoint} />
        </Modal>
      )}
      {!unsupportedJoint && modal === 'backing' && <BackingEditor onClose={() => setModal(null)} />}
      {!unsupportedJoint && modal === 'lighting' && <LightingEditor onClose={() => guard(() => setModal(null))} />}
      {!unsupportedJoint && modal === 'review' && <ShopReview onClose={() => guard(() => setModal(null))} />}
      {!unsupportedJoint && modal === 'source' && <SourceEditor onClose={() => guard(() => setModal(null))} />}
      {!unsupportedJoint && modal?.output && (
        <OutputDialog
          name={modal.output}
          color={modal.color}
          onClose={() => guard(() => setModal(null))}
          onEdit={target => {
            setModal(target === 'settings' ? null : target);
            if (target === 'settings') setSettings(true);
          }}
        />
      )}
      {unsupportedPanel && (
        <Modal title="Retained construction" onClose={() => setModal(null)}>
          <UnsupportedConstruction
            joint={editor.joint}
            backup={backup}
            onChoose={() => {
              setModal(null);
              setRail(true);
              setSettings(false);
            }}
          />
        </Modal>
      )}
      {modal === 'new' && (
        <Modal
          title="New job"
          onClose={() => {
            if (!busy) setModal(null);
          }}>
          <p>Creating a job first saves your current job and the new job on this device. Download a portable copy to keep the current job separately.</p>
          <div className="new-job-choices">
            {[
              ['letter', 'layers', 'Letter', 'Import your DXF artwork'],
              ['box', 'box', 'Box', 'Start with a 500 × 300 mm rectangle'],
            ].map(([mode, icon, title, description]) => (
              <button key={mode} disabled={busy} onClick={() => newJob(mode)}>
                <Icon name={icon} size={36} />
                <strong>{title}</strong>
                <span>{description}</span>
              </button>
            ))}
          </div>
          <Button icon="download" onClick={backup} label={'Download current job'} />
        </Modal>
      )}
      {modal === 'import' && fileCandidate && (
        <Modal
          title={fileCandidate.type === 'project' ? 'Open saved job' : 'Import drawing'}
          onClose={cancelImport}
          footer={
            <>
              <Button disabled={!!workerAbort.current?.activating} onClick={cancelImport} label={'Cancel'} />
              <Button variant="primary" disabled={busy || fileCandidate.phase !== 'ready'} onClick={acceptFile} label={busy ? (fileCandidate.type === 'project' ? 'Saving jobs…' : 'Reading geometry…') : fileCandidate.type === 'project' ? 'Open job' : 'Import supported geometry'} />
            </>
          }>
          <h3>{fileCandidate.name}</h3>
          {fileError && <Notice tone="error" label={fileError} />}
          {fileCandidate.phase !== 'ready' ? (
            <p>{fileCandidate.phase === 'reading' ? 'Reading the selected file…' : fileCandidate.phase === 'inspecting' ? 'Inspecting DXF entities…' : 'Select another file or cancel this import.'}</p>
          ) : fileCandidate.type === 'project' ? (
            <p>
              This opens <strong>{fileCandidate.portable.project.name}</strong> and replaces both the Letter and Box workspace.
            </p>
          ) : (
            <>
              {Object.keys(fileCandidate.inventory?.omissions || {}).length > 0 && (
                <Notice tone="warning">
                  Unsupported entities will be omitted:{' '}
                  {Object.entries(fileCandidate.inventory.omissions)
                    .map(([name, count]) => `${name} (${count})`)
                    .join(', ')}
                  .
                </Notice>
              )}
              <p>The drawing keeps its source coordinates. Existing source-bound supports, holes and lighting are replaced in one undoable edit.</p>
              <SelectField
                label="Drawing units"
                value={fileUnits}
                options={[
                  { value: 'mm', label: 'Millimetres' },
                  { value: 'cm', label: 'Centimetres' },
                  { value: 'm', label: 'Metres' },
                  { value: 'in', label: 'Inches' },
                  { value: 'ft', label: 'Feet' },
                ]}
                onChange={setFileUnits}
              />
              <Toggle checked={retainOriginal} onChange={setRetainOriginal} disabled={fileCandidate.size > 10 * 1024 * 1024} label={'Retain the original DXF with this job'} />
            </>
          )}
        </Modal>
      )}
      {modal === 'versions' && <VersionsDialog onClose={() => setModal(null)} backup={backup} />}
      {modal === 'about' && (
        <Modal title="About Valofab Studio" onClose={() => setModal(null)}>
          <p>A compact Valofab workspace with a shared profile and section model. All work stays in your browser and portable job files.</p>
          <p>The build preserves the original boundary between inspection drawings and qualified manufacturing output. Review and export checks run on the current job.</p>
          <div className="button-row">
            <Button onClick={backup} label={'Download job'} />
            <Button
              onClick={() => {
                location.href = 'recovery.html';
              }}
              label={'Open recovery'}
            />
          </div>
        </Modal>
      )}
      {toastMessage && (
        <div className="toast" role="status">
          {toastMessage}
          <button onClick={() => setToastMessage('')} aria-label="Dismiss">
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
    </Workspace.Provider>
  );
}

function UnsupportedConstruction({ joint, backup, onChoose }) {
  return (
    <div className="empty-section">
      <Icon name="profile" size={36} />
      <h3>Construction retained read only</h3>
      <p>
        This job uses <strong>{joint.recipe}</strong> revision <strong>{joint.revision}</strong>, which this build cannot interpret. Its original construction data remains unchanged in saved jobs. Derived previews and manufacturing exports are unavailable.
      </p>
      <div className="button-row">
        <Button icon="download" onClick={backup} label={'Download preserved job'} />
        <Button icon="profile" onClick={onChoose} label={'Choose another construction'} />
      </div>
    </div>
  );
}

function OutputCard({ output, parts, identity, disabled, sectionLinked, onOpen }) {
  return (
    <button className="output-card" disabled={disabled} onClick={onOpen}>
      <div className="output-card-title">
        <span className={`output-code ${output.key}`}>{output.code}</span>
        <div>
          <h3>{output.title}</h3>
          <span>{disabled ? 'Retained construction · preview unavailable' : output.subtitle}</span>
        </div>
        <Icon name="expand" size={15} />
      </div>
      <PartDrawing parts={parts} compact label={output.title} color={output.color} identity={identity + output.key + (output.colorGroup || '')} />
      <div className="output-card-bottom">
        <span>{disabled ? 'Unavailable for this revision' : `${parts.length} part${parts.length !== 1 ? 's' : ''}`}</span>
        <span>
          {sectionLinked ? 'Section linked' : 'Shared source'} <Icon name="link" size={12} />
        </span>
      </div>
    </button>
  );
}

function PartDrawing({ parts, ...props }) {
  return <PlanViewport loops={parts.flatMap(partsLoops)} guides={parts.flatMap(p => p.guides || [])} bores={parts.flatMap(p => p.bores || [])} {...props} />;
}

function OutputDialog({ name, color, onClose, onEdit }) {
  const { model, editor, project } = React.useContext(Workspace);
  const titles = { glass: 'Glass', backing: 'Backing', vinyl: 'Vinyl', supports: 'Rear supports' };
  const parts = color ? model.vinylColors?.find(group => group.color === color)?.parts || [] : model.parts?.[name] || [];
  const title = color ? `Vinyl · ${color}` : titles[name];
  return (
    <Modal
      title={title}
      wide
      onClose={onClose}
      footer={
        <>
          <span className="muted">Preview · current shared dimensions</span>
          <Button onClick={() => onEdit(name === 'backing' || name === 'supports' ? 'backing' : name === 'vinyl' ? 'source' : editor.joint ? 'section' : 'settings')}>
            Edit {name === 'glass' ? (editor.joint ? 'driving section' : 'ordinary construction') : name === 'vinyl' ? 'artwork & colors' : 'backing & supports'}
          </Button>
          <Button variant="primary" icon="download" onClick={() => onEdit('review')} label={'Review & export'} />
        </>
      }>
      <PartDrawing parts={parts} color={color} points={name === 'backing' ? (editor.pointLayout?.points || []).map(p => ({ ...p, markSize: editor.pointLayout.markSizeMm || 10 })) : []} label={title} identity={project.id + name + (color || '')} />
      {editor.joint && (
        <div className="output-lineage">
          {outputOrigins(editor.joint)
            .filter(o => (name === 'glass' ? o.code === 'A' || o.code === 'C' : name === 'backing' ? o.code === 'B' : o.group === 'outputs'))
            .map(o => (
              <div key={o.id}>
                <span className="badge">{o.code}</span>
                <strong>{o.label}</strong>
                <span>{o.source}</span>
                <code>{o.formula}</code>
                <span className="mono">{fmt(o.offset)} mm</span>
              </div>
            ))}
        </div>
      )}
    </Modal>
  );
}

function VersionsDialog({ onClose, backup }) {
  const { store, toast, guard, busy, setBusy, durableCheckpoint, restoreVersion, flush } = React.useContext(Workspace);
  const [name, setName] = useState('');
  const versionCommand = async (action, message, question) => {
    if (!guard() || (question && !confirm(question))) return;
    setBusy(true);
    try {
      await action();
      toast(message);
    } catch (error) {
      toast(error.message);
    } finally {
      setBusy(false);
    }
  };
  const versionAction = (kind, version) => {
    const { id, name } = version;
    const actions = {
      restore: {
        question: `Restore “${name}”? A recovery copy will be saved first.`,
        message: 'Saved version restored.',
        run: async () => {
          await restoreVersion(id);
          onClose();
        },
      },
      download: { message: 'Saved version downloaded.', run: () => download(serializePortable({ ...store.portable, ...version.snapshot, revisions: [] }, { kind: 'current' }), safeName(name) + '.lightbox.json', 'application/json') },
      delete: { question: `Delete saved version “${name}”? The current job and originals remain available.`, message: 'Saved version deleted.', run: () => store.deleteVersion(id, flush) },
    };
    const action = actions[kind];
    return versionCommand(action.run, action.message, action.question);
  };
  const originalName = asset => store.portable.provenance.imports.find(record => record.assetId === asset.id)?.displayName || 'original.dxf';
  return (
    <Modal
      title="Versions & original drawings"
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={<Button icon="download" onClick={backup} label={'Download full job'} />}>
      <FieldGroup title="Named versions">
        <div className="inline-form">
          <input aria-label="Version name" placeholder="Name this version…" value={name} onChange={e => setName(e.target.value)} maxLength={160} />
          <Button
            disabled={!name.trim() || busy}
            onClick={() =>
              versionCommand(async () => {
                await durableCheckpoint(name.trim());
                setName('');
              }, 'Version saved on this device.')
            }
            label={'Save version'}
          />
        </div>
        {[...store.versions].reverse().map(v => (
          <div className="version-row" key={v.id}>
            <div>
              <strong>{v.name}</strong>
              <span className="muted small">{new Date(v.savedAt).toLocaleString()}</span>
            </div>
            <Button disabled={busy} onClick={() => versionAction('restore', v)} label="Restore" />
            <Button icon="download" disabled={busy} label="Download version" onClick={() => versionAction('download', v)} />
            <IconButton icon="trash" label={`Delete version ${v.name}`} disabled={busy} onClick={() => versionAction('delete', v)} />
          </div>
        ))}
        {!store.versions.length && <p className="muted">No named versions yet.</p>}
      </FieldGroup>
      <FieldGroup title="Retained original drawings">
        {store.portable.provenance.assets.map(asset => (
          <div className="version-row" key={asset.id}>
            <div>
              <strong>{originalName(asset)}</strong>
              <span className="small muted">{asset.byteLength} bytes</span>
            </div>
            <Button icon="download" onClick={() => download(decodeBase64(asset.bytesBase64), originalName(asset), 'application/dxf')} label="Download" />
          </div>
        ))}
        {!store.portable.provenance.assets.length && <p className="muted">No original DXF bytes have been retained in this job.</p>}
      </FieldGroup>
    </Modal>
  );
}
