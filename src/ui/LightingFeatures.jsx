import React, { useState } from 'react';
import { engineeringDigest } from '../lighting/digest.js';
import { useWorkspace, Button, Toggle, SelectField, Fields, FieldGroup, uid } from './shared.jsx';
import lightingFields from './lightingFields.json';

const measurements = (record, fields, change) => <Fields values={record} fields={fields} onChange={(key, value) => change({ ...record, [key]: value })} />;
const textField = (label, value, commit) => (
  <label className="text-field">
    <span className="field-label">{label}</span>
    <input aria-label={label} key={value} defaultValue={value} onBlur={event => commit(event.target.value.trim())} />
  </label>
);

export default function LightingFeatures({ parts, pending, onApply }) {
  const { editor, commitEditor } = useWorkspace();
  const [authority, setAuthority] = useState('');
  const request = editor.ledManufacturing?.request || { marks: !!editor.ledEngraving.enabled, mounting: false, cable: false };
  const change = next =>
    commitEditor('Edit Backing LED feature request', draft => {
      draft.ledManufacturing = { version: 1, request: { ...next, ...(next.omissions ? { omissions: next.omissions.filter(row => !next[row.family]) } : {}) }, applied: draft.ledManufacturing?.applied || null };
      draft.ledEngraving = { ...draft.ledEngraving, enabled: next.marks, faceConfirmed: false };
    });
  const updateRow = (family, index, row) => change({ ...request, [family]: (request[family] || []).flatMap((value, i) => (i === index ? (row ? [row] : []) : [value])) });
  const products = [...new Map((editor.lighting.modules.length ? editor.lighting.modules.map(module => module.product) : [editor.lighting.product]).map(product => [engineeringDigest(product), product])).entries()];
  const available = products.find(([key]) => !(request.mountingRecipes || []).some(recipe => recipe.productKey === key));
  const partOptions = parts.map(part => ({ value: part.componentId ?? part.id, label: part.name || part.id }));
  return (
    <details>
      <summary>Apply physical features to Backing</summary>
      <FieldGroup title="Selected Backing operations">
        {[
          ['marks', 'Placement engraving'],
          ['mounting', 'LED mounting holes'],
          ['cable', 'Cable openings'],
        ].map(([key, label]) => (
          <Toggle key={key} checked={request[key]} onChange={value => change({ ...request, [key]: value })} label={label} />
        ))}
        <p className="small muted">Apply freezes the saved poses, products and supplied feature facts. Later changes retain the old application as stale.</p>
        {['marks', 'mounting', 'cable']
          .filter(family => !request[family])
          .map(family => (
            <React.Fragment key={family}>
              {textField(`Reason for omitting ${family}`, request.omissions?.find(row => row.family === family)?.reason || '', reason => change({ ...request, omissions: [...(request.omissions || []).filter(row => row.family !== family), ...(reason ? [{ family, reason }] : [])] }))}
            </React.Fragment>
          ))}
        <Button variant="primary" disabled={pending || (!Object.values(request).some(value => value === true) && !editor.ledManufacturing?.applied)} onClick={onApply} label={'Apply to Backing'} />
        <Toggle
          checked={editor.ledEngraving.faceConfirmed}
          onChange={value =>
            commitEditor('Confirm INNER mounting face', draft => {
              draft.ledEngraving.faceConfirmed = value;
            })
          }
          label={'INNER mounting face confirmed'}
        />
        {editor.ledManufacturing?.applied && <p className="small muted">{editor.ledManufacturing.applied.modules.length} frozen module operands. Currentness and complete feature admission are checked again on export.</p>}
      </FieldGroup>
      {request.mounting && (
        <FieldGroup title="Product mounting recipes">
          <p className="small muted">Mechanical holes require a measured pattern for the exact saved product. Adhesive mounting creates no holes.</p>
          {(request.mountingRecipes || []).map((recipe, index) => {
            const put = value => updateRow('mountingRecipes', index, value);
            const putPoint = (pointIndex, point) => put({ ...recipe, points: recipe.points.flatMap((value, i) => (i === pointIndex ? (point ? [point] : []) : [value])) });
            return (
              <details key={recipe.id} open>
                <summary>{products.find(([key]) => key === recipe.productKey)?.[1].name || 'Saved product recipe'}</summary>
                <SelectField label="Matched product" value={recipe.productKey} options={products.map(([key, product]) => ({ value: key, label: product.name }))} onChange={value => put({ ...recipe, productKey: value })} />
                {textField('Recipe source', recipe.authority.source, value => put({ ...recipe, authority: { ...recipe.authority, source: value } }))}
                <SelectField label="Authority" value={recipe.authority.kind} options={['manufacturer', 'operator-supplied']} onChange={value => put({ ...recipe, authority: { ...recipe.authority, kind: value } })} />
                <SelectField label="Mounting method" value={recipe.method} options={['unknown', 'adhesive-no-hole', 'mechanical']} onChange={value => put({ ...recipe, method: value, points: value === 'mechanical' ? recipe.points : [] })} />
                {recipe.method === 'mechanical' && (
                  <>
                    <Toggle checked={recipe.datum !== null} onChange={value => put({ ...recipe, datum: value ? 'module-centre-x-length-y-width' : null })} label={'Pattern datum: module centre, X along length'} />
                    {recipe.points.map((point, pointIndex) => (
                      <details key={point.key} open>
                        <summary>Mounting point {pointIndex + 1}</summary>
                        {measurements(point, lightingFields.mounting, value => putPoint(pointIndex, value))}
                        <SelectField label="Operation" value={point.operation} options={['drill-through', 'cut-through']} onChange={value => putPoint(pointIndex, { ...point, operation: value })} />
                        <Button onClick={() => putPoint(pointIndex, null)} label={'Remove mounting point'} />
                      </details>
                    ))}
                    <Button
                      disabled={recipe.points.length >= 8}
                      onClick={() => put({ ...recipe, points: [...recipe.points, { key: uid('mount'), x: null, y: null, diameterMm: null, installationDiameterMm: null, interfaceDiameterMm: null, edgeClearanceMm: null, minWallMm: null, peerClearanceMm: null, operation: 'drill-through' }] })}
                      label={'Add mounting point'}
                    />
                  </>
                )}
                <Button onClick={() => put(null)} label={'Remove recipe'} />
              </details>
            );
          })}
          <label className="text-field">
            <span className="field-label">New recipe source / drawing</span>
            <input aria-label="New recipe source" value={authority} onChange={event => setAuthority(event.target.value)} />
          </label>
          <Button
            disabled={!available || !authority.trim()}
            onClick={() => {
              change({ ...request, mountingRecipes: [...(request.mountingRecipes || []), { id: uid('recipe'), version: '1', productKey: available[0], authority: { kind: 'operator-supplied', source: authority.trim() }, method: 'unknown', datum: null, points: [] }] });
              setAuthority('');
            }}
            label={'Add product recipe'}
          />
        </FieldGroup>
      )}
      {request.cable && (
        <FieldGroup title="Cable feature requests">
          {(request.cableRequests || []).map((entry, index) => {
            const put = value => updateRow('cableRequests', index, value);
            return (
              <details key={entry.id} open>
                <summary>Cable opening {index + 1}</summary>
                {entry.kind === 'existing-manual-hole' ? (
                  <SelectField
                    label="Existing manual hole"
                    value={entry.holeId}
                    options={[{ value: '', label: 'Choose an existing cable hole' }, ...(editor.backingEntries.holes || []).map((hole, i) => ({ value: hole.id, label: 'Manual hole ' + (i + 1) }))]}
                    onChange={value => put({ ...entry, holeId: value })}
                  />
                ) : (
                  <>
                    <SelectField label="Backing part" value={entry.componentId} options={partOptions} onChange={value => put({ ...entry, componentId: value })} />
                    {measurements(entry, lightingFields.cable, put)}
                    <Toggle checked={entry.installationUnknown} onChange={value => put({ ...entry, installationUnknown: value })} label={'Installation envelope is unknown'} />
                    <SelectField label="Opening ownership" value={entry.activity} options={['led-owned', 'independent']} onChange={value => put({ ...entry, activity: value })} />
                  </>
                )}
                <Button onClick={() => put(null)} label={'Remove cable request'} />
              </details>
            );
          })}
          <Button disabled={(request.cableRequests?.length || 0) >= 32} onClick={() => change({ ...request, cableRequests: [...(request.cableRequests || []), { id: uid('cable'), kind: 'existing-manual-hole', holeId: '' }] })} label={'Reference an existing hole'} />
          <Button
            disabled={!parts.length || (request.cableRequests?.length || 0) >= 32}
            onClick={() =>
              change({
                ...request,
                cableRequests: [
                  ...(request.cableRequests || []),
                  { id: uid('cable'), kind: 'backing-point', componentId: partOptions[0].value, face: 'inner-mounting', x: null, y: null, diameterMm: null, clearanceMm: null, installationDiameterMm: null, installationUnknown: false, activity: 'led-owned' },
                ],
              })
            }
            label={'Add measured cable opening'}
          />
        </FieldGroup>
      )}
    </details>
  );
}
