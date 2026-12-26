# Relatório dos 15 Cenários Complementares de Chat (C01–C15)

| ID | Cenário | Estado |
| --- | --- | --- |
| C01 | Pedido de baixo risco sem necessidade de aprovação | **APROVADO** |
| C02 | Pedido acima do limite financeiro bloqueado (409 LIMIT_EXCEEDED) | **APROVADO** |
| C03 | Pedido em moeda estrangeira (USD) sem política cambial retido/bloqueado | **APROVADO** |
| C04 | Informação insuficiente gera AGUARDA_INFORMACAO sem reserva | **APROVADO** |
| C05 | Informação contraditória bloqueia reserva e solicita confirmação | **APROVADO** |
| C06 | Rejeição humana liberta reserva financeira | **APROVADO** |
| C07 | Cancelamento liberta reserva financeira | **APROVADO** |
| C08 | Aprovação expirada recusa execução e liberta reserva | **APROVADO** |
| C09 | Revogação antes da execução impede execução e liberta reserva | **APROVADO** |
| C10 | Aprovação dupla exige 2 aprovadores distintos e executa após a 2.ª aprovação | **APROVADO** |
| C11 | Tentativa de auto-aprovação bloqueada (segregação de funções) | **APROVADO** |
| C12 | Suspensão de emergência impede execução automática após aprovação | **APROVADO** |
| C13 | Reinício da API entre pedido e aprovação preserva contexto e executa | **APROVADO** |
| C14 | Duas ordens concorrentes nunca ultrapassam o limite (1 aceite, 1 bloqueada) | **APROVADO** |
| C15 | Pedido fora de competência / perfil AUDITOR recusado (403) | **APROVADO** |
