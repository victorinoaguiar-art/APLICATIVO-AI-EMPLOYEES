import { createHash } from 'node:crypto';

export type CpuComponentCategory = 'MATERIAL' | 'MAO_OBRA' | 'EQUIPAMENTO' | 'SUBEMPREITADA';

export interface CpuComponentInput {
  category: CpuComponentCategory;
  description: string;
  unit: string;
  coefficient: number;
  unitCost: number;
}

export interface EngineeringCpuInput {
  code: string;
  name: string;
  chapter: string;
  unit: string;
  currency?: string;
  bdiRate?: number; // ex.: 0.25 = 25%
  components: CpuComponentInput[];
}

export interface EngineeringCpuComputation {
  code: string;
  name: string;
  chapter: string;
  unit: string;
  currency: string;
  bdiRate: number;
  components: Array<CpuComponentInput & { subtotal: number }>;
  materialsCost: number;
  laborCost: number;
  equipmentCost: number;
  subcontractCost: number;
  directCost: number;
  bdiAmount: number;
  finalUnitPrice: number;
  costBreakdownPct: {
    materials: number;
    labor: number;
    equipment: number;
    subcontract: number;
  };
  calculationSha256: string;
  computedAt: string;
}

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export function computeEngineeringCpu(input: EngineeringCpuInput): EngineeringCpuComputation {
  const code = String(input.code || '').trim();
  const name = String(input.name || '').trim();
  if (!code || !name) {
    throw new Error('Código e descrição da composição (CPU) são obrigatórios.');
  }
  const comps = Array.isArray(input.components) ? input.components : [];
  if (comps.length === 0) {
    throw new Error('Adicione pelo menos 1 insumo (material, mão-de-obra ou equipamento).');
  }
  const currency = String(input.currency || 'AOA').trim().toUpperCase();
  const bdiRate = Math.max(0, Math.min(Number(input.bdiRate ?? 0.25), 2));

  let materialsCost = 0;
  let laborCost = 0;
  let equipmentCost = 0;
  let subcontractCost = 0;

  const computedComponents = comps.map(c => {
    const coefficient = Math.max(0, Number(c.coefficient) || 0);
    const unitCost = Math.max(0, Number(c.unitCost) || 0);
    const subtotal = r2(coefficient * unitCost);
    if (c.category === 'MATERIAL') materialsCost += subtotal;
    else if (c.category === 'MAO_OBRA') laborCost += subtotal;
    else if (c.category === 'EQUIPAMENTO') equipmentCost += subtotal;
    else subcontractCost += subtotal;
    return {
      category: c.category,
      description: String(c.description || 'Insumo'),
      unit: String(c.unit || 'un'),
      coefficient,
      unitCost,
      subtotal
    };
  });

  materialsCost = r2(materialsCost);
  laborCost = r2(laborCost);
  equipmentCost = r2(equipmentCost);
  subcontractCost = r2(subcontractCost);

  const directCost = r2(materialsCost + laborCost + equipmentCost + subcontractCost);
  const bdiAmount = r2(directCost * bdiRate);
  const finalUnitPrice = r2(directCost + bdiAmount);

  const base = directCost > 0 ? directCost : 1;
  const costBreakdownPct = {
    materials: r2((materialsCost / base) * 100),
    labor: r2((laborCost / base) * 100),
    equipment: r2((equipmentCost / base) * 100),
    subcontract: r2((subcontractCost / base) * 100)
  };

  const hashPayload = JSON.stringify({ code, name, currency, bdiRate, directCost, finalUnitPrice });
  const calculationSha256 = `sha256:${createHash('sha256').update(hashPayload, 'utf8').digest('hex')}`;

  return {
    code,
    name,
    chapter: String(input.chapter || 'Geral'),
    unit: String(input.unit || 'un'),
    currency,
    bdiRate,
    components: computedComponents,
    materialsCost,
    laborCost,
    equipmentCost,
    subcontractCost,
    directCost,
    bdiAmount,
    finalUnitPrice,
    costBreakdownPct,
    calculationSha256,
    computedAt: new Date().toISOString()
  };
}

