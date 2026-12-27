# Rastreabilidade dos 310 Testes Funcionais (Separados dos 3 500 Cenários)

| Origem | Quantidade |
| --- | ---: |
| Testes executados no AE-01.3 (`P01–P75`) | 75 |
| Testes anteriores revalidados no AE-01.3 (`V19, V32, V34, V46–V50`) | 8 |
| Testes históricos preservados (commits anteriores) | 227 |
| **Total de identificadores funcionais** | **310** |
| Cenários profissionais (conjunto separado!) | **3 500** |

## Recuperação de Identificadores V46–V50 + Suplementares
- `V46` ← `GEN-01` (caso não executado permanece `NAO_EXECUTADO`)
- `V47` ← `GEN-02` (caso falhado produz `REPROVADO`)
- `V48` ← `GEN-03` (evidência inexistente ou `.log` reprova validador)
- `V49` ← `GEN-04` (resultado contraditório rejeitado)
- `V50` ← `GEN-05` (divergência de reconciliação bloqueia sucesso)
- `VA01` ← `GEN-06` (`PARCIAL`/`BLOQUEADO` preservados) · `VA02` ← `GEN-07` (ausência de resultado impede aprovação automática)
