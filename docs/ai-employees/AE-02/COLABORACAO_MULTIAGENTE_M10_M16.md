# Colaboração Multiagente (M10–M16)

- **M10 Director-Geral Digital:** Orquestra 8 especialistas sobre 3 dossiers sintéticos com síntese executiva e decisões humanas pendentes.
- **M11 Delegação:** Ciclo multi-salto bloqueado por BFS, limite de profundidade e tecto estrito de autonomia.
- **M12 Equipas Multidisciplinares:** Gestão em `digital_teams_rel` com orçamento em AOA.
- **M13 Reuniões:** Pareceres individuais e acta SHA-256 persistida em `agent_meeting_minutes_rel`.
- **M14 Revisão Independente:** Segregação de funções (`preparer_role_key <> reviewer_role_key`).
- **M15 Conflitos:** Maioria simples bloqueada (`majority_auto_decision_blocked = TRUE`), resolução humana restrita a APPROVER/ADMIN.
- **M16 Substituição Segura:** Idempotência e bloqueio de contorno de suspensão de emergência (`409`).
