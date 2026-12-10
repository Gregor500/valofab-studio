import React, { useState } from 'react';
import { Disclosure, useWorkspace, Fields, NumberField, SelectField, Button, Toggle, uid } from './shared.jsx';
import lightingFields from './lightingFields.json';
import { retainEntryAnchors } from '../lighting/retained.js';
import { canonicalJSON } from '../lighting/digest.js';

const replace = (rows, index, next) => rows.flatMap((row, i) => (i === index ? (next ? [next] : []) : [row]));
function Points({ values, onChange, min = 0, max = 256 }) {
  return (
    <>
      {values.map((point, index) => (
        <div className="field-grid" key={index}>
          <Fields values={point} fields={lightingFields.xy} onChange={(key, value) => onChange(replace(values, index, { ...point, [key]: value }))} />
          <Button disabled={values.length <= min} onClick={() => onChange(replace(values, index, null))}>
            Remove point {index + 1}
          </Button>
        </div>
      ))}
      <Button disabled={values.length >= max} onClick={() => onChange([...values, { x: values.at(-1)?.x ?? 0, y: values.at(-1)?.y ?? 0 }])} label={'Add waypoint'} />
    </>
  );
}
function Records({ title, values, onChange, create, limit = 128, children }) {
  return (
    <Disclosure title={title + ' (' + values.length + ')'}>
      {values.map((row, index) => (
        <Disclosure key={row.id} open title={row.label || row.id}>
          {children(row, next => onChange(replace(values, index, next)), index)}
          <Button onClick={() => onChange(replace(values, index, null))} label={'Remove record'} />
        </Disclosure>
      ))}
      <Button disabled={!create || values.length >= limit} onClick={() => onChange([...values, create()])}>
        Add {title.toLowerCase()}
      </Button>
    </Disclosure>
  );
}
export default function LightingAdvanced({ parts, lighting, members = lighting.members, onChange, wireSettings, setWireSetting }) {
  const { editor, commitField, store } = useWorkspace();
  const [authority, setAuthority] = useState(''), [cap, setCap] = useState(null), [sourceDraft, setSourceDraft] = useState(null);
  const envelope = sourceDraft?.value ?? lighting.source.envelope ?? { x: null, y: null, width: null, height: null };
  const sourceConflict = !!sourceDraft && (sourceDraft.revision !== store.revision || sourceDraft.base !== canonicalJSON(lighting.source.envelope));
  const owners = parts.map(part => ({ value: part.componentId ?? part.id, label: part.name || part.id }));
  const partSelect = (row, put) => <SelectField label="Backing owner" value={row.componentId} options={owners} onChange={componentId => put({ ...row, componentId })} />;
  const set = (key, value) => onChange({ ...lighting, [key]: value, acceptedDigest: null }, 'Edit retained LED ' + key);
  const source = (key, value) => set('source', { ...lighting.source, [key]: value });
  const installation = (key, value) => commitField(['installation', key], value, 'Edit NONCUT installation reference');
  const modules = lighting.modules.map(module => ({ value: module.id, label: module.label }));
  const holes = editor.backingEntries.holes.map((hole, i) => ({ value: hole.id, label: 'Cable hole ' + (i + 1) }));
  const endpoint = (value, put) => (
    <>
      <SelectField
        label="Endpoint type"
        value={value.kind}
        options={['source', 'free', ...(modules.length ? ['module'] : []), ...(holes.length ? ['hole'] : [])]}
        onChange={kind => put(kind === 'source' ? { kind } : kind === 'free' ? { kind, point: { x: 0, y: 0 } } : { kind, id: (kind === 'module' ? modules : holes)[0].value })}
      />
      {value.kind === 'free' ? (
        <Fields values={value.point} fields={lightingFields.xy} onChange={(key, v) => put({ ...value, point: { ...value.point, [key]: v } })} />
      ) : (
        value.kind !== 'source' && <SelectField label="Endpoint reference" value={value.id} options={value.kind === 'module' ? modules : holes} onChange={id => put({ ...value, id })} />
      )}
    </>
  );
  return (
    <Disclosure title="Advanced placement & installation">
      <Disclosure title="Component quotas">
        <Fields
          values={lighting.componentCounts}
          fields={owners.map(part => ({ key: part.value, label: part.label + ' · count', unit: '', nullable: true, min: 0, step: 1 }))}
          columns={false}
          onChange={(key, value) => {
            const counts = { ...lighting.componentCounts };
            value === null ? delete counts[key] : (counts[key] = value);
            return set('componentCounts', counts);
          }}
        />
        <Button onClick={() => set('excludedSeatKeys', [])} label={'Reset deleted-seat exclusions'} />
      </Disclosure>
      <Records
        title="Authored placement curves"
        values={lighting.authoredCurves}
        onChange={curves => set('authoredCurves', curves)}
        limit={5000}
        create={
          owners.length
            ? () => ({
                id: uid('curve'),
                componentId: owners[0].value,
                points: [
                  { x: 0, y: 0 },
                  { x: 100, y: 0 },
                ],
              })
            : null
        }>
        {(curve, put) => (
          <>
            {partSelect(curve, put)}
            <Points values={curve.points} min={2} max={50000} onChange={points => put({ ...curve, points })} />
            <Button onClick={() => set('distribution', 'authored-curve')} label={'Use authored-curve distribution'} />
          </>
        )}
      </Records>
      <Records title="Manual strands" values={lighting.strands} onChange={strands => set('strands', strands)} limit={10000} create={() => ({ id: uid('strand'), moduleIds: [], waypoints: [], locked: true })}>
        {(strand, put) => (
          <>
            <Toggle checked={strand.locked} onChange={locked => put({ ...strand, locked })} label={'Lock strand membership and order'} />
            {strand.moduleIds.map((id, index) => (
              <div className="data-row" key={id}>
                <span>
                  {index + 1} · {modules.find(module => module.value === id)?.label || id}
                </span>
                <Button
                  disabled={!index}
                  onClick={() => {
                    const ids = [...strand.moduleIds];
                    [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
                    put({ ...strand, moduleIds: ids });
                  }}
                  label={'Move earlier'}
                />
                <Button onClick={() => put({ ...strand, moduleIds: strand.moduleIds.filter(value => value !== id) })} label={'Remove LED'} />
              </div>
            ))}
            <SelectField
              label="Append LED to strand"
              value=""
              options={[{ value: '', label: 'Choose unassigned LED' }, ...modules.filter(module => !lighting.strands.some(row => row.moduleIds.includes(module.value)))]}
              onChange={id => id && put({ ...strand, moduleIds: [...strand.moduleIds, id] })}
            />
            <Points values={strand.waypoints} max={10000} onChange={waypoints => put({ ...strand, waypoints })} />
          </>
        )}
      </Records>
      <Records
        title="Entry anchors"
        values={lighting.entries}
        limit={5000}
        onChange={entries => onChange(retainEntryAnchors({ ...lighting, acceptedDigest: null }, entries, members), 'Edit retained entry anchors')}
        create={
          members.length
            ? () => {
                const member = members[0];
                return {
                  id: uid('anchor'),
                  memberId: member.id,
                  lineageRoot: member.lineageRoot,
                  sourceT: (member.parameterInterval[0] + member.parameterInterval[1]) / 2,
                  sectionFace: member.sectionFace,
                  z: member.z,
                  revision: member.revision,
                  locked: true,
                  glandAuthority: null,
                  approvalDigest: null,
                };
              }
            : null
        }>
        {(entry, put) => (
          <>
            <SelectField
              label="Finished member"
              value={entry.memberId}
              options={members.map(member => ({ value: member.id, label: member.id }))}
              onChange={id => {
                const member = members.find(member => member.id === id);
                put({ ...entry, memberId: id, lineageRoot: member.lineageRoot, revision: member.revision, sourceT: (member.parameterInterval[0] + member.parameterInterval[1]) / 2, approvalDigest: null });
              }}
            />
            <Fields values={entry} fields={lightingFields.entryAnchor} onChange={(key, value) => put({ ...entry, [key]: value, approvalDigest: null })} />
            <Toggle checked={entry.locked} onChange={locked => put({ ...entry, locked, approvalDigest: null })} label={'Lock anchor'} />
          </>
        )}
      </Records>
      <Records
        title="Installation routes"
        values={editor.installation.routes}
        onChange={routes => installation('routes', routes)}
        create={owners.length ? () => ({ id: uid('route'), componentId: owners[0].value, start: { kind: 'source' }, end: { kind: 'free', point: { x: 0, y: 0 } }, waypoints: [], provenance: { kind: 'operator', method: null }, label: 'Route' }) : null}>
        {(route, put) => (
          <>
            {partSelect(route, put)}
            <Fields values={route} fields={lightingFields.label} onChange={(key, value) => put({ ...route, [key]: value })} />
            <p className="small">Start</p>
            {endpoint(route.start, start => put({ ...route, start }))}
            <p className="small">End</p>
            {endpoint(route.end, end => put({ ...route, end }))}
            <Points values={route.waypoints} onChange={waypoints => put({ ...route, waypoints })} />
          </>
        )}
      </Records>
      <Records
        title="Equipment references"
        values={editor.installation.componentMarks}
        onChange={marks => installation('componentMarks', marks)}
        create={owners.length ? () => ({ id: uid('equipment'), componentId: owners[0].value, x: 0, y: 0, widthMm: null, heightMm: null, label: 'Unknown equipment envelope' }) : null}>
        {(mark, put) => (
          <>
            {partSelect(mark, put)}
            <Fields values={mark} fields={lightingFields.equipment} onChange={(key, value) => put({ ...mark, [key]: value })} />
          </>
        )}
      </Records>
      <Records
        title="Permitted external corridors"
        values={wireSettings.externalLinks}
        onChange={links => setWireSetting('externalLinks', links)}
        create={authority.trim() && modules.length ? () => ({ id: uid('corridor'), fromModuleId: null, toModuleId: modules[0].value, waypoints: [], authority: authority.trim() }) : null}>
        {(link, put) => (
          <>
            <SelectField label="Corridor from" value={link.fromModuleId || ''} options={[{ value: '', label: 'Selected cable entry' }, ...modules]} onChange={id => put({ ...link, fromModuleId: id || null })} />
            <SelectField label="Corridor to" value={link.toModuleId} options={modules} onChange={id => put({ ...link, toModuleId: id })} />
            <Fields values={link} fields={lightingFields.authority} onChange={(key, value) => put({ ...link, [key]: value })} />
            <Points values={link.waypoints} onChange={waypoints => put({ ...link, waypoints })} />
          </>
        )}
      </Records>
      <label className="text-field">
        <span>New corridor permission / source</span>
        <input aria-label="New corridor permission" value={authority} onChange={event => setAuthority(event.target.value)} />
      </label>
      <Disclosure title="Power-source envelope & caps">
        <p className="small muted">Supply dimensions are user-supplied facts. All four values are required to apply the envelope.</p>
        <Fields values={envelope} fields={lightingFields.sourceEnvelope} onChange={(key, value) => setSourceDraft({ value: { ...envelope, [key]: value }, base: sourceDraft?.base ?? canonicalJSON(lighting.source.envelope), revision: sourceDraft?.revision ?? store.revision })} />
        <Button
          disabled={sourceConflict || !Object.values(envelope).every(Number.isFinite) || envelope.width <= 0 || envelope.height <= 0}
          onClick={() => {
            if (!sourceConflict && source('envelope', envelope)?.ok) setSourceDraft(null);
          }}
          label={'Apply supplied source envelope'}
        />
        {sourceDraft && <Button onClick={() => setSourceDraft(null)} label={sourceConflict ? 'Source changed elsewhere · discard draft' : 'Discard source draft'} />}
        <Button onClick={() => source('envelope', null)} label={'Mark source envelope unknown'} />
        {lighting.source.applicableCapsW.map((value, index) => (
          <div className="data-row" key={index}>
            <NumberField
              label={'Capacity cap ' + (index + 1)}
              value={value}
              unit="W"
              min={0.00001}
              onCommit={value =>
                source(
                  'applicableCapsW',
                  lighting.source.applicableCapsW.map((old, i) => (i === index ? value : old)),
                )
              }
            />
            <Button
              onClick={() =>
                source(
                  'applicableCapsW',
                  lighting.source.applicableCapsW.filter((_, i) => i !== index),
                )
              }
              label={'Remove cap'}
            />
          </div>
        ))}
        <NumberField label="Additional capacity cap" value={cap} nullable unit="W" min={0.00001} onCommit={setCap} />
        <Button
          disabled={cap === null || lighting.source.applicableCapsW.length >= 100}
          onClick={() => {
            source('applicableCapsW', [...lighting.source.applicableCapsW, cap]);
            setCap(null);
          }}
          label={'Add supplied capacity cap'}
        />
      </Disclosure>
    </Disclosure>
  );
}
