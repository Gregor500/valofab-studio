import React, { useState } from 'react';
import processFields from './processFields.json';
import { useWorkspace, Button, IconButton, Fields, NumberField, SelectField, Toggle, FieldGroup } from './shared.jsx';

export function legacySettings(editor, mode) {
  return mode === 'letter' ? editor.profiles?.[editor.activeProfile || 'P6'] || {} : editor;
}
export default function Settings({ open, onClose }) {
  const { project, editor, commitEditor, saveCustomProfile, presets, applyPreset, defaultPreset, setDefaultPreset, managePreset, presetError, recoverPresets } = useWorkspace();
  const [custom, setCustom] = useState({});
  const [selectedId, setSelectedId] = useState('');
  const selectedPreset = presets.find(p => p.id === selectedId);
  const mode = project.activeMode, legacy = legacySettings(editor, mode);
  const set = (key, value) =>
    commitEditor(`Change ${key}`, e => {
      e[key] = value;
    });
  const setLegacy = (key, value) =>
    commitEditor(`Change ${key}`, e => {
      legacySettings(e, mode)[key] = value;
    });
  const group = (title, fields, values = editor, onChange = set) => (
    <FieldGroup title={title}>
      <Fields values={values} fields={fields} onChange={onChange} />
    </FieldGroup>
  );
  const corner = legacy.chamferLength === 0 && legacy.cornerTreatment?.kind !== 'fillet' ? 'none' : legacy.cornerTreatment?.kind || 'chamfer';
  const material = (key, customKey) => (
    <Fields
      values={{ ...editor, [key]: custom[key] || editor[customKey]?.trim() ? 'Custom' : editor[key] }}
      columns={false}
      fields={[key, ...(custom[key] || editor[customKey]?.trim() ? [customKey] : [])]}
      onChange={(field, value) => {
        if (field === key && value === 'Custom') {
          setCustom(s => ({ ...s, [key]: true }));
          return;
        }
        setCustom(s => ({ ...s, [key]: false }));
        commitEditor('Change material label', e => {
          if (field === key) {
            e[key] = value;
            e[customKey] = '';
          } else e[customKey] = value;
        });
      }}
    />
  );
  return (
    <aside className={`settings-drawer ${open ? 'open' : ''}`} aria-hidden={!open} inert={!open ? '' : undefined}>
      <div className="drawer-header">
        <h2>Settings</h2>
        <IconButton icon="close" label="Close settings" onClick={onClose} />
      </div>
      <div className="drawer-body">
        <FieldGroup title="Saved profiles">
          {presetError && (
            <>
              <p role="alert">Saved profiles could not be read: {presetError}</p>
              <Button onClick={recoverPresets} label="Download and recover profile library" />
            </>
          )}
          {presets.length > 0 && (
            <SelectField
              label="My profiles"
              value={selectedPreset?.id || ''}
              options={[{ value: '', label: 'Choose a saved profile…' }, ...presets.map(p => ({ value: p.id, label: p.name + (p.id === defaultPreset ? ' ★' : '') }))]}
              onChange={id => {
                setSelectedId(id);
                if (id) applyPreset(id);
              }}
            />
          )}
          <Button icon="plus" onClick={() => saveCustomProfile()} label={'Save current as a profile'} />
          {selectedPreset?.origin === 'custom' && (
            <div className="button-row">
              <Button onClick={() => managePreset(selectedId)} label="Update saved profile" />
              <Button onClick={() => managePreset(selectedId, true)} label="Delete saved profile" />
            </div>
          )}
          {defaultPreset && <Button onClick={() => setDefaultPreset(null)} label="Clear new-job default" />}
        </FieldGroup>
        {editor.joint ? (
          <FieldGroup title="Construction">
            <div className="profile-summary">
              <span className="badge">{editor.joint.recipe.replaceAll('_', ' ')}</span>
              <p>The section controls the sheet thicknesses, depth, seats and fits.</p>
              <details>
                <summary>Measured process records</summary>
                <p className="small muted">Supplier and workshop measurements. These records do not qualify joint cutting.</p>
                <Fields
                  columns={false}
                  values={editor.jointProcess || {}}
                  fields={processFields.filter(field => field.recipes.includes(editor.joint.recipe)).map(({ recipes, ...field }) => field)}
                  onChange={(key, value) =>
                    commitEditor('Edit measured process record', e => {
                      e.jointProcess = { ...Object.fromEntries(processFields.filter(field => field.recipes.includes(e.joint.recipe)).map(field => [field.key, null])), ...e.jointProcess, recipe: e.joint.recipe, revision: 1, [key]: value };
                    })
                  }
                />
              </details>
              <Button
                icon="profile"
                onClick={() => {
                  onClose();
                  document.getElementById('construction')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
                label={'Edit section'}
              />
            </div>
          </FieldGroup>
        ) : (
          <>
            <FieldGroup title="Ordinary construction">
              {mode === 'letter' && <SelectField label="Profile" value={editor.activeProfile || 'P6'} options={['P6', 'P8']} onChange={v => set('activeProfile', v)} />}
              <Fields values={legacy} fields={['glassOffset', 'backingOffset']} onChange={setLegacy} />
              <SelectField
                label="Corners"
                value={corner}
                options={[
                  { value: 'none', label: 'None' },
                  { value: 'chamfer', label: 'Chamfer' },
                  { value: 'fillet', label: 'Circular fillet' },
                ]}
                onChange={value =>
                  commitEditor('Change corner treatment', e => {
                    const target = legacySettings(e, mode);
                    target.cornerTreatment = { ...target.cornerTreatment, kind: value === 'none' ? 'chamfer' : value };
                    if (value === 'none') target.chamferLength = 0;
                  })
                }
              />
              {legacy.cornerTreatment?.kind === 'fillet' ? (
                <NumberField label="Fillet radius" value={legacy.cornerTreatment.radiusMm} min={0} max={2000} onCommit={v => setLegacy('cornerTreatment', { ...legacy.cornerTreatment, radiusMm: v })} />
              ) : (
                <Fields values={legacy} fields={['chamferLength']} onChange={setLegacy} />
              )}
              <SelectField
                label="Glass relation"
                value={legacy.glassRelation || 'fixed-finished'}
                options={[
                  { value: 'fixed-finished', label: 'Fixed finished' },
                  { value: 'pure-offset', label: 'Pure parallel offset' },
                ]}
                onChange={v => setLegacy('glassRelation', v)}
              />
              <Fields values={editor} fields={['materialThickness', 'sideDepth', 'sideThickness']} onChange={set} />
            </FieldGroup>
            <FieldGroup title="Machining">
              <Fields values={editor} fields={['glassRouterBitDiameter', 'backingRouterBitDiameter']} onChange={set} />
              <Toggle checked={editor.glassRouterLinkedToChamfer} onChange={v => set('glassRouterLinkedToChamfer', v)} label={'Link glass router to chamfer'} />
              <Fields
                values={editor.glassMachining}
                fields={[
                  'rebateDepthMm',
                  {
                    key: 'rebateFace',
                    label: 'Rebate face',
                    type: 'select',
                    options: [
                      { value: 'unresolved', label: 'Unconfirmed' },
                      { value: 'rear', label: 'Rear face' },
                    ],
                  },
                ]}
                onChange={(key, value) => set('glassMachining', { ...editor.glassMachining, [key]: value, confirmation: 'unconfirmed' })}
              />
              <Toggle checked={editor.isCutDepthThrough} onChange={v => set('isCutDepthThrough', v)} label={'Backing through cut'} />
              {!editor.isCutDepthThrough && <Fields values={editor} fields={['cutDepth']} onChange={set} />}
              <Toggle checked={editor.isAttachmentTrimCutDepthHalf} onChange={v => set('isAttachmentTrimCutDepthHalf', v)} label={'Attachment depth: half stock'} />
              {!editor.isAttachmentTrimCutDepthHalf && <Fields values={editor} fields={['attachmentTrimCutDepth']} onChange={set} />}
              <Fields values={editor} fields={['attachmentTrimRouterBitDiameter']} onChange={set} />
            </FieldGroup>
          </>
        )}
        <FieldGroup title="Material labels">
          {material('glassType', 'customGlassType')}
          {material('materialColor', 'customMaterialColor')}
        </FieldGroup>
        {group('Rear supports', ['rearFrameProfileWidth', 'rearFrameHoleSpacing', 'rearFrameEdgeClearance'])}
        {group('Workspace', ['workArea'])}
      </div>
    </aside>
  );
}
