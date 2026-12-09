import facts from './shopFields.json';
import React, { useEffect, useRef, useState } from 'react';
import { preparePacket, makeZip } from '../export/index.js';
import { hashBytes } from '../geometry/digest.js';
import { serializePortable } from '../project/index.js';
import { shopDocuments, shopParts } from './shopDocuments.js';
import { useWorkspace, Modal, Button, IconButton, Icon, NumberField, Fields, SelectField, Toggle, FieldGroup, Notice, download, safeName, clone, uid, fmt } from './shared.jsx';

export default function ShopReview({ onClose }) {
  const { project, editor, model, store, commitEditor, toast, guard, setBusy } = useWorkspace();
  const [purpose, setPurpose] = useState('geometry');
  const [portable, setPortable] = useState('full');
  const [packet, setPacket] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [warnings, setWarnings] = useState([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [openFacts, setOpenFacts] = useState(false);
  const abort = useRef();
  const revision = useRef(-1);
  const isJoint = !!editor.joint;
  const isDraft = purpose === 'draft';
  const scope = isDraft ? 'draft' : isJoint ? 'inspection' : 'production';
  const parts = Object.entries(model.parts || {})
    .filter(([key]) => ['glass', 'backing', 'vinyl', 'supports'].includes(key))
    .flatMap(([family, list]) => list.map(part => ({ ...part, family })));
  const roster = shopParts(project, model);
  const packingTargets = roster.filter(part => part.physical).map(part => part.partId);
  const targetOptions = roster.map(part => ({ value: part.partId, label: `${part.role} · ${part.componentId}` }));
  useEffect(() => {
    abort.current?.abort();
    setPacket(null);
    setConfirmed(false);
    setWarnings([]);
    setAcknowledged(false);
  }, [project.updatedAt, purpose, portable]);
  useEffect(
    () => () => {
      abort.current?.abort();
      setBusy(false);
    },
    [],
  );
  const prepare = async () => {
    if (!guard()) return;
    if (!['geometry', 'draft'].includes(purpose) && !(editor.shop.orderQuantity > 0)) {
      setError('Enter an order quantity for fabrication documents.');
      setOpenFacts(true);
      return;
    }
    if (!['geometry', 'draft'].includes(purpose) && !confirmed) {
      setError('Confirm the displayed millimetre dimensions before preparing the selected shop documents.');
      return;
    }
    setPending(true);
    setBusy(true);
    setError('');
    setPacket(null);
    abort.current = new AbortController();
    const expected = store.revision;
    try {
      const prepared = isDraft ? { geometry: model, files: [], manifest: { format: 'valofab-delivery-v1', scope: 'draft', verification: [] } } : await preparePacket(project, { scope, signal: abort.current.signal });
      if (store.revision !== expected) throw Error('The job changed before review completed. Prepare the current job.');
      const currentWarnings = (prepared.geometry.issues || [])
        .filter(issue => issue.severity === 'warning')
        .map(issue => issue.message || issue.reason || issue.code || 'Geometry warning')
        .sort();
      if (!['geometry', 'draft'].includes(purpose) && currentWarnings.length && (!acknowledged || JSON.stringify(currentWarnings) !== JSON.stringify(warnings))) {
        setWarnings(currentWarnings);
        setAcknowledged(false);
        throw Error('Acknowledge the current review warnings before releasing shop documents.');
      }
      const encode = new TextEncoder();
      const files = prepared.files.filter(f => !f.name.endsWith('.valofab.json') && f.name !== 'manifest.json');
      files.push({ name: safeName(project.name) + '.lightbox.json', bytes: encode.encode(serializePortable(store.portable, { kind: portable })), mime: 'application/json' });
      const documents = purpose === 'geometry' ? null : shopDocuments(project, prepared.geometry, { purpose: isDraft ? 'all' : purpose, draft: isDraft });
      if (documents?.findings.length && !isDraft) {
        setOpenFacts(true);
        throw Error(documents.findings.join(' '));
      }
      if (documents) files.push(...documents.files);
      const manifest = {
        ...prepared.manifest,
        purpose,
        portable,
        complete: !documents || documents.complete,
        draft: isDraft,
        createdAt: new Date().toISOString(),
        dimensionsConfirmed: !isDraft && purpose !== 'geometry' && confirmed,
        warningAcknowledgment: !['geometry', 'draft'].includes(purpose) && currentWarnings.length ? { warnings: currentWarnings, acknowledged } : null,
        omissions: purpose === 'geometry' ? [{ family: 'shop-documents', reason: 'Geometry-only purpose selected.' }] : purpose === 'fabrication' ? [{ family: 'bom, installation, film, paint, packing', reason: 'Fabrication-reference purpose selected.' }] : [],
        findings: documents?.findings || [],
        sideBendingAuthority: 'finished Backing perimeter',
        glassOperations: prepared.geometry.parts.glass.flatMap(p => p.operations.map(operation => ({ partId: p.id, ...operation }))),
        files: files.map(f => ({ name: f.name, bytes: f.bytes.length, sha256: hashBytes(f.bytes) })),
      };
      files.push({ name: 'manifest.json', bytes: encode.encode(JSON.stringify(manifest, null, 2)), mime: 'application/json' });
      setPacket({ ...prepared, files, manifest, zip: makeZip(files) });
      revision.current = expected;
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message);
    } finally {
      setPending(false);
      setBusy(false);
      abort.current = null;
    }
  };
  const current = () => {
    if (store.revision !== revision.current) {
      setError('The job changed. Prepare it again before downloading.');
      return false;
    }
    return true;
  };
  const downloadZip = () => {
    if (!current()) return;
    try {
      download(packet.zip, isDraft ? 'draft-reference-NONCUT.zip' : isJoint ? 'joint-inspection-NONCUT.zip' : 'lightbox-dxfs.zip', 'application/zip');
    } catch (e) {
      setError('Download failed: ' + e.message);
    }
  };
  const updateFact = (category, id, key, value) =>
    commitEditor('Edit shop facts', e => {
      const record = e.shop[category].find(r => r.id === id);
      if (record) record[key] = value;
    });
  const totalArea = parts.reduce((s, p) => s + (p.area || 0), 0) / 1e6;
  return (
    <Modal
      title="Review & export"
      wide
      onClose={() => {
        abort.current?.abort();
        onClose();
      }}
      footer={
        <>
          <span className="muted">{isDraft ? 'DRAFT references · no cutting DXFs' : isJoint ? 'NONCUT joint inspection' : packet ? 'Current geometry and final bytes verified' : 'Prepare the current job to enable downloads'}</span>
          <Button onClick={() => download(serializePortable(store.portable), safeName(project.name) + '.lightbox.json', 'application/json')} label={'Download job'} />
          <Button disabled={!packet || pending || (!['geometry', 'draft'].includes(purpose) && !confirmed)} variant="primary" icon="download" onClick={downloadZip} label={isDraft ? 'Download DRAFT references' : isJoint ? 'Download inspection ZIP' : 'Download DXFs + documents'} />
        </>
      }>
      <div className="review-layout">
        <div>
          <div className="review-summary">
            <div className="review-stat">
              <span>Physical part records</span>
              <strong>{parts.length}</strong>
            </div>
            <div className="review-stat">
              <span>Nominal area</span>
              <strong>{fmt(totalArea, 3)} m²</strong>
            </div>
            <div className="review-stat">
              <span>Active profile</span>
              <strong style={{ fontSize: 13 }}>{editor.joint?.recipe.replaceAll('_', ' ') || editor.activeProfile || 'Box'}</strong>
            </div>
          </div>
          {isJoint && <Notice label={'Joint profiles are available as bounded inspection drawings. Their nominal dimensions and section validity do not qualify cutting output.'} />}
          {error && <Notice tone="error" label={error} />}
          {packet ? (
            <div className="review-files">
              {packet.files.map(file => (
                <div className="review-file" key={file.name}>
                  <Icon name="file" />
                  <div>
                    <strong>{file.name}</strong>
                    <span>{fmt(file.bytes.length / 1024, 1)} KiB</span>
                  </div>
                  <IconButton
                    icon="download"
                    label={`Download ${file.name}`}
                    onClick={() => {
                      if (current()) {
                        try {
                          download(file.bytes, file.name, file.mime);
                        } catch (error) {
                          setError('Download failed: ' + error.message);
                        }
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          ) : isDraft ? (
            <Notice label={'Prepare printable references and a portable copy of the committed job. Missing facts remain visible and no cutting DXFs are included.'} />
          ) : (
            <div className="review-files">
              {['glass', 'backing', 'vinyl', 'supports']
                .filter(key => model.parts?.[key]?.length)
                .map(key => (
                  <div className="review-file" key={key}>
                    <Icon name="layers" />
                    <div>
                      <strong>{key === 'supports' ? 'rear-frame' : key}.dxf</strong>
                      <span>
                        {model.parts[key].length} current part{model.parts[key].length !== 1 ? 's' : ''} · awaiting preparation
                      </span>
                    </div>
                    <span className="badge">{isJoint ? 'Inspection' : 'Pending'}</span>
                  </div>
                ))}
            </div>
          )}
          <details className="geometry-details" open={openFacts} onToggle={e => setOpenFacts(e.currentTarget.open)}>
            <summary>Shop facts & quantities</summary>
            <div style={{ paddingTop: 14 }}>
              <NumberField
                label="Order quantity"
                value={editor.shop.orderQuantity}
                min={1}
                unit="pcs"
                nullable
                onCommit={v =>
                  commitEditor('Change order quantity', e => {
                    e.shop.orderQuantity = v;
                  })
                }
              />
              {Object.entries(facts).map(([category, definition]) => (
                <FieldGroup key={category} title={definition.title}>
                  {editor.shop[category].map(record => (
                    <div className="shop-fact" key={record.id}>
                      <Fields
                        values={record}
                        fields={definition.fields.map(([key, label, type]) => ({
                          key,
                          label,
                          type: type === 'target' || type.includes('|') ? 'select' : type === 'text' ? 'text' : 'number',
                          ...(type === 'target'
                            ? { options: [{ value: '', label: 'Select component' }, ...targetOptions] }
                            : type.includes('|')
                              ? { options: type.split('|') }
                              : { min: key === 'coats' ? 1 : 0, nullable: type !== 'text' || definition.defaults[key] === null, unit: type === 'number' ? '' : type }),
                        }))}
                        onChange={(key, value) => updateFact(category, record.id, key, value)}
                      />
                      {category === 'packing' && (
                        <>
                          <h4>Contents</h4>
                          {record.parts.map((part, index) => (
                            <div className="field-grid" key={index}>
                              <SelectField
                                label="Part"
                                value={part.partId}
                                options={targetOptions.filter(option => packingTargets.includes(option.value))}
                                onChange={v =>
                                  updateFact(
                                    category,
                                    record.id,
                                    'parts',
                                    record.parts.map((p, i) => (i === index ? { ...p, partId: v } : p)),
                                  )
                                }
                              />
                              <NumberField
                                label="Count"
                                value={part.count}
                                min={0}
                                max={1000000}
                                unit="each"
                                nullable
                                onCommit={v =>
                                  updateFact(
                                    category,
                                    record.id,
                                    'parts',
                                    record.parts.map((p, i) => (i === index ? { ...p, count: v } : p)),
                                  )
                                }
                              />
                              <Button
                                onClick={() =>
                                  updateFact(
                                    category,
                                    record.id,
                                    'parts',
                                    record.parts.filter((_, i) => i !== index),
                                  )
                                }
                                label={'Remove part'}
                              />
                            </div>
                          ))}
                          <Button
                            disabled={!packingTargets.some(id => !record.parts.some(p => p.partId === id))}
                            onClick={() => updateFact(category, record.id, 'parts', [...record.parts, { partId: packingTargets.find(id => !record.parts.some(p => p.partId === id)), count: null }])}
                            label={'Add a part to this package'}
                          />
                        </>
                      )}
                      {category === 'manualQuantities' && (
                        <label className="text-field">
                          <span className="field-label">Linked component IDs (comma separated)</span>
                          <input
                            defaultValue={record.sourceIds.join(', ')}
                            onBlur={e =>
                              updateFact(
                                category,
                                record.id,
                                'sourceIds',
                                e.target.value
                                  .split(',')
                                  .map(s => s.trim())
                                  .filter(Boolean),
                              )
                            }
                          />
                        </label>
                      )}
                      <Button
                        icon="trash"
                        onClick={() =>
                          commitEditor('Remove shop fact', e => {
                            e.shop[category] = e.shop[category].filter(r => r.id !== record.id);
                          })
                        }
                        label={'Remove'}
                      />
                    </div>
                  ))}
                  <Button
                    icon="plus"
                    disabled={editor.shop[category].length >= 128}
                    onClick={() =>
                      commitEditor('Add shop fact', e => {
                        e.shop[category].push({ id: uid(category), ...clone(definition.defaults) });
                      })
                    }>
                    Add {definition.title.toLowerCase()}
                  </Button>
                </FieldGroup>
              ))}
            </div>
          </details>
        </div>
        <aside className="review-aside">
          <h3>Package</h3>
          <SelectField
            label="Purpose"
            value={purpose}
            options={[
              { value: 'geometry', label: 'Current geometry only' },
              { value: 'fabrication', label: 'Fabrication reference + DXFs' },
              { value: 'all', label: 'All shop documents + DXFs' },
              { value: 'draft', label: 'DRAFT references · no cutting DXFs' },
            ]}
            onChange={setPurpose}
          />
          <SelectField
            label="Portable job copy"
            value={portable}
            options={[
              { value: 'full', label: 'Full job with originals & versions' },
              { value: 'current', label: 'Current job + linked sources' },
              { value: 'drawing', label: 'Drawing only' },
            ]}
            onChange={setPortable}
          />
          {!['geometry', 'draft'].includes(purpose) && (
            <Toggle
              checked={confirmed}
              onChange={v => {
                setConfirmed(v);
                setPacket(null);
              }}
              label={'I checked the dimensions in millimetres. No rescaling is required.'}
            />
          )}
          {!!warnings.length && (
            <FieldGroup title="Current review warnings">
              {warnings.map((warning, index) => (
                <p key={index} className="small">
                  {warning}
                </p>
              ))}
              <Toggle
                checked={acknowledged}
                label="I reviewed and acknowledge these warnings"
                onChange={value => {
                  setAcknowledged(value);
                  if (!value) setPacket(null);
                }}
              />
            </FieldGroup>
          )}
          {purpose === 'all' && (
            <FieldGroup title="Installation reference">
              <SelectField
                label="Print side"
                value={editor.lighting.stockSide}
                options={[
                  { value: 'front-interior', label: 'INNER face up' },
                  { value: 'back-exterior', label: 'Exterior · mirrored' },
                ]}
                onChange={value =>
                  commitEditor('Change print side', e => {
                    e.lighting.stockSide = value;
                    e.lighting.stockSideConfirmed = false;
                  })
                }
              />
              <Toggle
                checked={editor.lighting.stockSideConfirmed}
                onChange={value =>
                  commitEditor('Confirm print side', e => {
                    e.lighting.stockSideConfirmed = value;
                  })
                }
                label={'I checked the print side'}
              />
              <NumberField
                label="Installation down"
                value={editor.backingDrainage.installationDownDeg}
                nullable
                unit="°"
                onCommit={value =>
                  commitEditor('Change installation down', e => {
                    e.backingDrainage.installationDownDeg = value;
                  })
                }
              />
            </FieldGroup>
          )}
          {pending ? (
            <>
              <Notice label={'Preparing exact geometry and checking the final DXF bytes…'} />
              <Button onClick={() => abort.current?.abort()} label={'Cancel preparation'} />
            </>
          ) : (
            <Button icon="check" variant="primary" onClick={prepare} label={isDraft ? 'Prepare DRAFT references' : isJoint ? 'Prepare inspection drawings' : 'Prepare exact drawings'} />
          )}
          <p className="small muted" style={{ marginTop: 16 }}>
            The individual DXF downloads and ZIP use the same prepared bytes. A relevant edit requires preparation again.
          </p>
          {packet && (
            <div className="data-row">
              <span>Verified members</span>
              <strong>{packet.manifest.verification.length}</strong>
            </div>
          )}
        </aside>
      </div>
    </Modal>
  );
}
