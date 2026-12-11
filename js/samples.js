// Realistic Brazilian Termos de Referência (Lei nº 14.133/2021) for instant testing & demonstration

window.TR_SAMPLES = [
  {
    id: 'edital-completo-7-secoes',
    title: 'Edital Completo — Pregão Eletrônico nº 084/2026 (7 seções)',
    subtitle: 'Corpo do Edital + TR + Anexo do TR (SLA/IMR) + ETP + Minuta Contrato + ARP + Declarações',
    tag: 'Edital Completo (Filtro Automático)',
    content: `EDITAL DE PREGÃO ELETRÔNICO Nº 084/2026 — SISTEMA DE REGISTRO DE PREÇOS
ÓRGÃO: Ministério Público Estadual — Diretoria de Tecnologia da Informação
PROCESSO SEI Nº: 2026.0210.004519-3
MODALIDADE: Pregão Eletrônico — Menor Preço por Item (Lei nº 14.133/2021)

1. DO OBJETO DA LICITAÇÃO
1.1. O objeto da presente licitação é o registro de preços para eventual aquisição de servidores de rede rack 2U e solução de armazenamento Storage SAN All-Flash, com serviços de instalação e garantia, conforme condições estabelecidas neste Edital e seus anexos.

2. DA PARTICIPAÇÃO NA LICITAÇÃO E CREDENCIAMENTO
2.1. Poderão participar deste Pregão os interessados previamente credenciados no Sistema de Cadastramento Unificado de Fornecedores (SICAF) e no Portal Nacional de Contratações Públicas (PNCP).
2.2. Impugnação e Esclarecimentos: Qualquer pessoa é parte legítima para impugnar este Edital em até 3 dias úteis antes da data da abertura do certame.

3. DA HABILITAÇÃO ECONÔMICO-FINANCEIRA
3.1. Comprovação de patrimônio líquido mínimo de 10% do valor estimado da contratação e certidão negativa de falência.
3.2. Garantia da Proposta: Não será exigida garantia de proposta (1%) nesta etapa.

15. DOS ANEXOS INTEGRANTES DESTE EDITAL
15.1. Integram este Edital, para todos os fins e efeitos, os seguintes anexos:
15.1.1. ANEXO I - Termo de Referência;
15.1.2. ANEXO I-A - Anexo do Termo de Referência: Instalação e Acordo de Nível de Serviço (SLA/IMR);
15.1.3. APÊNDICE DO ANEXO I - Estudo Técnico Preliminar (ETP);
15.1.4. ANEXO II - Minuta de Termo de Contrato;
15.1.5. ANEXO III - Minuta da Ata de Registro de Preços (ARP);
15.1.6. ANEXO IV - Modelos de Declarações.

ANEXO I — TERMO DE REFERÊNCIA

1. OBJETO
1.1. Registro de preços para aquisição de servidores corporativos de alto desempenho em formato rack 2U e solução de armazenamento Storage SAN All-Flash NVMe para ampliação da nuvem privada institucional, incluindo instalação, comissionamento e garantia técnica on-site.

2. PLANILHA ESTIMATIVA DE QUANTITATIVOS E VALORES
| Lote | Item | CATMAT | Descrição Resumida | Unidade | Quantidade | Valor Unitário Estimado | Valor Total Estimado |
| 1 | 1 | 485210 | Servidor Corporativo Rack 2U Dual Socket (Virtualização) | UN | 6 | R$ 78.500,00 | R$ 471.000,00 |
| 1 | 2 | 486940 | Storage SAN All-Flash NVMe 100 TB Líquidos | UN | 2 | R$ 345.000,00 | R$ 690.000,00 |

3. ESPECIFICAÇÕES TÉCNICAS DETALHADAS

ITEM 1 — Servidor Corporativo Rack 2U Dual Socket (CATMAT: 485210)
Quantidade: 6 unidades | Lote: 1 | Valor Unitário Estimado: R$ 78.500,00
3.1.1. Processadores: Deverá possuir obrigatoriamente 2 processadores x86-64 físicos instalados, mínimo de 32 cores (64 threads) por processador, frequência base mínima de 2,4 GHz e cache L3 mínimo de 60 MB por socket.
3.1.2. Memória RAM: Mínimo de 512 GB DDR5 ECC Registered (RDIMM) a 4800 MT/s distribuídos de forma balanceada entre os canais, com capacidade mínima de expansão até 4 TB.
3.1.3. Armazenamento Interno: 2 discos SSD NVMe M.2 de 480 GB em RAID 1 por hardware dedicados ao hipervisor, mais chassi com mínimo de 8 baias frontais hot-swap de 2,5 polegadas.
3.1.4. Interfaces de Rede e SAN: 4 portas Ethernet 25 Gbps SFP28 com transceivers ópticos inclusos, 2 portas Ethernet 1 Gbps RJ-45 e 2 placas HBA Fibre Channel dual-port de 32 Gbps (FC 32 Gbps).
3.1.5. Gerenciamento e Segurança: Controladora de gerenciamento fora de banda (out-of-band) dedicada com porta RJ-45 exclusiva, suporte a Redfish, SNMPv3, console remoto HTML5 e módulo criptográfico TPM 2.0 obrigatório.
3.1.6. Alimentação e Chassi: Formato Rack 2U padrão EIA-310-E (19 polegadas) com trilhos deslizantes e braço organizador de cabos; 2 fontes de alimentação redundantes hot-swap de no mínimo 1.400 W com certificação 80 Plus Titanium.
3.1.7. Garantia: Garantia técnica on-site de 60 meses em regime 24x7 com atendimento em até 4 horas corridas e retenção de discos defeituosos pelo órgão.

ITEM 2 — Storage SAN All-Flash NVMe 100 TB Líquidos (CATMAT: 486940)
Quantidade: 2 unidades | Lote: 1 | Valor Unitário Estimado: R$ 345.000,00
3.2.1. Arquitetura e Controladoras: Arquitetura ativo-ativo com 2 controladoras redundantes hot-swap sem ponto único de falha, mínimo de 256 GB de memória cache total (128 GB por controladora) protegida contra queda de energia.
3.2.2. Capacidade Líquida: Mínimo de 100 TB úteis (líquidos) após proteção RAID 6 ou equivalente, compostos exclusivamente por unidades SSD NVMe Enterprise, vedado o uso de discos mecânicos (HDD) ou SAS híbridos.
3.2.3. Desempenho: Capacidade sustentada mínima de 250.000 IOPS em blocos de 8 KB (70% leitura / 30% escrita) com latência média inferior a 1 ms.
3.2.4. Conectividade Front-End: Mínimo de 8 portas Fibre Channel 32 Gbps (4 por controladora) e 4 portas Ethernet 25 Gbps iSCSI, acompanhadas de todos os transceivers SFP+/SFP28 e cabos ópticos OM4 de 5 metros.
3.2.5. Recursos de Software: Licenciamento perpétuo integral para snapshots, thin provisioning, deduplicação e compressão inline, replicação síncrona e assíncrona entre sites e criptografia AES-256 em repouso.
3.2.6. Garantia e Normas: Garantia on-site de 60 meses 24x7 com reposição de peças em até 4 horas, conformidade RoHS, ENERGY STAR e ABNT NBR 14136 / IEC 60320 C13/C19.

4. PRAZO DE ENTREGA
4.1. O prazo máximo de entrega dos equipamentos será de 45 dias corridos a contar da emissão da Ordem de Fornecimento.

ANEXO I-A — ANEXO DO TERMO DE REFERÊNCIA: INSTALAÇÃO E ACORDO DE NÍVEL DE SERVIÇO (SLA / IMR)

1. REQUISITOS TÉCNICOS DE INSTALAÇÃO E COMISSIONAMENTO
1.1. Rackeamento e Cabeamento: A contratada deverá executar a instalação física nos racks do Data Center principal, etiquetagem padronizada conforme norma TIA-606 e certificação dos enlaces ópticos OM4.
1.2. Comissionamento e Integração: Configuração obrigatória do cluster de virtualização, zoneamento dos switches SAN Fibre Channel, criação dos volumes LUN, testes de failover de controladora e emissão de relatório As-Built.
1.3. Transferência de Conhecimento: Repasse tecnológico prático de no mínimo 24 horas para até 6 técnicos do órgão, com material didático em Português do Brasil.

2. TABELA DE NÍVEIS MÍNIMOS DE SERVIÇO (SLA / IMR)
| Severidade / Indicador | Tempo de Resposta | Tempo de Solução / Reposição | Disponibilidade / Meta |
| Severidade 1 (Parada Crítica / Indisponibilidade Total) | Até 15 minutos | Até 4 horas corridas (24x7) | 99,99% de disponibilidade anual |
| Severidade 2 (Degradação / Falha de Componente Redundante) | Até 30 minutos | Até 8 horas corridas | Reposição on-site sem janela de parada |
| Severidade 3 (Dúvidas Técnicas / Atualização de Firmware) | Até 4 horas úteis | Até 2 dias úteis | Suporte em Português (Brasil) |

APÊNDICE DO ANEXO I — ESTUDO TÉCNICO PRELIMINAR (ETP)

1. DESCRIÇÃO DA NECESSIDADE
1.1. O parque atual possui servidores adquiridos em 2019 com taxa média de ocupação de CPU de 87% e armazenamento em 91% de capacidade, gerando risco de indisponibilidade dos sistemas judiciais.
2. LEVANTAMENTO DE MERCADO E ESTIMATIVA PRELIMINAR
2.1. Foram consultadas 3 soluções de mercado (Fornecedor A, Fornecedor B e Fornecedor C), descartando-se o modelo de locação em nuvem pública por apresentar custo total de propriedade (TCO) 42% superior em 5 anos.
2.2. Estimativa histórica inicial no ETP: R$ 1.250.000,00 (valor preliminar ajustado na pesquisa de preços do TR).

ANEXO II — MINUTA DE TERMO DE CONTRATO

CLÁUSULA PRIMEIRA — DO OBJETO E VIGÊNCIA
1.1. O presente Termo de Contrato tem vigência de 12 meses contados da data de sua assinatura, prorrogável na forma dos arts. 106 e 107 da Lei nº 14.133/2021.

CLÁUSULA OITAVA — DO REAJUSTE E PAGAMENTO
8.1. Os preços serão reajustados anualmente mediante aplicação do índice IPCA/IBGE.
8.2. O pagamento será efetuado em até 30 dias após o atesto definitivo da nota fiscal.

CLÁUSULA DÉCIMA — DAS SANÇÕES ADMINISTRATIVAS
10.1. Multa moratória de 0,5% por dia de atraso injustificado até o limite de 15 dias, e multa compensatória de 10% sobre o valor total do contrato em caso de inexecução total.

ANEXO III — MINUTA DA ATA DE REGISTRO DE PREÇOS (ARP)

1. DA VALIDADE DA ATA
1.1. A validade da Ata de Registro de Preços será de 12 meses, podendo ser prorrogada por igual período mediante comprovação da vantajosidade do preço.
2. DA ADESÃO À ATA DE REGISTRO DE PREÇOS
2.1. As aquisições ou contratações adicionais por órgãos não participantes (carona) não poderão exceder, por órgão ou entidade, a 50% dos quantitativos dos itens registrados.

ANEXO IV — MODELOS DE DECLARAÇÕES

MODELO 1 — DECLARAÇÃO UNIFICADA DE HABILITAÇÃO
A empresa [RAZÃO SOCIAL], inscrita no CNPJ sob o nº [CNPJ], declara que cumpre o disposto no inciso XXXIII do art. 7º da Constituição Federal (não emprega menor de 18 anos em trabalho noturno, perigoso ou insalubre) e que inexistem fatos impeditivos para sua habilitação.

MODELO 2 — DECLARAÇÃO DE ENQUADRAMENTO COMO ME / EPP
Declara, sob as penas da lei, que cumpre os requisitos estabelecidos no artigo 3º da Lei Complementar nº 123/2006 para usufruir do tratamento favorecido.`
  },
  {
    id: 'tr-ti-equipamentos',
    title: 'TR 042/2026 — Aquisição de Equipamentos de TI',
    subtitle: 'Notebooks corporativos, monitores ergonômicos e switches gerenciáveis (3 itens)',
    tag: 'Tecnologia da Informação',
    content: `TERMO DE REFERÊNCIA Nº 042/2026
ÓRGÃO: Secretaria de Estado de Tecnologia e Inovação Digital (SETID)
PROCESSO SEI Nº: 2026.0145.008912-7
MODALIDADE: Pregão Eletrônico — Menor Preço por Item (Lei nº 14.133/2021)

1. OBJETO
1.1. Aquisição de equipamentos de informática (notebooks corporativos, monitores LED ergonômicos e switches gerenciáveis L2/L3) para modernização do parque tecnológico das unidades administrativas, conforme condições, quantidades e exigências estabelecidas neste Termo de Referência.

2. PLANILHA ESTIMATIVA DE QUANTITATIVOS E VALORES
| Lote | Item | CATMAT | Descrição Resumida | Unidade | Quantidade | Valor Unitário Estimado | Valor Total Estimado |
| 1 | 1 | 482910 | Notebook Corporativo 14 polegadas | UN | 45 | R$ 6.850,00 | R$ 308.250,00 |
| 1 | 2 | 476321 | Monitor LED IPS 24 polegadas Full HD com ajuste de altura | UN | 90 | R$ 1.290,00 | R$ 116.100,00 |
| 2 | 3 | 469104 | Switch Gerenciável L2/L3 48 Portas Gigabit PoE+ | UN | 12 | R$ 14.400,00 | R$ 172.800,00 |

3. ESPECIFICAÇÕES TÉCNICAS DETALHADAS

ITEM 1 — Notebook Corporativo 14 polegadas (CATMAT: 482910)
Quantidade: 45 unidades | Lote: 1 | Valor Unitário Estimado: R$ 6.850,00
3.1.1. Processador: Mínimo de 10 núcleos físicos (arquitetura x86-64), frequência turbo mínima de 4,4 GHz, cache mínimo de 12 MB, pontuação mínima de 14.000 pontos no benchmark PassMark CPU Mark.
3.1.2. Memória RAM: Mínimo de 16 GB DDR5-4800 MHz, expansível obrigatoriamente até 32 GB através de pelo menos 2 slots SODIMM.
3.1.3. Armazenamento: Unidade SSD NVMe M.2 PCIe Gen4 de no mínimo 512 GB, com suporte à criptografia por hardware (TCG Opal 2.0).
3.1.4. Tela: Display antirreflexo de 14 polegadas, painel IPS, resolução mínima Full HD (1920 x 1080 pixels), brilho mínimo de 300 nits.
3.1.5. Conectividade: Placa de rede sem fio Wi-Fi 6E (IEEE 802.11ax) homologada pela ANATEL, Bluetooth 5.3, 1 porta Ethernet RJ-45 Gigabit, mínimo de 2 portas USB-C (sendo ao menos 1 Thunderbolt 4 / USB4 com Power Delivery), 2 portas USB-A 3.2 e 1 saída HDMI 2.0.
3.1.6. Segurança: Chip TPM 2.0 dedicado obrigatório, leitor de impressões digitais integrado e obturador físico de privacidade para câmera Full HD (1080p).
3.1.7. Bateria e Peso: Bateria interna com capacidade mínima de 54 Wh e autonomia mínima de 10 horas; peso máximo de 1,55 kg com bateria instalada.
3.1.8. Teclado e Sistema Operacional: Teclado retroiluminado padrão ABNT2 com tecla Ç; licença OEM Windows 11 Pro 64 bits em Português (Brasil).
3.1.9. Certificações e Normas: Certificação ENERGY STAR 8.0, EPEAT Gold, conformidade RoHS, homologação ANATEL e compatibilidade com a norma ABNT NBR 14136 (plugue elétrico).
3.1.10. Garantia: Garantia técnica on-site de 36 meses prestada pelo fabricante ou rede autorizada, com tempo máximo de atendimento de até 2 dias úteis (NBD).

ITEM 2 — Monitor LED IPS 24 polegadas Full HD com ajuste de altura (CATMAT: 476321)
Quantidade: 90 unidades | Lote: 1 | Valor Unitário Estimado: R$ 1.290,00
3.2.1. Painel e Resolução: Tela de 23,8 a 24,5 polegadas, tecnologia IPS com revestimento antirreflexo, resolução nativa 1920 x 1080 pixels (Full HD) a 60 Hz ou superior.
3.2.2. Qualidade de Imagem: Brilho mínimo de 250 cd/m², contraste estático mínimo de 1000:1, ângulo de visão mínimo de 178°/178° e cobertura mínima de 99% sRGB.
3.2.3. Ergonomia: Base obrigatória com ajuste de altura (mínimo de 130 mm), inclinação, giro lateral e rotação pivô 90°, além de furação padrão VESA 100x100 mm.
3.2.4. Conexões: Mínimo de 1 entrada HDMI 1.4, 1 entrada DisplayPort 1.2 e hub USB integrado com ao menos 4 portas USB-A (desejável porta USB-C com fornecimento de energia de 65 W).
3.2.5. Conforto Visual e Normas: Tecnologia Flicker-Free e redução de luz azul certificada TÜV Rheinland; certificação ENERGY STAR e norma de ergonomia NR-17.
3.2.6. Garantia: Garantia mínima de 36 meses on-site com substituição avançada em caso de defeito de pixel.

ITEM 3 — Switch Gerenciável L2/L3 48 Portas Gigabit PoE+ (CATMAT: 469104)
Quantidade: 12 unidades | Lote: 2 | Valor Unitário Estimado: R$ 14.400,00
3.3.1. Portas de Acesso e Uplink: 48 portas RJ-45 10/100/1000 Mbps com suporte PoE+ (IEEE 802.3af/at) e orçamento mínimo de potência de 740 W; mínimo de 4 portas uplink SFP+ 10 Gbps.
3.3.2. Desempenho: Capacidade de comutação (switching capacity) mínima de 176 Gbps e taxa de encaminhamento mínima de 130 Mpps; tabela MAC de no mínimo 16.000 endereços.
3.3.3. Recursos L2/L3: Suporte obrigatório a VLANs IEEE 802.1Q (mínimo 4.094 VLANs), Spanning Tree (STP/RSTP/MSTP), LACP (IEEE 802.3ad), roteamento estático IPv4/IPv6, OSPF e empilhamento físico (stacking) de até 4 unidades.
3.3.4. Segurança e Gerenciamento: Autenticação IEEE 802.1X, DHCP Snooping, ACLs L2/L3/L4, gerenciamento via CLI SSHv2, HTTPS, SNMPv3 e Syslog; vedado o uso exclusivo de gerenciamento em nuvem com assinatura recorrente.
3.3.5. Alimentação e Montagem: Fonte de alimentação redundante interna ou modular hot-swap (100-240 VAC, 50/60 Hz) e kit de montagem em rack padrão 19 polegadas (1U).
3.3.6. Garantia e Suporte: Garantia de 60 meses com atualização de firmware inclusa e substituição de hardware (RMA) em até 48 horas corridas.

4. PRAZO DE ENTREGA E CONDIÇÕES GERAIS
4.1. O prazo máximo para entrega dos equipamentos será de 30 dias corridos contados do recebimento da Ordem de Fornecimento.
4.2. Todos os equipamentos deverão ser novos, de primeiro uso, acondicionados em embalagens originais do fabricante e acompanhados de nota fiscal e manual em português.`
  },
  {
    id: 'tr-datacenter-infra',
    title: 'TR 018/2026 — Infraestrutura de Data Center',
    subtitle: 'Nobreak 30 kVA, Ar-Condicionado de Precisão e Rack 42U (3 itens)',
    tag: 'Engenharia & Infraestrutura',
    content: `TERMO DE REFERÊNCIA Nº 018/2026
ÓRGÃO: Tribunal Regional de Contas — Diretoria de Engenharia e Infraestrutura
PROCESSO ADMINISTRATIVO Nº: PA-2026/03421
CRITÉRIO DE JULGAMENTO: Menor Preço Global por Grupo

1. OBJETO
Contratação de empresa especializada para fornecimento, instalação e comissionamento de equipamentos de energia crítica e climatização de precisão para sala-cofre / Data Center principal.

2. ESPECIFICAÇÕES TÉCNICAS DOS ITENS

LOTE 1 — ENERGIA E CLIMATIZAÇÃO CRÍTICA

ITEM 1: Nobreak (UPS) Trifásico Online Dupla Conversão 30 kVA (CATMAT: 451209)
Unidade: UN | Quantidade: 2 | Valor Unitário Estimado: R$ 89.500,00
- Topologia: Online dupla conversão (VFI-SS-111 conforme IEC 62040-3), fator de potência de saída unitário (FP = 1,0 — 30 kVA / 30 kW).
- Entrada e Saída Elétrica: Trifásica 380/220 VAC (3F+N+T), frequência 60 Hz, distorção harmônica total de corrente na entrada (THDi) menor que 3% a plena carga.
- Eficiência Energética: Rendimento mínimo de 95% no modo dupla conversão a 50% de carga.
- Banco de Baterias: Autonomia mínima de 15 minutos a plena carga (30 kW), baterias estacionárias VRLA seladas livres de manutenção com vida útil projetada mínima de 5 anos.
- Redundância e Bypass: Capacidade obrigatória de paralelismo redundante (N+1) entre as 2 unidades; bypass estático automático sem interrupção e chave de bypass manual para manutenção.
- Monitoramento: Placa SNMP integrada com suporte a Modbus TCP/IP e alertas por e-mail; display LCD frontal em português.
- Normas: Conformidade obrigatória com NR-10, ABNT NBR 5410, ABNT NBR 15014 e certificação INMETRO quando aplicável.
- Garantia e Instalação: Garantia de 24 meses on-site incluindo start-up, testes de carga com banco resistivo e treinamento operacional de 8 horas.

ITEM 2: Sistema de Climatização de Precisão (Downflow) 10 TR (CATMAT: 462815)
Unidade: CJ | Quantidade: 2 | Valor Unitário Estimado: R$ 142.000,00
- Capacidade Térmica: Capacidade líquida de resfriamento sensível mínima de 32 kW (10 TR) em condições nominais de 24°C e 50% UR, com fator de calor sensível (SHR) mínimo de 0,92.
- Compressor e Fluido: Compressor inverter de velocidade variável com fluido refrigerante ecológico R-410A ou R-32.
- Ventilação: Ventiladores EC (eletronicamente comutados) com variação contínua de velocidade e insuflamento inferior (downflow) para piso elevado.
- Controle Ambiental: Controle microprocessado de temperatura (± 1°C) e umidade relativa (± 5% UR), com umidificador a eletrodos imersos e resistência de reaquecimento integrados.
- Filtragem: Filtros de ar classe G4/M5 conforme ABNT NBR 16101 com sensor de diferencial de pressão para alarme de filtro sujo.
- Comunicação: Protocolos BACnet IP e SNMP nativos para integração ao sistema BMS/DCIM.
- Garantia: Garantia integral de 24 meses com manutenção preventiva trimestral inclusa durante o primeiro ano.

ITEM 3: Rack Fechado de Servidor 42U com PDU Gerenciável (CATMAT: 448902)
Unidade: UN | Quantidade: 6 | Valor Unitário Estimado: R$ 11.800,00
- Dimensões: Altura útil de 42U, largura de 800 mm e profundidade útil mínima de 1.200 mm, padrão EIA-310-E (19 polegadas).
- Capacidade de Carga: Carga estática mínima de 1.500 kg e carga dinâmica mínima de 1.000 kg sobre rodízios reforçados com pés niveladores.
- Ventilação e Portas: Porta frontal perfurada simples e porta traseira perfurada dupla (bipartida) com taxa de abertura mínima de 80%, fechaduras com chave codificada (desejável leitor biométrico/RFID).
- Distribuição de Energia: Acompanha obrigatoriamente 2 réguas PDU verticais 0U gerenciáveis (monitoramento por porta), 32A trifásicas, mínimo 24 tomadas IEC C13 e 6 tomadas IEC C19 cada.
- Acabamento e Aterramento: Pintura eletrostática epóxi cor preta texturizada e kit completo de aterramento equipotencial conforme ABNT NBR 5410.
- Garantia: Garantia estrutural mínima de 60 meses.

3. PRAZO DE EXECUÇÃO
O prazo total para entrega, instalação, comissionamento e aceite definitivo é de 60 dias corridos após assinatura do contrato.`
  },
  {
    id: 'tr-servicos-soc',
    title: 'TR 009/2026 — Serviços de SOC 24x7 e SIEM',
    subtitle: 'Monitoramento contínuo de segurança cibernética, SIEM e resposta a incidentes',
    tag: 'Serviços & Segurança',
    content: `TERMO DE REFERÊNCIA Nº 009/2026
ÓRGÃO: Empresa Pública de Serviços Financeiros — Gerência de Segurança da Informação
PROCESSO Nº: 2026/SEG-0094
CRITÉRIO DE JULGAMENTO: Técnica e Preço (Lei nº 14.133/2021)

1. OBJETO
Contratação de serviços continuados de Centro de Operações de Segurança (SOC) gerenciado em regime 24x7x365, incluindo licenciamento de plataforma SIEM em nuvem e horas sob demanda de resposta a incidentes cibernéticos (CSIRT), pelo período de 12 meses.

2. TABELA DE SERVIÇOS E VOLUMETRIA
| Lote | Item | CATSER | Descrição do Serviço | Unidade | Quantidade | Valor Unitário | Valor Total |
| 1 | 1 | 27502 | Operação de SOC Gerenciado 24x7x365 (Monitoramento e Triagem) | MES | 12 | R$ 48.000,00 | R$ 576.000,00 |
| 1 | 2 | 27510 | Licenciamento Plataforma SIEM SaaS (até 500 GB/dia de ingestão) | MES | 12 | R$ 32.500,00 | R$ 390.000,00 |
| 1 | 3 | 27537 | Banco de Horas para Resposta a Incidentes e Forense Digital (CSIRT) | HR | 200 | R$ 620,00 | R$ 124.000,00 |

3. REQUISITOS TÉCNICOS E NÍVEIS DE SERVIÇO (SLA)

ITEM 1 — Operação de SOC Gerenciado 24x7x365 (CATSER: 27502)
3.1. Cobertura e Idioma: Operação ininterrupta 24 horas por dia, 7 dias por semana, 365 dias por ano, com atendimento telefônico, portal ITSM e relatórios obrigatoriamente em Português do Brasil.
3.2. Acordo de Nível de Serviço (SLA): Tempo máximo de triagem e notificação (MTTD) de 15 minutos para incidentes Críticos, 30 minutos para Altos e 2 horas para Médios; disponibilidade mínima do portal de 99,5%.
3.3. Equipe Técnica: Analistas Nível 2 e Nível 3 dedicados com certificações reconhecidas (ex.: CompTIA CySA+, GCIH, CISSP ou equivalente) e comprovação de vínculo.
3.4. Conformidade e Privacidade: A contratada deverá cumprir integralmente a LGPD (Lei nº 13.709/2018), possuir certificação ISO/IEC 27001 vigente e manter sigilo absoluto mediante NDA.
3.5. Entregáveis Mensais: Relatório executivo de postura de segurança, matriz MITRE ATT&CK atualizada, indicadores de SLA e reunião mensal de governança.

ITEM 2 — Licenciamento Plataforma SIEM SaaS (CATSER: 27510)
3.6. Capacidade e Retenção: Ingestão contratada de até 500 GB/dia com armazenamento hot (pesquisável instantaneamente) mínimo de 90 dias e retenção cold obrigatória de 365 dias para auditoria.
3.7. Integrações Nativas: Conectores nativos obrigatórios para Microsoft Entra ID, Microsoft 365, firewalls next-gen (Fortinet, Palo Alto), Linux Syslog, Windows Event Log, AWS CloudTrail e EDR corporativo.
3.8. Residência de Dados: Os logs e metadados deverão ser armazenados obrigatoriamente em data centers localizados em território brasileiro (preferencialmente Região São Paulo) com criptografia AES-256 em repouso e TLS 1.3 em trânsito.
3.9. Automação SOAR: Desejável módulo SOAR integrado com playbooks automatizados para bloqueio de IP malicioso e isolamento de endpoints.

ITEM 3 — Banco de Horas de Resposta a Incidentes e Forense (CATSER: 27537)
3.10. Acionamento Emergencial: Tempo máximo de início de atuação (SLA de mobilização) de até 2 horas corridas após abertura de chamado emergencial de incidente de ransomware ou vazamento de dados.
3.11. Cadeia de Custódia: Coleta e preservação de evidências digitais seguindo rigorosamente a norma ABNT NBR ISO/IEC 27037, com emissão de laudo técnico circunstanciado.
3.12. Faturamento: Consumo sob demanda mediante Ordem de Serviço (OS) pré-aprovada, sendo vedada a cobrança de franquia mínima mensal.`
  }
];
