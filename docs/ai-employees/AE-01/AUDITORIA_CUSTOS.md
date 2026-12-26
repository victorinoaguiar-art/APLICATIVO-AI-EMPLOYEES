# Auditoria de Custos e Modelo Comercial (em AOA)

## Indicadores Reais vs Demonstração / Heurísticos

| Indicador | Origem Actual | Classificação |
|---|---|---|
| Tokens consumidos (Gemini) | `usageMetadata` em `ModelGateway.ts` | **Real** *(fallback `100/50` se ausente!)* |
| Custo USD / AOA por execução | Taxa blended única `USD 0,0000025/tok` e `920 AOA/USD` fixa | **Estimado / Aproximado** *(não separa input vs output nem modelo)* |
| Horas humanas poupadas | `estimateHumanHoursForTask()` (`0,65h–4,5h` fixa) | **Heurística fixa** *(não calibrada por cliente)* |
| ROI exibido (`7 234x` no teste demo) | Apenas custo LLM vs valor heurístico | **Incompleto / Superestimado** *(omite assinatura SaaS, infra e revisão humana)* |
| Receita MRR / ARR / Churn | `CommerceScreens.tsx` / adapters billing | **Simulação / Não activo** *(sem subscrições pagas live)* |
| White-label / Parceiros | `whitelabel_configs` em DB | **Estrutural** *(sem facturação automática de parceiros)* |

## Metodologia Completa de Custo Mensal em AOA (Configurável)

- **Taxa de câmbio interna de referência:** `920,00 AOA / USD` *(hardcoded em `apps/api/src/routes/growthRoutes.ts:22`; data/fonte BNA oficial não integrada — parametrizar com data e fonte!)*

| Componente de Custo | Parâmetro / Fonte | Valor de Referência / Estado |
|---|---|---|
| Tokens de entrada (LLM) | Preço oficial por modelo/milhão | **POR PREENCHER** (separar de output) |
| Tokens de saída (LLM) | Preço oficial por modelo/milhão | **POR PREENCHER** (tipicamente 4×–8× mais caro que input) |
| Processamento de documentos / OCR | CPU local ou serviço OCR externo | **POR PREENCHER** |
| Serviços de voz (STT / TTS / Twilio) | Por minuto Twilio / API | **POR PREENCHER** |
| Armazenamento (PG + S3 backups) | GB/mês Hetzner | **POR PREENCHER** |
| Infraestrutura VPS Hetzner CX23 | Factura Hetzner Cloud | Confirmar factura mensal actual |
| Reprocessamentos / retries | % histórico medido (~4,4% nas Fases 1–12) | Incluir margem de segurança de 10% |
| Suporte humano e onboarding | Horas/cliente/mês | **POR PREENCHER** |

**Fórmula recomendada de ROI real (AE-07):**
`ROI (%) = ((Valor Horas Poupadas Calibradas - Custo Revisao Humana - Assinatura SaaS - Custos Directos IA/Integracoes) / (Assinatura SaaS + Custos Directos IA/Integracoes)) × 100`
