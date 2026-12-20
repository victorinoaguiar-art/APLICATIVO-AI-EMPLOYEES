import { createHash } from 'node:crypto';
import { BoqLineItemInput } from './engineeringBoqService.js';

export type CadBimFormat = 'DXF' | 'IFC';

export interface CadBimExtractedElement {
  id: string;
  kind: 'ROOM_AREA' | 'WALL_OR_LINE' | 'CIRCLE' | 'BLOCK_COUNT' | 'BIM_ELEMENT' | 'TEXT_LABEL';
  layerOrType: string;
  label: string;
  unit: 'm2' | 'm' | 'm3' | 'un';
  quantity: number;
  perimeterM?: number;
}

export interface CadBimSummaryRow {
  layerOrType: string;
  unit: 'm2' | 'm' | 'm3' | 'un';
  count: number;
  totalQuantity: number;
  suggestedDescription: string;
  suggestedUnitPrice: number;
}

export interface CadBimParseResult {
  format: CadBimFormat;
  fileName: string;
  fileSha256: string;
  elementsCount: number;
  totalAreaM2: number;
  totalLengthM: number;
  totalVolumeM3: number;
  blocksCount: number;
  labels: string[];
  elements: CadBimExtractedElement[];
  summary: CadBimSummaryRow[];
  suggestedBoqItems: BoqLineItemInput[];
  schematicSvg: string;
  parsedAt: string;
}

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

