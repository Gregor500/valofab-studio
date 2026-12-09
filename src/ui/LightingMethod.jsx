import lightingFields from './lightingFields.json';
import React, { useState } from 'react';
import { PRODUCTS, createLightingIntent, createMetricIntent, createAdaptiveIntent, restoreLegacyLighting, METRIC_PRODUCTS } from '../lighting/index.js';
import { PRODUCT_OVERRIDE_FIELDS, effectiveAdaptiveProduct } from '../lighting/metric/adaptiveSettings.js';
import { metricProductSnapshot } from '../lighting/metric/integration.js';
import { Fields, SelectField, Button, Toggle, useWorkspace, clone } from './shared.jsx';
import { resolveRecipe } from '../lighting/densityRecipes.js';
import { cloneProduct } from '../lighting/products.js';
import { createUUID } from '../lighting/uuid.js';
import { canonicalJSON } from '../lighting/digest.js';

const label = key =>
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/Mm$/, '')
    .replace(/^./, letter => letter.toUpperCase());
export default function LightingMethod({ lighting, onChange, run, adoptProduct }) {
  const { editor } = useWorkspace();
  const [custom, setCustom] = useState(null), [reason, setReason] = useState('');
  const mode = lighting.metric?.version === 3 ? 'adaptive' : lighting.metric?.version === 2 ? 'chains' : 'legacy';
  const choose = value => {
    if (value === mode) return;
    if (lighting.modules.length && !confirm('Change layout method and retain the current arrangement in a saved version? Existing poses will be replaced only after you calculate and apply a new layout.')) return;
    run(async () => {
      const depth = editor.joint?.D ?? editor.sideDepth;
      const base = value === 'adaptive' ? createAdaptiveIntent(depth) : value === 'chains' ? createMetricIntent(depth) : lighting.legacyArchive ? restoreLegacyLighting(lighting) : createLightingIntent();
      const next = { ...base, enabled: lighting.enabled, source: clone(lighting.source), physicalData: clone(lighting.physicalData), unitsConfirmed: lighting.unitsConfirmed, confirmedSourceDepthMm: lighting.confirmedSourceDepthMm, nextModuleId: lighting.nextModuleId };
      if (value !== 'legacy' && !lighting.metric) next.legacyArchive = clone(lighting);
      else if (value !== 'legacy' && lighting.legacyArchive) next.legacyArchive = clone(lighting.legacyArchive);
      // Method changes preserve saved bodies as a manual arrangement until explicit whole-layout Regenerate.
      next.modules = clone(lighting.modules);
      next.strands = clone(lighting.strands);
      next.distribution = 'manual';
      next.acceptedDigest = null;
      if (next.metric?.version === 3 && next.modules.length) next.metric.manualLayout = true;
      return onChange(next, 'Change LED layout method');
    }, 'Before changing LED layout method');
  };
  const setMetric = metric => onChange({ ...lighting, acceptedDigest: null, metric, product: metricProductSnapshot(effectiveAdaptiveProduct(metric)) }, 'Edit manufacturer layout settings');
  const metricChange = (key, value) => setMetric({ ...lighting.metric, [key]: value });
  const set = (key, value) => onChange({ ...lighting, [key]: value, acceptedDigest: null }, 'Change LED ' + key);
  const spacing = (key, value) => {
    let pair = lighting.manualSpacing;
    if (!pair) {
      try {
        pair = resolveRecipe({
          product: lighting.product,
          body: lighting.product.body,
          nominalDepthMm: editor.joint?.D ?? editor.sideDepth,
          factor: lighting.factor,
          qx: lighting.qx,
          qy: lighting.qy,
          opticalGapMm: lighting.opticalGapMm ?? undefined,
          surfaceGapMm: lighting.surfaceGapMm ?? undefined,
          confirmedSourceDepthMm: lighting.confirmedSourceDepthMm ?? undefined,
          faceRecipe: lighting.faceRecipe,
          brightness: lighting.brightness ?? undefined,
          useProductTable: lighting.densityMode === 'source-provisional' ? true : lighting.densityMode === 'common-spec' ? false : undefined,
        });
      } catch (error) {
        return { ok: false, reason: error.message };
      }
    }
    return onChange({ ...lighting, densityMode: 'manual', manualSpacing: { alongMm: pair.alongMm, crossMm: pair.crossMm, [key]: value }, acceptedDigest: null }, 'Edit manual LED pitch');
  };
  return (
    <>
      <SelectField label="Layout method" value={mode} options={lightingFields.methods} onChange={choose} />
      {mode === 'legacy' ? (
        <>
          <SelectField
            label="Product"
            value={lighting.product.id}
            options={[...PRODUCTS, ...(!PRODUCTS.some(p => p.id === lighting.product.id) ? [lighting.product] : [])].map(product => ({ value: product.id, label: product.name }))}
            onChange={id => onChange({ ...lighting, product: clone(PRODUCTS.find(product => product.id === id) || lighting.product), acceptedDigest: null }, 'Change LED product')}
          />
          <details>
            <summary>Workshop product assumptions</summary>
            <Button
              onClick={() =>
                setCustom({
                  name: lighting.product.name,
                  ...Object.fromEntries(['voltage', 'nominalW', 'nominalLm', 'beamAngleDeg', 'factoryPitchMm'].map(key => [key, lighting.product[key] ?? null])),
                  body: lighting.product.body ? clone(lighting.product.body) : { length: null, width: null, height: null },
                })
              }
              label={'Edit a product copy'}
            />
            {custom && (
              <>
                <Fields values={custom} fields={lightingFields.customProduct} onChange={(key, value) => setCustom({ ...custom, [key]: value })} />
                <Fields values={custom.body} fields={lightingFields.productBody} onChange={(key, value) => setCustom({ ...custom, body: { ...custom.body, [key]: value } })} />
                <label className="text-field">
                  <span>Product change reason</span>
                  <input aria-label="Product change reason" value={reason} onChange={event => setReason(event.target.value)} />
                </label>
                <Button
                  onClick={() => {
                    const values = { ...custom, body: Object.values(custom.body).every(value => value === null) ? null : custom.body };
                    const patch = Object.fromEntries(Object.entries(values).filter(([key, value]) => canonicalJSON(lighting.product[key] ?? null) !== canonicalJSON(value)));
                    const product = cloneProduct(lighting.product, 'custom-' + createUUID(), patch, Object.fromEntries(Object.keys(patch).map(key => [key, reason || 'Workshop assumption; reason not supplied.'])));
                    if (onChange({ ...lighting, product, acceptedDigest: null }, 'Save declared product copy')?.ok) setCustom(null);
                  }}
                  label={'Save product copy'}
                />
                <Button onClick={() => setCustom(null)} label={'Cancel product copy'} />
              </>
            )}
          </details>
          <Fields values={lighting} fields={lightingFields.legacy} onChange={set} />
          <Fields values={lighting.manualSpacing || {}} fields={lightingFields.spacing} onChange={spacing} />
          <Button onClick={() => onChange({ ...lighting, densityMode: 'common-spec', manualSpacing: null, acceptedDigest: null }, 'Reset LED pitches to Auto')} label={'Reset pitches to Auto'} />
          <details>
            <summary>Density, optical assumptions & placement</summary>
            <Fields values={lighting} fields={lightingFields.density} onChange={set} />
            <Fields values={lighting.stack} fields={lightingFields.stack} onChange={(key, value) => set('stack', { ...lighting.stack, [key]: value })} />
            <Toggle checked={lighting.brightness !== null} onChange={value => set('brightness', value ? { fluxLm: null, transmission: null, utilization: null, targetCdM2: null } : null)} label={'Assumed brightness budget'} />
            {lighting.brightness && <Fields values={lighting.brightness} fields={lightingFields.brightness} onChange={(key, value) => set('brightness', { ...lighting.brightness, [key]: value })} />}
          </details>
        </>
      ) : (
        <>
          <p className="small muted">Depth selects manufacturer data. Explicit overrides remain operator facts and do not establish optical or electrical qualification.</p>
          {lighting.metric?.version === 3 && (
            <>
              {lighting.metric.manualLayout && (
                <>
                  <Button onClick={adoptProduct} label={'Apply product to manual positions'} />
                  <Button onClick={() => onChange({ ...lighting, metric: { ...lighting.metric, manualLayout: false }, acceptedDigest: null }, 'Reset LED layout to Auto')} label={'Reset layout to Auto'} />
                </>
              )}
              <SelectField
                label="Manufacturer product"
                value={lighting.metric.productChoice.mode === 'auto' ? 'auto' : lighting.metric.productChoice.id}
                options={[{ value: 'auto', label: 'Auto · job depth' }, ...METRIC_PRODUCTS.map(product => ({ value: product.id, label: product.name }))]}
                onChange={value => setMetric({ ...lighting.metric, productChoice: value === 'auto' ? { mode: 'auto' } : { mode: 'value', id: value }, product: value === 'auto' ? lighting.metric.product : clone(METRIC_PRODUCTS.find(product => product.id === value)) })}
              />
              <Fields
                values={Object.fromEntries(['target', 'edge', 'gap'].map(key => [key, lighting.metric[key].mode === 'value' ? lighting.metric[key].mm : null]))}
                fields={lightingFields.adaptive}
                onChange={(key, value) => metricChange(key, value === null ? { mode: 'auto' } : { mode: 'value', mm: value })}
              />
              <details>
                <summary>Product measurement overrides</summary>
                <Fields
                  values={lighting.metric.productOverrides || {}}
                  fields={PRODUCT_OVERRIDE_FIELDS.map(key => ({ key, label: label(key), min: 0.00001, nullable: true, unit: ['voltage'].includes(key) ? 'V' : key === 'nominalW' ? 'W' : key === 'nominalLm' ? 'lm' : key === 'beamAngleDeg' ? '°' : key.endsWith('Max') ? '' : 'mm' }))}
                  onChange={(key, value) => {
                    const overrides = { ...lighting.metric.productOverrides };
                    value === null ? delete overrides[key] : (overrides[key] = value);
                    metricChange('productOverrides', overrides);
                  }}
                />
              </details>
            </>
          )}
          {lighting.legacyArchive && (
            <Button
              onClick={() => {
                if (confirm('Restore the archived Classic arrangement after saving the current layout?')) run(async () => onChange(restoreLegacyLighting(lighting), 'Restore archived legacy lighting'), 'Before restoring archived Classic layout');
              }}
              label={'Restore archived Classic layout'}
            />
          )}
        </>
      )}
    </>
  );
}
