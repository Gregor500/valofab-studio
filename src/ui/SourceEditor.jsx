import React, { useRef, useState } from 'react';
import { normalizeSource, paintFaces } from '../geometry/index.js';
import { certifyNativeSource } from '../geometry/native/queries.js';
import PlanViewport, { loopPath, loopPoints } from './PlanViewport.jsx';
import { useWorkspace, Modal, Button, Fields, Segment, Notice, FieldGroup, clone } from './shared.jsx';

const palette = ['#FF0000', '#0000FF', '#00FF00', '#FFFF00', '#FF00FF', '#00FFFF', '#000000', '#FFFFFF'];
export default function SourceEditor({ onClose }) {
  const { project, editor, commitEditor, model, toast } = useWorkspace();
  const [tool, setTool] = useState('select');
  const [selected, setSelected] = useState(null);
  const [color, setColor] = useState('#FF0000');
  const [ghost, setGhost] = useState(null);
  const [error, setError] = useState('');
  const drag = useRef();
  const borders = ghost || editor.borders || [];
  const loops = project.activeMode === 'box' ? model.source.contours : borders;
  const supportGuides = (editor.manualRearFrameLines || []).map(line => ({ points: [line.start, line.end] }));
  const backingBores = (model.parts.backing || []).flatMap(part => part.bores || []);
  const selectedBorder = borders.find(b => b.id === selected);
  const select = id => {
    setSelected(id);
    setError('');
    if (tool === 'paint') paint(id);
  };
  const paint = id => {
    let element;
    try {
      element = paintFaces(model.source).find(face => face.perimeter.id === id);
    } catch (error) {
      setError(error.message);
      return;
    }
    if (!element) {
      toast('Choose a material region to paint.');
      return;
    }
    commitEditor('Paint artwork region', e => {
      e.vinylRegions = (e.vinylRegions || []).map(r => ({ ...r, elements: r.elements.filter(x => x.perimeter.id !== id) })).filter(r => r.elements.length);
      const region = e.vinylRegions.find(r => r.color === color);
      if (region) region.elements.push(element);
      else e.vinylRegions.push({ color, elements: [element] });
    });
  };
  const role = id =>
    commitEditor('Change source role', e => {
      const border = e.borders.find(b => b.id === id);
      border.role = border.role === 'perimeter' ? 'hole' : 'perimeter';
      border.manualRole = border.role;
      e.vinylRegions = [];
    });
  const acceptVertex = () => {
    const current = drag.current;
    drag.current = null;
    if (!current?.next) {
      setGhost(null);
      return;
    }
    try {
      const normalized = normalizeSource(current.next);
      const check = certifyNativeSource(normalized.contours.map(b => ({ id: b.id, contour: b.native })));
      if (check.status !== 'verified') throw new Error(check.message || 'This edit creates an invalid or crossing outline.');
      commitEditor('Move artwork vertex', e => {
        e.borders = current.next;
        e.vinylRegions = [];
      });
    } catch (e) {
      setError(e.message);
    }
    setGhost(null);
  };
  return (
    <Modal title={project.activeMode === 'box' ? 'Driving rectangle' : 'Artwork & colors'} onClose={onClose} wide>
      {project.activeMode === 'box' ? (
        <Fields
          values={editor}
          fields={['boxWidth', 'boxHeight']}
          onChange={(key, value) =>
            commitEditor('Change Box dimensions', e => {
              e[key] = value;
            })
          }
        />
      ) : (
        <div className="editor-toolbar">
          <Segment
            label="Source edit mode"
            value={tool}
            options={[
              { value: 'select', label: 'Select shapes' },
              { value: 'vertices', label: 'Edit vertices' },
              { value: 'paint', label: 'Paint colors' },
            ]}
            onChange={setTool}
          />
          <Button
            onClick={() =>
              commitEditor('Clear vinyl fills', e => {
                e.vinylRegions = [];
              })
            }
            label={'Clear fills'}
          />
        </div>
      )}
      {error && <Notice tone="error" label={error} />}
      <div className="drawing-editor-layout">
        <PlanViewport loops={loops} selected={selected} onSelect={select} label="Source artwork" identity={project.id + project.activeMode} workArea={editor.workArea} guides={supportGuides} bores={backingBores} extraBounds={[...supportGuides.flatMap(g => g.points), ...backingBores]}>
          {({ coordinate, view }) => (
            <>
              {(editor.vinylRegions || []).flatMap(region => region.elements.map(element => <path key={region.color + element.id} d={[element.perimeter, ...element.holes].map(loopPath).join(' ')} fill={region.color} fillOpacity={0.6} fillRule="evenodd" stroke="none" pointerEvents="none" />))}
              {tool === 'vertices' &&
                selectedBorder &&
                !selectedBorder.native &&
                loopPoints(selectedBorder).map((point, index) => (
                  <rect
                    key={index}
                    x={point.x - view.width / 150}
                    y={point.y - view.width / 150}
                    width={view.width / 75}
                    height={view.width / 75}
                    fill="#ff7547"
                    stroke="#fafbf9"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                    onPointerDown={e => {
                      e.stopPropagation();
                      drag.current = { id: selected, index, borders: clone(editor.borders) };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={e => {
                      const d = drag.current;
                      if (!d || d.index !== index) return;
                      const next = clone(d.borders), b = next.find(b => b.id === d.id), p = coordinate(e);
                      b.polygon.points[index] = { x: p.x, y: p.y };
                      b.loop = { segments: [{ type: 'line', points: [...clone(b.polygon.points), clone(b.polygon.points[0])] }] };
                      d.next = next;
                      setGhost(next);
                    }}
                    onPointerUp={acceptVertex}
                    onPointerCancel={() => {
                      drag.current = null;
                      setGhost(null);
                    }}
                    onLostPointerCapture={() => {
                      if (drag.current) {
                        drag.current = null;
                        setGhost(null);
                      }
                    }}
                  />
                ))}
            </>
          )}
        </PlanViewport>
        <aside className="editor-inspector">
          {tool === 'paint' && (
            <FieldGroup title="Vinyl color">
              <div className="palette">
                {palette.map(c => (
                  <button key={c} className={color === c ? 'active' : ''} style={{ background: c }} aria-label={`Paint ${c}`} onClick={() => setColor(c)} />
                ))}
              </div>
              <input type="color" aria-label="Custom vinyl color" value={color} onChange={e => setColor(e.target.value.toUpperCase())} />
              <p className="small muted">Click a material region. Counters stay clear.</p>
            </FieldGroup>
          )}
          <FieldGroup title="Outlines">
            <div className="shape-list">
              {loops.map((b, i) => (
                <button key={b.id || i} className={`shape-row ${selected === b.id ? 'active' : ''}`} onClick={() => select(b.id)}>
                  <span>{b.id || `Outline ${i + 1}`}</span>
                  <small>{b.role === 'perimeter' ? 'Material' : 'Hole / excluded'}</small>
                </button>
              ))}
            </div>
          </FieldGroup>
          {selectedBorder && (
            <FieldGroup title={selectedBorder.id}>
              <p className="small muted">{selectedBorder.native ? 'Native curve geometry · replace its DXF to edit artwork.' : 'Authored line geometry · select a vertex to move it.'}</p>
              <Button onClick={() => role(selectedBorder.id)} label={selectedBorder.role === 'perimeter' ? 'Make hole / excluded' : 'Make material'} />
            </FieldGroup>
          )}
          <p className="small muted">Changes to the outline update all dependent parts. Profile dimensions continue to come from the section.</p>
        </aside>
      </div>
    </Modal>
  );
}
