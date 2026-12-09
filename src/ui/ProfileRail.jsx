import React, { useMemo, useState } from 'react';
import { recipes, starterJoint, switchProfile, sectionEntities, resolveProfile, isCurrentJoint } from '../profile/index.js';
import { Button, IconButton, Notice, fmt } from './shared.jsx';

const profileOrder = ['P00', 'P6_STEP', 'P6_SLOT_STRIP', 'P6_SLOT_METAL', 'P8', 'P9_INNER', 'P9_OUTER', 'P01', 'P3', 'P4', 'P5'];

/** Small drawings use the same section geometry as the working canvas. */
export function ProfileThumbnail({ joint, label = 'Construction section' }) {
  const scene = useMemo(() => (isCurrentJoint(joint) ? sectionEntities(joint, { cropMm: 18 }) : []), [joint]);
  const points = scene.flatMap(p => [...p.points, ...p.lines.flat()]);
  const minU = Math.min(0, ...points.map(p => p[0]));
  const maxU = Math.max(18, ...points.map(p => p[0]));
  const minZ = Math.min(0, ...points.map(p => p[1]));
  const maxZ = Math.max(10, ...points.map(p => p[1]));
  const padding = 6;
  return (
    <svg className="profile-thumbnail" viewBox={`${minU - padding} ${minZ - padding} ${maxU - minU + padding * 2} ${maxZ - minZ + padding * 2}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={label}>
      {!isCurrentJoint(joint) && (
        <text x="9" y="6" textAnchor="middle" fontSize="3">
          Unknown section
        </text>
      )}
      <line x1="0" y1={minZ - padding / 2} x2="0" y2={maxZ + padding / 2} stroke="currentColor" strokeOpacity="0.2" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
      {scene.map(p => (
        <g key={p.id}>
          {p.points.length > 0 && <polygon points={p.points.map(v => v.join(',')).join(' ')} fill={p.color} fillOpacity="0.62" stroke={p.color} strokeWidth="1" vectorEffect="non-scaling-stroke" />}
          {p.lines.map((line, i) => (
            <polyline key={i} points={line.map(v => v.join(',')).join(' ')} fill="none" stroke={p.color} strokeWidth="1" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
          ))}
        </g>
      ))}
    </svg>
  );
}

export default function ProfileRail({ joint, onSelect, onClose, customProfiles = [], onSave, defaultId, onDefault }) {
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState('All');
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const source = useMemo(() => profileOrder.map(id => ({ ...recipes.find(recipe => recipe.id === id), joint: starterJoint(id) })), []);
  const filtered = source.filter(recipe => (family === 'All' || recipe.family === family) && `${recipe.code} ${recipe.name} ${recipe.description}`.toLowerCase().includes(query.toLowerCase()));
  const saved = customProfiles.filter(profile => profile?.joint && `${profile.name} ${profile.joint.recipe}`.toLowerCase().includes(query.toLowerCase()));
  const choose = (recipe, custom = false) => {
    setError('');
    const next = custom ? structuredClone(recipe.joint) : isCurrentJoint(joint) && joint.recipe === recipe.id ? joint : switchProfile(joint, recipe.id);
    onSelect(next, { id: recipe.id, name: recipe.name, custom });
  };
  const save = async event => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Give this profile a name.');
      return;
    }
    if (!isCurrentJoint(joint) || resolveProfile(joint).status !== 'section-valid') {
      setError('Complete the section measurements before saving a profile.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await onSave(name.trim(), structuredClone(joint));
      if (result?.ok === false) throw Error(result.reason || 'Could not save this profile.');
      setName('');
      setSaveOpen(false);
    } catch (failure) {
      setError(failure.message || 'Could not save this profile.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <aside className="profile-rail" aria-label="Construction profiles">
      <div className="profile-rail-header">
        <div>
          <span className="eyebrow">Construction</span>
          <h2>Profiles</h2>
        </div>
        {onClose && <IconButton icon="close" label="Close profile picker" onClick={onClose} />}
      </div>
      <label className="profile-search">
        <span className="sr-only">Search profiles</span>
        <input type="search" placeholder="Find a profile…" aria-label="Search profiles" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <div className="profile-families" role="group" aria-label="Profile family">
        {['All', 'Shell', 'P6', 'Hood', 'Cap'].map(value => (
          <button key={value} className={family === value ? 'active' : ''} aria-pressed={family === value} onClick={() => setFamily(value)}>
            {value}
          </button>
        ))}
      </div>
      <div className="profile-list">
        {saved.length > 0 && (
          <>
            <h3 className="profile-list-label">Your profiles</h3>
            {saved.map(profile => (
              <div key={profile.id} className={`profile-card custom ${JSON.stringify(profile.joint) === JSON.stringify(joint) ? 'selected' : ''}`}>
                <button className="profile-card-select" onClick={() => choose(profile, true)}>
                  <ProfileThumbnail joint={profile.joint} label={`${profile.name} section`} />
                  <span className="profile-copy">
                    <span className="profile-code">{profile.joint.recipe.replaceAll('_', ' ')}</span>
                    <strong>{profile.name}</strong>
                    <small>{fmt(profile.joint.D || profile.joint.T_f)} mm depth · saved dimensions</small>
                  </span>
                </button>
                {onDefault && (
                  <button className={`profile-default ${defaultId === profile.id ? 'active' : ''}`} onClick={() => onDefault(profile.id)} aria-label={`Use ${profile.name} as default`}>
                    {defaultId === profile.id ? 'Default' : 'Set default'}
                  </button>
                )}
              </div>
            ))}
            <h3 className="profile-list-label">Construction templates</h3>
          </>
        )}
        {filtered.map(recipe => (
          <div key={recipe.id} className={`profile-card ${joint?.recipe === recipe.id ? 'selected' : ''}`} data-profile-id={recipe.id}>
            <button className="profile-card-select" aria-pressed={joint?.recipe === recipe.id} onClick={() => choose(recipe)}>
              <ProfileThumbnail joint={joint?.recipe === recipe.id ? joint : recipe.joint} label={`${recipe.name} section`} />
              <span className="profile-copy">
                <span className="profile-code">
                  {recipe.code}
                  <span>{recipe.light}</span>
                </span>
                <strong>{recipe.name}</strong>
                <small>{recipe.description}</small>
              </span>
            </button>
            {onDefault && (
              <button className={`profile-default ${defaultId === recipe.id ? 'active' : ''}`} onClick={() => onDefault(recipe.id)} aria-label={`Use ${recipe.name} as default`}>
                {defaultId === recipe.id ? 'Default' : 'Set default'}
              </button>
            )}
          </div>
        ))}
        {!filtered.length && !saved.length && <p className="muted small">No matching profile. Try a construction name or code.</p>}
      </div>
      <div className="profile-footer">
        {onSave && !saveOpen && (
          <Button
            icon="plus"
            onClick={() => {
              setSaveOpen(true);
              setName('');
            }}
            label={'Save current profile'}
          />
        )}
        {saveOpen && (
          <form className="profile-save-form" onSubmit={save}>
            <label className="field-label">
              Profile name
              <input autoFocus value={name} onChange={e => setName(e.target.value)} maxLength={100} placeholder="Workshop · 10 mm acrylic" aria-label="Saved profile name" />
            </label>
            <div className="button-row">
              <Button type="submit" disabled={saving} label={saving ? 'Saving…' : 'Save profile'} />
              <Button type="button" onClick={() => setSaveOpen(false)} label={'Cancel'} />
            </div>
          </form>
        )}
        {error && <Notice tone="error" label={error} />}
        <p className="muted small">Choose a construction, then edit its section. All dependent dimensions follow.</p>
      </div>
    </aside>
  );
}
