# TRSheet — Planilhador de Termos de Referência e Especificações Técnicas

Aplicação web (100% client-side, sem necessidade de Node.js ou backend) para importar **Termos de Referência (TR)** e planilhar automaticamente itens, quantitativos, valores estimados, especificações técnicas, normas/certificações e matriz de conformidade.

## Funcionalidades

- **Importação Multi-formato**:
  - `.docx` (Word) — extrator nativo no navegador que preserva parágrafos e tabelas do documento
  - `.pdf` — reconstrução de linhas e colunas via PDF.js
  - `.txt`, `.md`, `.html`, `.csv`, `.tsv`, `.rtf` e colagem direta de texto (SEI / ComprasGov)
  - `.json` — reimportação de projetos salvos do TRSheet
- **Segmentação Automática de Editais Completos**:
  - Identifica automaticamente todas as seções do documento importado: **Corpo Principal do Edital**, **Termo de Referência**, **Anexos do Termo de Referência** (ex.: detalhamento técnico, SLA/IMR, memorial descritivo), **Estudo Técnico Preliminar (ETP)**, **Minuta de Contrato**, **Minuta da Ata de Registro de Preços (ARP)**, **Declarações e Modelos** e **Outros Anexos**
  - Extrai itens e especificações técnicas **exclusivamente do Termo de Referência e dos Anexos do Termo de Referência**, evitando ruído de cláusulas contratuais, habilitação, ETP ou declarações
  - Aba dedicada **Seções do Edital** para auditar, reclassificar ou ajustar manualmente o escopo e reprocessar em 1 clique
- **Extração Estruturada Automática (Motor Local + IA Opcional)**:
  - Metadados do TR (Órgão, Processo SEI, Modalidade, Objeto, Prazo Global)
  - Planilha de Itens (Lote, Item, CATMAT/CATSER, Descrição, Categoria, Unidade, Quantidade, Valor Unitário e Total, Garantia, Prazo)
  - Matriz de Especificações Técnicas requisito a requisito (Parâmetro, Especificação Exigida, Criticidade, Métricas/Valores, Normas ABNT/ISO/ANATEL/INMETRO/NR/LGPD, Conformidade e Evidência)
- **Conferência Lado a Lado (`TR ↔ Planilha`)**:
  - Visualização do texto original com marcação por cores e navegação sincronizada para a linha exata
  - Seleção de qualquer trecho do documento para adicionar diretamente como especificação técnica
- **Exportação Profissional**:
  - **Excel nativo (`.xlsx`)** com 4 abas formatadas (`Resumo_TR`, `Planilha_Itens` com fórmulas `=SUM`, `Especificacoes_Tecnicas` e `Normas_e_Certificacoes`)
  - **CSV (PT-BR UTF-8 BOM com `;`)** compatível com acentuação no Excel em português
  - **Copiar TSV** para colar direto no Excel ou Google Sheets
  - **Backup JSON** e **Impressão / PDF**

## Como executar

### Opção 1 — Abrir diretamente
Abra o arquivo `index.html` no navegador (Chrome, Edge ou Firefox).

### Opção 2 — Servidor local em PowerShell (Windows)
```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Port 8765
```
Acesse `http://localhost:8765`.
