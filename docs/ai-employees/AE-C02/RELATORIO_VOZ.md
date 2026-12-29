# Relatório de Comunicação por Voz (M57) — AE-C02 §15

- Catálogo de vozes configurável (`pt-ao-executivo-neutro`, `pt-pt-executiva-clara`, `ext-cloud-neural-pt`).
- Controlo de custos em AOA (local `0,00 Kz`).
- Botão **Interromper Resposta** e endpoint `POST /api/v1/product/voice/sessions/:id/interrupt`.
- Operações sensíveis / pagamentos por voz bloqueados com HTTP `428` até confirmação visual explícita.
- **Pendência externa:** fornecedor STT/TTS neural e validação de sotaques regionais de Angola.