function shoelaceArea(pts: Array<{ x: number; y: number }>): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function polyPerimeter(pts: Array<{ x: number; y: number }>, closed: boolean): number {
  if (pts.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  if (closed && pts.length > 2) {
    total += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  }
  return total;
}

function guessPriceAndDesc(layerOrType: string, unit: string): { desc: string; price: number } {
  const key = layerOrType.toUpperCase();
  if (key.includes('SPACE') || key.includes('AREA') || key.includes('SALA') || key.includes('COMPART')) {
    return { desc: `Acabamento de pavimento / revestimento (${layerOrType})`, price: 18500 };
  }
  if (key.includes('SLAB') || key.includes('LAJE')) {
    return { desc: `Execução de laje estrutural (${layerOrType})`, price: unit === 'm3' ? 145000 : 32000 };
  }
  if (key.includes('WALL') || key.includes('PAREDE') || key.includes('ALVEN')) {
    return { desc: `Alvenaria / parede divisória (${layerOrType})`, price: unit === 'm2' ? 16500 : 28000 };
  }
  if (key.includes('COLUMN') || key.includes('PILAR')) {
    return { desc: `Pilar em betão armado (${layerOrType})`, price: unit === 'm3' ? 165000 : 120000 };
  }
  if (key.includes('BEAM') || key.includes('VIGA')) {
    return { desc: `Viga estrutural (${layerOrType})`, price: unit === 'm3' ? 155000 : 38000 };
  }
  if (key.includes('DOOR') || key.includes('PORTA')) {
    return { desc: `Fornecimento e assentamento de porta (${layerOrType})`, price: 185000 };
  }
  if (key.includes('WINDOW') || key.includes('JANELA')) {
    return { desc: `Caixilharia / janela em alumínio e vidro (${layerOrType})`, price: 220000 };
  }
  if (unit === 'm2') return { desc: `Área extraída da camada ${layerOrType}`, price: 15000 };
  if (unit === 'm') return { desc: `Extensão linear extraída da camada ${layerOrType}`, price: 9500 };
  if (unit === 'm3') return { desc: `Volume extraído do tipo ${layerOrType}`, price: 140000 };
  return { desc: `Elemento contabilizado (${layerOrType})`, price: 85000 };
}

function escapeSvg(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildDxfSvg(
  polys: Array<{ layer: string; pts: Array<{ x: number; y: number }>; closed: boolean }>,
  segs: Array<{ layer: string; x1: number; y1: number; x2: number; y2: number }>,
  title: string
): string {
  const allPts: Array<{ x: number; y: number }> = [];
  for (const p of polys) allPts.push(...p.pts);
  for (const s of segs) {
    allPts.push({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
  }
  if (allPts.length === 0) {
    return buildSummaryBarSvg(title, [{ label: 'Sem geometria 2D', value: 0 }]);
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pt of allPts) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  const w = 680, h = 320, pad = 42;
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
  const sx = (x: number) => pad + (x - minX) * scale;
  const sy = (y: number) => h - pad - (y - minY) * scale;

  const palette = ['#2563eb', '#0d9488', '#7c3aed', '#d97706', '#dc2626'];
  const polyMarkup = polys.map((p, idx) => {
    const col = palette[idx % palette.length];
    const ptsStr = p.pts.map(pt => `${r2(sx(pt.x))},${r2(sy(pt.y))}`).join(' ');
    const cx = p.pts.reduce((s, pt) => s + sx(pt.x), 0) / p.pts.length;
    const cy = p.pts.reduce((s, pt) => s + sy(pt.y), 0) / p.pts.length;
    const area = p.closed ? r2(shoelaceArea(p.pts)) : 0;
    return p.closed
      ? `<polygon points="${ptsStr}" fill="${col}22" stroke="${col}" stroke-width="2"/><text x="${r2(cx)}" y="${r2(cy)}" text-anchor="middle" font-size="11" font-family="Arial" fill="#0f172a" font-weight="700">${escapeSvg(p.layer)} (${area} m2)</text>`
      : `<polyline points="${ptsStr}" fill="none" stroke="${col}" stroke-width="2"/>`;
  });
  const segMarkup = segs.map(s =>
    `<line x1="${r2(sx(s.x1))}" y1="${r2(sy(s.y1))}" x2="${r2(sx(s.x2))}" y2="${r2(sy(s.y2))}" stroke="#334155" stroke-width="1.6"/>`
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="16" y="24" font-size="13" font-family="Arial" font-weight="700" fill="#0f172a">${escapeSvg(title)}</text>
  ${polyMarkup.join('\n  ')}
  ${segMarkup.join('\n  ')}
  <text x="16" y="${h - 10}" font-size="10" font-family="Arial" fill="#64748b">Diagrama vectorial esquemático — dimensões em metros (${r2(spanX)} m x ${r2(spanY)} m)</text>
</svg>`;
}

function buildSummaryBarSvg(title: string, items: Array<{ label: string; value: number }>): string {
  const w = 680, h = Math.max(200, 64 + items.length * 34);
  const maxVal = Math.max(1, ...items.map(i => i.value));
  const bars = items.map((it, idx) => {
    const y = 48 + idx * 32;
    const bw = Math.max(4, Math.round((it.value / maxVal) * 340));
    return `<text x="16" y="${y + 15}" font-size="11" font-family="Arial" fill="#1e293b">${escapeSvg(it.label.slice(0, 28))}</text>
  <rect x="230" y="${y}" width="${bw}" height="20" rx="3" fill="#2563eb"/>
  <text x="${238 + bw}" y="${y + 15}" font-size="11" font-family="Arial" font-weight="700" fill="#0f172a">${r2(it.value)}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="16" y="26" font-size="13" font-family="Arial" font-weight="700" fill="#0f172a">${escapeSvg(title)}</text>
  ${bars.join('\n  ')}
</svg>`;
}

function parseDxfContent(fileName: string, content: string): CadBimParseResult {
  const rawLines = content.split(/\r?\n/).map(l => l.trim());
  const pairs: Array<{ code: number; value: string }> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = Number(rawLines[i]);
    if (!Number.isNaN(code)) {
      pairs.push({ code, value: rawLines[i + 1] });
    }
  }

  let inEntities = false;
  let currentType = '';
  let currentPairs: Array<{ code: number; value: string }> = [];
  const entities: Array<{ type: string; data: Array<{ code: number; value: string }> }> = [];

  const flush = () => {
    if (currentType) {
      entities.push({ type: currentType, data: currentPairs });
      currentType = '';
      currentPairs = [];
    }
  };

  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (p.code === 0 && p.value.toUpperCase() === 'SECTION') {
      const next = pairs[i + 1];
      if (next && next.code === 2 && next.value.toUpperCase() === 'ENTITIES') {
        inEntities = true;
      }
      continue;
    }
    if (p.code === 0 && p.value.toUpperCase() === 'ENDSEC') {
      if (inEntities) {
        flush();
        inEntities = false;
      }
      continue;
    }
    if (!inEntities) continue;
    if (p.code === 0) {
      flush();
      currentType = p.value.toUpperCase();
    } else {
      currentPairs.push(p);
    }
  }
  flush();

  const elements: CadBimExtractedElement[] = [];
  const labels: string[] = [];
  const polysForSvg: Array<{ layer: string; pts: Array<{ x: number; y: number }>; closed: boolean }> = [];
  const segsForSvg: Array<{ layer: string; x1: number; y1: number; x2: number; y2: number }> = [];

  let elemIdx = 0;
  for (const ent of entities) {
    const layer = ent.data.find(d => d.code === 8)?.value || '0';
    if (ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE') {
      const pts: Array<{ x: number; y: number }> = [];
      let pendingX: number | null = null;
      for (const d of ent.data) {
        if (d.code === 10) pendingX = Number(d.value);
        else if (d.code === 20 && pendingX !== null) {
          pts.push({ x: pendingX, y: Number(d.value) });
          pendingX = null;
        }
      }
      const flag = Number(ent.data.find(d => d.code === 70)?.value || 0);
      const isClosedByPts =
        pts.length >= 3 &&
        Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 0.001;
      const closed = Boolean((flag & 1) === 1 || isClosedByPts);
      const cleanPts = isClosedByPts ? pts.slice(0, -1) : pts;
      if (cleanPts.length >= 2) {
        polysForSvg.push({ layer, pts: cleanPts, closed });
        const perim = r2(polyPerimeter(cleanPts, closed));
        if (closed && cleanPts.length >= 3) {
          const area = r2(shoelaceArea(cleanPts));
          elements.push({
            id: `EL-${++elemIdx}`,
            kind: 'ROOM_AREA',
            layerOrType: layer,
            label: `Polilinha fechada (${layer})`,
            unit: 'm2',
            quantity: area,
            perimeterM: perim
          });
        } else {
          elements.push({
            id: `EL-${++elemIdx}`,
            kind: 'WALL_OR_LINE',
            layerOrType: layer,
            label: `Polilinha aberta (${layer})`,
            unit: 'm',
            quantity: perim
          });
        }
      }
    } else if (ent.type === 'LINE') {
      const x1 = Number(ent.data.find(d => d.code === 10)?.value || 0);
      const y1 = Number(ent.data.find(d => d.code === 20)?.value || 0);
      const x2 = Number(ent.data.find(d => d.code === 11)?.value || 0);
      const y2 = Number(ent.data.find(d => d.code === 21)?.value || 0);
      const len = r2(Math.hypot(x2 - x1, y2 - y1));
      if (len > 0) {
        segsForSvg.push({ layer, x1, y1, x2, y2 });
        elements.push({
          id: `EL-${++elemIdx}`,
          kind: 'WALL_OR_LINE',
          layerOrType: layer,
          label: `Linha (${layer})`,
          unit: 'm',
          quantity: len
        });
      }
    } else if (ent.type === 'CIRCLE') {
      const radius = Number(ent.data.find(d => d.code === 40)?.value || 0);
      if (radius > 0) {
        elements.push({
          id: `EL-${++elemIdx}`,
          kind: 'CIRCLE',
          layerOrType: layer,
          label: `Círculo r=${r2(radius)}m (${layer})`,
          unit: 'm2',
          quantity: r2(Math.PI * radius * radius),
          perimeterM: r2(2 * Math.PI * radius)
        });
      }
    } else if (ent.type === 'INSERT') {
      const blkName = ent.data.find(d => d.code === 2)?.value || layer;
      elements.push({
        id: `EL-${++elemIdx}`,
        kind: 'BLOCK_COUNT',
        layerOrType: `${layer}:${blkName}`,
        label: `Bloco ${blkName}`,
        unit: 'un',
        quantity: 1
      });
    } else if (ent.type === 'TEXT' || ent.type === 'MTEXT') {
      const textVal = ent.data.find(d => d.code === 1)?.value?.trim();
      if (textVal) labels.push(textVal);
    }
  }

  return finalizeCadBimResult('DXF', fileName, content, elements, labels, buildDxfSvg(polysForSvg, segsForSvg, `Planta DXF — ${fileName}`));
}

function parseIfcContent(fileName: string, content: string): CadBimParseResult {
  const byId = new Map<string, { entity: string; args: string }>();
  const lineRe = /#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(([\s\S]*?)\)\s*;/gi;
  let match: RegExpExecArray | null;
  while ((match = lineRe.exec(content)) !== null) {
    byId.set(match[1], { entity: match[2].toUpperCase(), args: match[3] });
  }

  const quantityMap = new Map<string, { unit: 'm2' | 'm' | 'm3' | 'un'; value: number }>();
  for (const [id, rec] of byId.entries()) {
    const nums = rec.args.match(/-?\d+(?:\.\d+)?/g);
    const val = nums && nums.length > 0 ? Number(nums[nums.length - 1]) : 0;
    if (rec.entity === 'IFCQUANTITYAREA' && val > 0) quantityMap.set(id, { unit: 'm2', value: val });
    else if (rec.entity === 'IFCQUANTITYLENGTH' && val > 0) quantityMap.set(id, { unit: 'm', value: val });
    else if (rec.entity === 'IFCQUANTITYVOLUME' && val > 0) quantityMap.set(id, { unit: 'm3', value: val });
    else if (rec.entity === 'IFCQUANTITYCOUNT' && val > 0) quantityMap.set(id, { unit: 'un', value: val });
  }

  const elementQuantities = new Map<string, Array<{ unit: 'm2' | 'm' | 'm3' | 'un'; value: number }>>();
  for (const rec of byId.values()) {
    if (rec.entity !== 'IFCRELDEFINESBYPROPERTIES') continue;
    const refs = Array.from(rec.args.matchAll(/#(\d+)/g)).map(x => x[1]);
    if (refs.length < 2) continue;
    const psetId = refs[refs.length - 1];
    const pset = byId.get(psetId);
    if (!pset || pset.entity !== 'IFCELEMENTQUANTITY') continue;
    const qRefs = Array.from(pset.args.matchAll(/#(\d+)/g)).map(x => x[1]);
    const qVals = qRefs.map(id => quantityMap.get(id)).filter((v): v is { unit: 'm2' | 'm' | 'm3' | 'un'; value: number } => Boolean(v));
    if (qVals.length === 0) continue;
    for (const targetId of refs.slice(0, -1)) {
      if (!byId.has(targetId)) continue;
      const existing = elementQuantities.get(targetId) || [];
      existing.push(...qVals);
      elementQuantities.set(targetId, existing);
    }
  }

  const tracked = new Set([
    'IFCSPACE',
    'IFCWALL',
    'IFCWALLSTANDARDCASE',
    'IFCSLAB',
    'IFCCOLUMN',
    'IFCBEAM',
    'IFCDOOR',
    'IFCWINDOW',
    'IFCROOF',
    'IFCSTAIR'
  ]);

  const elements: CadBimExtractedElement[] = [];
  const labels: string[] = [];
  let idx = 0;

  for (const [id, rec] of byId.entries()) {
    if (!tracked.has(rec.entity)) continue;
    const nameMatch = rec.args.match(/'([^']{2,60})'/);
    const label = nameMatch ? nameMatch[1] : `${rec.entity} #${id}`;
    if (rec.entity === 'IFCSPACE') labels.push(label);

    const attached = elementQuantities.get(id) || [];
    if (attached.length > 0) {
      for (const q of attached) {
        elements.push({
          id: `BIM-${++idx}`,
          kind: 'BIM_ELEMENT',
          layerOrType: rec.entity,
          label,
          unit: q.unit,
          quantity: r2(q.value)
        });
      }
    } else {
      elements.push({
        id: `BIM-${++idx}`,
        kind: 'BIM_ELEMENT',
        layerOrType: rec.entity,
        label,
        unit: 'un',
        quantity: 1
      });
    }
  }

  const barData = elements.slice(0, 12).map(e => ({ label: `${e.layerOrType} · ${e.label}`, value: e.quantity }));
  return finalizeCadBimResult('IFC', fileName, content, elements, labels, buildSummaryBarSvg(`Modelo BIM IFC — ${fileName}`, barData));
}

function finalizeCadBimResult(
  format: CadBimFormat,
  fileName: string,
  content: string,
  elements: CadBimExtractedElement[],
  labels: string[],
  schematicSvg: string
): CadBimParseResult {
  const agg = new Map<string, { layerOrType: string; unit: 'm2' | 'm' | 'm3' | 'un'; count: number; total: number }>();
  let totalAreaM2 = 0;
  let totalLengthM = 0;
  let totalVolumeM3 = 0;
  let blocksCount = 0;

  for (const el of elements) {
    if (el.unit === 'm2') totalAreaM2 += el.quantity;
    else if (el.unit === 'm') totalLengthM += el.quantity;
    else if (el.unit === 'm3') totalVolumeM3 += el.quantity;
    else blocksCount += el.quantity;

    const k = `${el.layerOrType}|${el.unit}`;
    const cur = agg.get(k) || { layerOrType: el.layerOrType, unit: el.unit, count: 0, total: 0 };
    cur.count += 1;
    cur.total = r2(cur.total + el.quantity);
    agg.set(k, cur);
  }

  const summary: CadBimSummaryRow[] = Array.from(agg.values()).map(g => {
    const info = guessPriceAndDesc(g.layerOrType, g.unit);
    return {
      layerOrType: g.layerOrType,
      unit: g.unit,
      count: g.count,
      totalQuantity: r2(g.total),
      suggestedDescription: info.desc,
      suggestedUnitPrice: info.price
    };
  });

  const suggestedBoqItems: BoqLineItemInput[] = summary.map((s, i) => ({
    code: `${format}.${i + 1}`,
    chapter: `Levantamento ${format} (${s.layerOrType})`,
    description: s.suggestedDescription,
    unit: s.unit,
    contractQty: s.totalQuantity,
    unitPrice: s.suggestedUnitPrice,
    previousMeasuredQty: 0,
    currentMeasuredQty: 0
  }));

  const fileSha256 = `sha256:${createHash('sha256').update(content, 'utf8').digest('hex')}`;
  return {
    format,
    fileName,
    fileSha256,
    elementsCount: elements.length,
    totalAreaM2: r2(totalAreaM2),
    totalLengthM: r2(totalLengthM),
    totalVolumeM3: r2(totalVolumeM3),
    blocksCount: r2(blocksCount),
    labels,
    elements,
    summary,
    suggestedBoqItems,
    schematicSvg,
    parsedAt: new Date().toISOString()
  };
}

export function parseCadBimFile(fileName: string, contentText: string): CadBimParseResult {
  const cleanName = String(fileName || 'planta.dxf').trim();
  const text = String(contentText || '');
  if (!text.trim()) throw new Error('O ficheiro CAD/BIM está vazio.');

  const lower = cleanName.toLowerCase();
  const isIfc = lower.endsWith('.ifc') || text.toUpperCase().includes('ISO-10303-21');
  if (isIfc) {
    return parseIfcContent(cleanName, text);
  }
  return parseDxfContent(cleanName, text);
}