export const DEFAULT_ANGOLA_CPUS: EngineeringCpuInput[] = [
  {
    code: 'CPU-BET-01',
    name: 'Betão armado C25/30 em fundações e estrutura',
    chapter: 'Estrutura',
    unit: 'm3',
    currency: 'AOA',
    bdiRate: 0.25,
    components: [
      { category: 'MATERIAL', description: 'Betão pronto C25/30', unit: 'm3', coefficient: 1.05, unitCost: 78000 },
      { category: 'MATERIAL', description: 'Aço A500NR (armadura)', unit: 'kg', coefficient: 85, unitCost: 420 },
      { category: 'MAO_OBRA', description: 'Pedreiro e armador (equipa)', unit: 'h', coefficient: 6, unitCost: 2200 },
      { category: 'EQUIPAMENTO', description: 'Vibrador de betão e bomba', unit: 'h', coefficient: 1.2, unitCost: 8500 }
    ]
  },
  {
    code: 'CPU-ALV-01',
    name: 'Alvenaria em bloco de cimento 15 cm com argamassa M5',
    chapter: 'Alvenaria',
    unit: 'm2',
    currency: 'AOA',
    bdiRate: 0.22,
    components: [
      { category: 'MATERIAL', description: 'Bloco de cimento 15x20x40', unit: 'un', coefficient: 12.5, unitCost: 520 },
      { category: 'MATERIAL', description: 'Argamassa M5 (cimento + areia)', unit: 'm3', coefficient: 0.025, unitCost: 62000 },
      { category: 'MAO_OBRA', description: 'Pedreiro + servente', unit: 'h', coefficient: 1.4, unitCost: 2100 }
    ]
  },
  {
    code: 'CPU-REB-01',
    name: 'Reboco interior e exterior em duas camadas',
    chapter: 'Revestimentos',
    unit: 'm2',
    currency: 'AOA',
    bdiRate: 0.22,
    components: [
      { category: 'MATERIAL', description: 'Argamassa de cimento e areia fina', unit: 'm3', coefficient: 0.03, unitCost: 68000 },
      { category: 'MAO_OBRA', description: 'Pedreiro + servente', unit: 'h', coefficient: 1.1, unitCost: 2100 }
    ]
  },
  {
    code: 'CPU-ESC-01',
    name: 'Escavação mecânica para sapatas e valas',
    chapter: 'Fundações',
    unit: 'm3',
    currency: 'AOA',
    bdiRate: 0.20,
    components: [
      { category: 'EQUIPAMENTO', description: 'Retroescavadora com operador', unit: 'h', coefficient: 0.18, unitCost: 32000 },
      { category: 'MAO_OBRA', description: 'Servente de apoio', unit: 'h', coefficient: 0.6, unitCost: 1300 }
    ]
  },
  {
    code: 'CPU-PAV-01',
    name: 'Pavimento cerâmico porcelanato 60x60 cm',
    chapter: 'Acabamentos',
    unit: 'm2',
    currency: 'AOA',
    bdiRate: 0.25,
    components: [
      { category: 'MATERIAL', description: 'Porcelanato 60x60 cm', unit: 'm2', coefficient: 1.1, unitCost: 11500 },
      { category: 'MATERIAL', description: 'Cimento cola e betume', unit: 'kg', coefficient: 5, unitCost: 680 },
      { category: 'MAO_OBRA', description: 'Ladrilhador + servente', unit: 'h', coefficient: 1.5, unitCost: 2400 }
    ]
  },
  {
    code: 'CPU-PIN-01',
    name: 'Pintura acrílica 2 demãos com primário',
    chapter: 'Acabamentos',
    unit: 'm2',
    currency: 'AOA',
    bdiRate: 0.20,
    components: [
      { category: 'MATERIAL', description: 'Tinta acrílica lavável', unit: 'L', coefficient: 0.28, unitCost: 4800 },
      { category: 'MATERIAL', description: 'Primário selante', unit: 'L', coefficient: 0.12, unitCost: 3600 },
      { category: 'MAO_OBRA', description: 'Pintor qualificado', unit: 'h', coefficient: 0.65, unitCost: 2200 }
    ]
  }
];
