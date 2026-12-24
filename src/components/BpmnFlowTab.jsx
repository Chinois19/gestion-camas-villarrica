import { useState, useMemo, useRef } from 'react';
import {
  Compass, CheckCircle2, Users, ShieldCheck, Layers, Navigation
} from 'lucide-react';

/* ══════════════════════════════════════════════════════════════════
   FLUJOGRAMA HÍBRIDO BPMN — GESTIÓN DE CAMAS HOSPITAL DE VILLARRICA
   Inspirado en arquitectura matricial (6 Fases × 5 Carriles Sticky)
   + Tarjetas redondeadas, filtros de ruta, inspector horizontal y
   100% compatible con Clínico Nocturno, Clínico Día e Impresión.
══════════════════════════════════════════════════════════════════ */

const P = 178;       // Paso de columna
const NW = 138;      // Ancho estándar de nodo (w = 1)
const NH = 60;       // Alto estándar de actividad / documento / nota
const LH = 152;      // Alto de cada carril (2 filas internas: r=0 y r=1)
const HB = 48;       // Alto de cabecera de fases
const RT = [14, 82]; // Desplazamiento vertical de filas 0 y 1 dentro del carril

const LANES = [
  { id: 'l0', title: 'Admisión y Lista de Espera',     sub: 'Sin cama DEIS · Urgencia / Servicios', accent: 'var(--tone-info-text)' },
  { id: 'l1', title: 'Unidades Piso 2 · SAIP / Pab.',  sub: 'NO DEIS · 8 cupos aislados',           accent: 'var(--tone-violet-text)' },
  { id: 'l2', title: 'Hospitalización Oficial DEIS',   sub: 'Dotación oficial · Máx. 125 camas',    accent: 'var(--tone-success-text)' },
  { id: 'l3', title: 'Transversales y Recambio',       sub: 'IC · HODOM · Aseo · Bloqueos',         accent: 'var(--tone-warning-text)' },
  { id: 'l4', title: 'Sistemas y Colecciones',         sub: 'Cloud Firestore · Reportes Excel',     accent: 'var(--accent)' }
];

const SECTIONS = [
  { num: '1', label: 'Admisión',                     cols: 2 },
  { num: '2', label: 'Espera DEIS',                  cols: 3 },
  { num: '3', label: 'SAIP / Pabellón (No DEIS)',    cols: 2 },
  { num: '4', label: 'Hospitalización DEIS (125)',   cols: 3 },
  { num: '5', label: 'Egresos y HODOM',              cols: 3 },
  { num: '6', label: 'Aseo, Bloqueos y Cierre',      cols: 3 }
];

// Posiciones X iniciales de cada sección
const SECTION_X = [];
let _cursorX = 10;
SECTIONS.forEach(sec => {
  SECTION_X.push(_cursorX);
  _cursorX += sec.cols * P + 28;
});
const CANVAS_W = _cursorX + 14;
const CANVAS_H = HB + LANES.length * LH + 18;

const FLOW_ROUTES = [
  {
    id: 'all',
    label: 'Flujo Completo',
    shortDesc: 'Visualiza el ciclo clínico completo en 6 fases y 5 carriles: admisión, espera, SAIP/Pabellón (Variantes A y B), hospitalización DEIS, egresos, HODOM, aseo, bloqueos y persistencia Firestore.',
    nodes: [
      'start', 'sol_doc', 'db_wait', 'wait_list', 'note_wait', 'dec_inter_wait', 'dec_assign', 'egreso_wait',
      'var_a', 'var_b', 'note_nodeis', 'db_nodeis', 'doc_nodeis',
      'bed_deis', 'note_deis', 'dec_stay_inter', 'transfer', 'ic_proc', 'db_beds', 'doc_turnos',
      'alta_doc', 'note_mqi', 'dec_hodom', 'hodom_proc', 'db_discharges', 'doc_mqi',
      'aseo_proc', 'dec_avail', 'end_avail', 'block_proc', 'note_block', 'db_blocks'
    ],
    edges: [
      'e_start_sol', 'e_sol_db', 'e_sol_wait', 'e_wait_note', 'e_wait_dinter',
      'e_dinter_no', 'e_dinter_si', 'e_vara_ret', 'e_dassign_no', 'e_dassign_si',
      'e_vara_bed', 'e_vara_db', 'e_dbnodeis_doc', 'e_vara_note',
      'e_bed_dstay', 'e_bed_note', 'e_bed_ic', 'e_bed_db', 'e_dbbeds_turnos',
      'e_dstay_si', 'e_varb_ret', 'e_varb_alta', 'e_dstay_no', 'e_transfer_alta', 'e_dstay_alta',
      'e_alta_dhodom', 'e_alta_note', 'e_alta_db', 'e_dbdis_mqi',
      'e_dhodom_si', 'e_hodom_aseo', 'e_dhodom_no',
      'e_aseo_davail', 'e_davail_si', 'e_davail_no', 'e_block_note', 'e_block_db'
    ]
  },
  {
    id: 'standard',
    label: 'Ruta Estándar DEIS',
    shortDesc: 'Inicio → Solicitud de Cama → Lista de Espera → Acueste DEIS directo → Alta Médica → ¿HODOM? (No) → Aseo Terminal → Cama Disponible (125 DEIS).',
    nodes: ['start', 'sol_doc', 'db_wait', 'wait_list', 'dec_inter_wait', 'dec_assign', 'bed_deis', 'dec_stay_inter', 'alta_doc', 'dec_hodom', 'aseo_proc', 'dec_avail', 'end_avail', 'db_beds', 'db_discharges'],
    edges: ['e_start_sol', 'e_sol_db', 'e_sol_wait', 'e_wait_dinter', 'e_dinter_no', 'e_dassign_si', 'e_bed_dstay', 'e_bed_db', 'e_dstay_alta', 'e_alta_dhodom', 'e_alta_db', 'e_dhodom_no', 'e_aseo_davail', 'e_davail_si']
  },
  {
    id: 'waiting_inter',
    label: 'Variante A: Espera en SAIP / Pabellón',
    shortDesc: 'Paciente en Lista de Espera pasa físicamente a SAIP o Pabellón (Piso 2 · No DEIS) sin interrumpir su reloj DEIS, pudiendo retornar a Urgencia o acostarse directo en Cama DEIS.',
    nodes: ['start', 'sol_doc', 'wait_list', 'note_wait', 'dec_inter_wait', 'var_a', 'note_nodeis', 'db_nodeis', 'doc_nodeis', 'bed_deis'],
    edges: ['e_start_sol', 'e_sol_wait', 'e_wait_note', 'e_wait_dinter', 'e_dinter_si', 'e_vara_ret', 'e_vara_bed', 'e_vara_db', 'e_dbnodeis_doc', 'e_vara_note']
  },
  {
    id: 'inpatient_inter',
    label: 'Variante B: Acostado → SAIP / Pabellón',
    shortDesc: 'Paciente hospitalizado en cama DEIS va temporalmente a SAIP o Pabellón conservando su cama oficial y días de estada (duplicidad controlada), con retorno a su cama o alta directa.',
    nodes: ['bed_deis', 'dec_stay_inter', 'var_b', 'note_nodeis', 'db_nodeis', 'doc_nodeis', 'alta_doc'],
    edges: ['e_bed_dstay', 'e_dstay_si', 'e_varb_ret', 'e_varb_alta', 'e_dbnodeis_doc']
  },
  {
    id: 'egreso_hodom',
    label: 'Variante C: Egresos, HODOM y Pucón',
    shortDesc: 'Egreso desde Lista de Espera o Alta Médica hacia Domicilio, HODOM, Hospital de Pucón o Red, alimentando Base de Altas y Base de Datos MQI.',
    nodes: ['wait_list', 'dec_inter_wait', 'dec_assign', 'egreso_wait', 'bed_deis', 'dec_stay_inter', 'alta_doc', 'note_mqi', 'dec_hodom', 'hodom_proc', 'aseo_proc', 'db_discharges', 'doc_mqi'],
    edges: ['e_wait_dinter', 'e_dinter_no', 'e_dassign_no', 'e_bed_dstay', 'e_dstay_alta', 'e_alta_dhodom', 'e_alta_note', 'e_alta_db', 'e_dbdis_mqi', 'e_dhodom_si', 'e_hodom_aseo', 'e_dhodom_no']
  },
  {
    id: 'transfers_ops',
    label: 'Variante D: Traslados, IC y Bloqueos',
    shortDesc: 'Traslados internos / enroques, solicitudes y cierre de Interconsultas (IC), recambio por aseo terminal y bloqueo/desbloqueo de camas DEIS.',
    nodes: ['bed_deis', 'dec_stay_inter', 'transfer', 'ic_proc', 'doc_turnos', 'aseo_proc', 'dec_avail', 'end_avail', 'block_proc', 'note_block', 'db_blocks'],
    edges: ['e_bed_dstay', 'e_bed_ic', 'e_dstay_no', 'e_aseo_davail', 'e_davail_si', 'e_davail_no', 'e_block_note', 'e_block_db']
  }
];

function makeNode(cfg) {
  const nx = SECTION_X[cfg.s] + 14 + cfg.c * P;
  const ny = HB + cfg.l * LH + RT[cfg.r || 0];
  let x = nx;
  let y = ny;
  let w2 = (cfg.span || 1) * P - 40;
  let h = NH;

  if (cfg.t === 'd') {
    x = nx;
    y = HB + cfg.l * LH + RT[cfg.r || 0] - 10 + (cfg.dy || 0);
    w2 = NW;
    h = 82;
  } else if (cfg.t === 's' || cfg.t === 'e') {
    x = nx + NW / 2 - 16;
    y = ny + NH / 2 - 16;
    w2 = 32;
    h = 32;
  } else if (cfg.t === 'n') {
    h = cfg.h || 54;
  }

  return {
    ...cfg,
    x,
    y,
    w2,
    h,
    cx: x + w2 / 2,
    cy: y + h / 2
  };
}

const RAW_NODES = [
  // ── SECCIÓN 1: ADMISIÓN ──────────────────────────────────────────
  {
    id: 'start', s: 0, c: 0, l: 0, r: 0, t: 's', tone: 'info',
    label: 'Indicación de Hospitalización',
    symbolLabel: '○ Inicio BPMN',
    code: 'INICIO',
    title: 'Indicación de Hospitalización',
    lane: 'Carril 1 · Admisión y Lista de Espera',
    summary: 'Evento clínico inicial que gatilla el requerimiento de una cama oficial DEIS desde Urgencia, Policlínico, Sala de Partos o Pabellón.',
    whereInApp: 'Inicio operativo previo al llenado del Formulario de Solicitud de Cama.',
    actions: [
      'El equipo médico determina necesidad de hospitalización y nivel de complejidad clínica requerida.',
      'Inicia el registro formal mediante acceso interno o mediante el enlace público institucional /#solicitud-publica.'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas', 'Enlace Público (/solicitud)'],
    rules: 'Toda hospitalización debe ingresar por la puerta única de Solicitud de Cama para garantizar trazabilidad del reloj de espera DEIS desde el minuto cero.'
  },
  {
    id: 'sol_doc', s: 0, c: 1, l: 0, r: 0, t: 'doc', tone: 'info',
    label: 'Solicitud de Cama (Interna o /solicitud)',
    symbolLabel: '⎘ Documento / Entrada',
    code: 'ETAPA 01 · ENTRADA',
    title: 'Solicitud de Cama',
    lane: 'Carril 1 · Admisión y Lista de Espera',
    summary: 'Puerta de entrada única para toda solicitud de hospitalización. Puede ser ingresada desde el menú interno o desde el enlace público institucional sin credenciales.',
    whereInApp: 'Menú superior → Solicitud de Cama (o botón "Copiar Enlace Público" para Urgencia/servicios).',
    actions: [
      'Completa datos demográficos (RUT con validación de duplicidad, fecha de nacimiento con cálculo exacto de edad y Nombre Social).',
      'Registra Diagnóstico Principal Descriptivo (texto libre para Entrega de Turnos) y buscador CIE-10.',
      'Define Servicio Solicitante, Unidad Requerida (Cuidados Básicos, Medios, UTI, UCI, GINE/PUERPERIO, Infantil, Neo), Especialidad Tratante y Precauciones/Aislamiento.'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas', 'Enlace Público (/solicitud)'],
    rules: 'Crea un documento en la colección waitingList con sello de tiempo requestedAt. Desde ese instante comienza a correr el reloj oficial de espera DEIS.'
  },
  {
    id: 'db_wait', s: 0, c: 1, l: 4, r: 0, t: 'db', tone: 'info',
    label: 'waitingList',
    symbolLabel: '⛁ Colección Firestore',
    code: 'PERSISTENCIA',
    title: 'Colección waitingList (Tiempo Real)',
    lane: 'Carril 5 · Sistemas y Colecciones Firestore',
    summary: 'Almacena en tiempo real todas las solicitudes pendientes de asignación de cama DEIS junto con sus interconsultas, ubicación intermedia y anotaciones.',
    whereInApp: 'Sincronizada automáticamente con el panel derecho "Pacientes en Espera".',
    actions: [
      'Impide duplicidad por RUT contra pacientes ya en espera o actualmente hospitalizados.',
      'Conserva el sello requestedAt intacto durante todo el proceso hasta el acueste o egreso.'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas', 'Consulta: Gestora, Médico, Médico HODOM'],
    rules: 'Invisible para Visor (Administrativo) y Personal de Aseo conforme a la matriz RBAC vigente.'
  },

  // ── SECCIÓN 2: ESPERA DEIS ───────────────────────────────────────
  {
    id: 'wait_list', s: 1, c: 0, l: 0, r: 0, t: 'a', tone: 'info',
    label: 'Lista de Espera DEIS (Filtros y reloj)',
    symbolLabel: '▭ Actividad',
    code: 'ETAPA 02',
    title: 'Lista de Espera DEIS',
    lane: 'Carril 1 · Admisión y Lista de Espera',
    summary: 'Panel lateral derecho del tablero principal. Concentra toda la demanda activa pendiente de asignación a una de las 125 camas DEIS.',
    whereInApp: 'Gestión de Camas → Panel derecho "Pacientes en Espera".',
    actions: [
      'Segmenta por ubicación real mediante pestañas: Todos, Urgencia, SAIP y Pabellón.',
      'Filtra por tramos de demora (>12h crítico, 4–12h alerta, <4h reciente), por tipo de cama requerida, servicio solicitante o especialidad.',
      'Permite abrir ficha en lectura (Gestora/Médico/HODOM), solicitar Interconsulta (IC), editar solicitud, arrastrar para acueste o abrir Mov. / Egreso (Admin/Gestor).'
    ],
    roles: ['Operación: Admin, Gestor de Camas', 'IC / Lectura: Médico, Médico HODOM', 'Lectura: Gestora Serv. Clínico'],
    rules: 'El reloj de espera DEIS nunca se detiene ni descuenta si el paciente pasa temporalmente a SAIP o Pabellón/Recuperación.'
  },
  {
    id: 'note_wait', s: 1, c: 0, l: 0, r: 1, span: 2, t: 'n', tone: 'warning',
    label: 'Reloj oficial DEIS continuo: nunca se detiene ni descuenta si el paciente pasa por SAIP o Pabellón.',
    symbolLabel: '┆ Regla Normativa',
    code: 'REGLA DEIS',
    title: 'Continuidad del Reloj de Espera DEIS',
    lane: 'Carril 1 · Admisión y Lista de Espera',
    summary: 'Resguardo normativo del Hospital de Villarrica: los pasos temporales por unidades No DEIS no interrumpen el tiempo oficial de espera de cama.',
    whereInApp: 'Visible en las tarjetas de Lista de Espera y en el modal Mov. / Egreso.',
    actions: [
      'Conserva el timestamp original requestedAt de la solicitud.',
      'Registra paralelamente el tiempo de permanencia física en SAIP o Pabellón.'
    ],
    roles: ['Todos los perfiles con acceso a Espera'],
    rules: 'Asegura transparencia total en indicadores de oportunidad de hospitalización desde Urgencia.'
  },
  {
    id: 'dec_inter_wait', s: 1, c: 1, l: 0, r: 0, t: 'd', tone: 'warning',
    label: '¿Mov. a SAIP o Pabellón?',
    symbolLabel: '◇ Decisión BPMN',
    code: 'DECISIÓN 01 · MOV./EGRESO',
    title: 'Mov. / Egreso (Espera) — ¿Derivación a SAIP / Pabellón?',
    lane: 'Carril 1 · Admisión y Lista de Espera',
    summary: 'Centro operativo del paciente en espera. Evalúa si el paciente debe pasar físicamente a una unidad intermedia de Piso 2 (SAIP o Pabellón/Rec.) mientras aguarda su cama DEIS.',
    whereInApp: 'Tarjeta de Lista de Espera → botón "Mov. / Egreso" → Sección 2 (Movimientos).',
    actions: [
      'Rama SÍ: asigna cupo libre en SAIP (1–4) o Pabellón/Rec. (1–4) entrando a Variante A (No DEIS).',
      'Bitácora de Anotaciones: permite agregar registros clínicos con autor y hora sin necesidad de mover ni egresar al paciente.',
      'Rama NO: el paciente continúa en espera estándar para acueste directo en cama DEIS o egreso de espera.'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas'],
    rules: 'Cada movimiento intermedio queda guardado con trazabilidad completa de autor, fecha/hora y unidad.'
  },
  {
    id: 'dec_assign', s: 1, c: 2, l: 0, r: 0, t: 'd', tone: 'success',
    label: '¿Se asigna cama DEIS?',
    symbolLabel: '◇ Decisión BPMN',
    code: 'DECISIÓN 02',
    title: '¿Asignación de Cama DEIS o Egreso de Espera?',
    lane: 'Carril 1 · Admisión y Lista de Espera',
    summary: 'Define la salida de la Lista de Espera: hospitalización efectiva en una de las 125 camas DEIS disponibles o egreso definitivo previo a la asignación.',
    whereInApp: 'Arrastrar/seleccionar tarjeta hacia cama disponible (AssignmentModal) o botón "Mov. / Egreso" → Sección 3.',
    actions: [
      'Rama SÍ: abre AssignmentModal (con fecha/hora retroactiva habilitada para Admin/Gestor) y acuesta en cama DEIS.',
      'Rama NO: registra Egreso de Lista de Espera con las 7 causales oficiales (incl. Hospital de Pucón).'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas'],
    rules: 'Si el paciente estaba en SAIP/Pabellón (Variante A), cualquiera de ambas salidas libera automáticamente el cupo de Piso 2.'
  },
  {
    id: 'egreso_wait', s: 1, c: 2, l: 0, r: 1, t: 'doc', tone: 'warning',
    label: 'Egreso Espera (→ Base Altas)',
    symbolLabel: '⎘ Salida / Documento',
    code: 'EGRESO PREVIO',
    title: 'Egreso de Lista de Espera (Sin Cama DEIS)',
    lane: 'Carril 1 · Admisión y Lista de Espera',
    summary: 'Registra el egreso definitivo de un paciente que no llegó a ocupar una cama oficial DEIS (alta en urgencia, traslado a Hospital de Pucón, Red Privada, HODOM, fuga o fallecimiento).',
    whereInApp: 'Lista de Espera → Mov. / Egreso → Sección 3 (Egreso de Lista de Espera).',
    actions: [
      'Selecciona cualquiera de las 7 causales de egreso y fecha/hora retroactiva si corresponde.',
      'Libera cupo SAIP/Pabellón si existía y archiva el caso en Base de Datos de Altas.'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas'],
    rules: 'Figura en Base de Datos de Altas con la insignia explícita "alta previa a asignación de cama" para no distorsionar días de estada DEIS.'
  },

  // ── SECCIÓN 3: SAIP / PABELLÓN (NO DEIS) ─────────────────────────
  {
    id: 'var_a', s: 2, c: 0, l: 1, r: 0, t: 'a', tone: 'violet',
    label: 'Variante A: Espera SAIP / Pabellón (4+4)',
    symbolLabel: '▭ Subproceso No DEIS',
    code: 'VARIANTE A · NO DEIS',
    title: 'Espera en SAIP / Pabellón (Sin Cama DEIS)',
    lane: 'Carril 2 · Unidades Intermedias Piso 2 (No DEIS)',
    summary: 'Paciente en espera oficial de cama DEIS que requiere permanecer físicamente en sala de parto (SAIP) o post-operatorio (Pabellón/Recuperación) mientras se gestiona su cama.',
    whereInApp: 'Procesos Pendientes → SAIP / Pabellón-Rec. (No DEIS) o desde la tarjeta en Lista de Espera.',
    actions: [
      'Aparece simultáneamente en Lista de Espera (con insignia violeta/ámbar) y en la cuadrícula de Piso 2.',
      'Permite bitácora acumulativa de anotaciones clínicas con trazabilidad de usuario y hora.',
      'Ofrece 4 salidas exactas: Retorno a Espera en Urgencia, Acueste en Cama DEIS, Cambio de Unidad Intermedia (solo cupos libres) o Egreso de Lista de Espera.'
    ],
    roles: ['Operación completa: Admin, Gestor de Camas', 'Retorno/Bitácora: Gestora Serv. Clínico', 'Lectura: Médico, Médico HODOM, Aseo (básico)'],
    rules: 'Totalmente aislado de las 125 camas DEIS. Nunca se suma a ocupación DEIS ni a estadísticas MQI/Altas hasta que exista acueste o egreso real.'
  },
  {
    id: 'var_b', s: 2, c: 1, l: 1, r: 0, t: 'a', tone: 'orange',
    label: 'Variante B: Acostado en SAIP / Pabellón',
    symbolLabel: '▭ Subproceso No DEIS',
    code: 'VARIANTE B · NO DEIS',
    title: 'Acostado en SAIP / Pabellón (Conserva Cama DEIS)',
    lane: 'Carril 2 · Unidades Intermedias Piso 2 (No DEIS)',
    summary: 'Paciente ya hospitalizado en cama DEIS (ej. puérpera que baja a sala de partos o paciente que ingresa a pabellón) que ocupa temporalmente un cupo de Piso 2 sin perder su cama oficial.',
    whereInApp: 'Cama DEIS ocupada → botón "Mov. / Alta" → Sección 2, o en Procesos Pendientes → SAIP / Pabellón-Rec.',
    actions: [
      'Figura simultáneamente en su cama DEIS (con insignia "En SAIP/Pabellón · Conserva cama") y en Piso 2 ("Conserva Cama DEIS: Hab X — Cama Y").',
      'Conserva intactos sus días de estada, GRD, procedimientos, interconsultas y Entrega de Turnos.',
      'Ofrece 3 salidas exactas: Retorno a su Cama DEIS (libera cupo Piso 2), Cambio de Unidad Intermedia o Alta Médica directa (libera cama DEIS a aseo + cupo Piso 2).'
    ],
    roles: ['Operación: Admin, Gestor de Camas, Gestora Serv. Clínico', 'Lectura: Médico, Médico HODOM, Aseo (básico)'],
    rules: 'Si se traslada su cama DEIS internamente mientras está en Piso 2, la referencia de cama reservada (bedRef) se actualiza de forma automática.'
  },
  {
    id: 'note_nodeis', s: 2, c: 0, l: 0, r: 0, span: 2, t: 'n', tone: 'warning',
    label: '8 cupos Piso 2 aislados de las 125 camas DEIS · Duplicidad controlada en Var. B con trazabilidad.',
    symbolLabel: '┆ Regla Normativa',
    code: 'AISLAMIENTO NO DEIS',
    title: 'Aislamiento Estadístico de Unidades Intermedias',
    lane: 'Carril 2 · Unidades Intermedias Piso 2 (No DEIS)',
    summary: 'Garantía estructural: SAIP (4 cupos) y Pabellón/Recuperación (4 cupos) operan en colecciones independientes para no inflar jamás la dotación oficial DEIS.',
    whereInApp: 'Aislado en appState/postDischargeUnits y particiones mensuales postDischargeHistory_YYYY-MM.',
    actions: [
      'Nunca suma en el contador de ocupación DEIS (máx. 125 camas).',
      'Se reporta exclusivamente en Estadísticas → Resumen SAIP / Pabellón-Rec. (No DEIS).'
    ],
    roles: ['Verificación automática del sistema'],
    rules: 'Mantiene cumplimiento estricto de reportería MINSAL / DEIS.'
  },
  {
    id: 'db_nodeis', s: 2, c: 0, l: 4, r: 0, t: 'db', tone: 'violet',
    label: 'postDischarge',
    symbolLabel: '⛁ Colección Firestore',
    code: 'PERSISTENCIA NO DEIS',
    title: 'appState/postDischargeUnits + Historial Mensual',
    lane: 'Carril 5 · Sistemas y Colecciones Firestore',
    summary: 'Almacena la ocupación en vivo de los 8 cupos de Piso 2 y archiva cada salida en particiones mensuales YYYY-MM para minimizar lecturas en Firestore.',
    whereInApp: 'Procesos Pendientes → SAIP / Pabellón-Rec. y Estadísticas → Resumen SAIP / Pabellón-Rec.',
    actions: [
      'Consulta historial solo para los meses comprendidos en el filtro Desde–Hasta.',
      'Preserva bitácora completa de notas clínicas por paciente.'
    ],
    roles: ['Consulta/Exportación: todos los perfiles (sin datos clínicos para Visor/Aseo)'],
    rules: 'Totalmente desacoplada de la colección beds/ (125 camas DEIS).'
  },
  {
    id: 'doc_nodeis', s: 2, c: 1, l: 4, r: 0, t: 'doc', tone: 'orange',
    label: 'Resumen SAIP / Pab. (Excel)',
    symbolLabel: '⎘ Reporte / Documento',
    code: 'INFORME NO DEIS',
    title: 'Resumen SAIP / Pabellón-Recuperación (Excel)',
    lane: 'Carril 5 · Sistemas y Colecciones Firestore',
    summary: 'Reporte dedicado de 2 hojas Excel (Presentes Actuales e Historial del Periodo) con filtro optimizado por rango de fechas.',
    whereInApp: 'Estadísticas → Resumen SAIP / Pabellón-Rec. (No DEIS).',
    actions: [
      'Distingue claramente pacientes en Lista de Espera (Var. A) vs. En Acueste DEIS (Var. B).',
      'En perfiles Visor y Aseo oculta automáticamente diagnóstico y notas clínicas sensibles.'
    ],
    roles: ['Todos los perfiles (con privacidad diferenciada para Visor/Aseo)'],
    rules: 'Nunca se mezcla con Entrega de Turnos ni con Base de Datos MQI.'
  },

  // ── SECCIÓN 4: HOSPITALIZACIÓN DEIS (125 CAMAS) ──────────────────
  {
    id: 'bed_deis', s: 3, c: 0, l: 2, r: 0, t: 'a', tone: 'success',
    label: 'Acueste y Estadía DEIS (125 camas · GRD)',
    symbolLabel: '▭ Actividad DEIS',
    code: 'ETAPA 03 · DEIS',
    title: 'Acueste y Estadía DEIS (Dotación Oficial 125 Camas)',
    lane: 'Carril 3 · Hospitalización Oficial (125 Camas DEIS)',
    summary: 'Hospitalización formal en una de las 125 camas DEIS del Hospital de Villarrica. Al confirmar el acueste se calcula el progreso GRD y se activa toda la gestión clínica.',
    whereInApp: 'Gestión de Camas → Clic/Arrastrar paciente sobre cama disponible (AssignmentModal) y doble clic en tarjeta (Gestión de Caso).',
    actions: [
      'Si el paciente venía desde SAIP/Pabellón (Variante A), libera automáticamente el cupo intermedio y hereda todo su historial en Gestión de Caso.',
      'Permite editar datos, Dx Principal Descriptivo, hasta 5 códigos CIE-10, GRD/Severidad, Especialidad Tratante y Procedimientos/Novedades (Admin y Gestor).',
      'Visibilidad protegida por perfil: Personal de Aseo ve 1er layout básico + Precauciones IAAS; Visor solo ve Nombre, RUT, Sala/Cama, Ingreso y Días.'
    ],
    roles: ['Edición/Acueste/Revocar: Admin, Gestor de Camas', 'Alta y Var. B: Gestora Serv. Clínico', 'Lectura + IC: Médico, Médico HODOM', '1er Layout: Aseo, Visor'],
    rules: 'Base única para Entrega de Turnos (14 columnas), Dashboard Insights, Estado General de Camas y posterior cálculo de Base de Datos MQI.'
  },
  {
    id: 'note_deis', s: 3, c: 1, l: 3, r: 0, span: 2, t: 'n', tone: 'success',
    label: 'Gestión de Caso (2do layout): Dx descriptivo, CIE-10, GRD, procedimientos y Revocar Acueste.',
    symbolLabel: '┆ Nota Operativa',
    code: '2DO LAYOUT',
    title: 'Gestión de Caso y Privacidad por Perfil',
    lane: 'Carril 3 · Hospitalización Oficial (125 Camas DEIS)',
    summary: 'La Ficha de Caso concentra el detalle clínico completo en modo editable para Admin/Gestor y en modo lectura con acciones acotadas para Gestora (Alta) y Médicos (IC).',
    whereInApp: 'Doble clic en cama ocupada (EditGrdModal).',
    actions: [
      'Muestra trazabilidad heredada de pasos por SAIP / Pabellón y bitácora de procedimientos.',
      'Bloqueado por completo para Personal de Aseo y Visor administrativo.'
    ],
    roles: ['Editable: Admin, Gestor', 'Lectura + Alta: Gestora', 'Lectura + IC: Médico, Médico HODOM'],
    rules: 'Impide modificaciones accidentales de tratancia, cama o alta por perfiles sin facultad.'
  },
  {
    id: 'dec_stay_inter', s: 3, c: 1, l: 2, r: 0, t: 'd', tone: 'orange',
    label: '¿Paso temporal SAIP / Pab.?',
    symbolLabel: '◇ Decisión BPMN',
    code: 'DECISIÓN 03',
    title: '¿Requiere Paso Temporal por SAIP / Pabellón?',
    lane: 'Carril 3 · Hospitalización Oficial (125 Camas DEIS)',
    summary: 'Evalúa durante la hospitalización si el paciente (ej. puérpera o paciente quirúrgico) requiere pasar temporalmente a Piso 2 conservando su cama DEIS.',
    whereInApp: 'Tarjeta de cama DEIS → botón "Mov. / Alta" → Sección 2.',
    actions: [
      'Rama SÍ: activa Variante B (ocupa SAIP o Pabellón conservando cama DEIS y días de estada).',
      'Rama NO: el paciente continúa en su cama, realiza Traslado Interno / Enroque o avanza a Alta Médica.'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas', 'Gestora Serv. Clínico'],
    rules: 'Al retornar desde Piso 2, el evento se cierra y conserva trazabilidad completa en Gestión de Caso.'
  },
  {
    id: 'transfer', s: 3, c: 2, l: 2, r: 0, t: 'a', tone: 'info',
    label: 'Traslado Interno / Enroque',
    symbolLabel: '▭ Actividad',
    code: 'ETAPA 04',
    title: 'Traslado Interno / Enroque',
    lane: 'Carril 3 · Hospitalización Oficial (125 Camas DEIS)',
    summary: 'Reubicación intrahospitalaria de pacientes entre camas DEIS conservando su historial completo de estadía, procedimientos, IC y trazabilidad intermedia.',
    whereInApp: 'Doble clic en cama ocupada → Gestión de Caso → sección Traslado de Cama.',
    actions: [
      'Traslado a Cama Libre: mueve al paciente a la nueva cama DEIS y envía la cama de origen automáticamente a estado "En Aseo".',
      'Enroque: intercambia simultáneamente a dos pacientes entre sus camas preservando todos sus datos clínicos.',
      'Registra automáticamente origen, destino, estada previa y diagnóstico en Estadísticas → Base de Datos de Traslados.'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas'],
    rules: 'Si el paciente trasladado estaba en SAIP/Pabellón (Variante B), el sistema sincroniza su nueva habitación y cama (bedRef) en el tablero Piso 2.'
  },
  {
    id: 'ic_proc', s: 3, c: 0, l: 3, r: 0, t: 'a', tone: 'violet',
    label: 'Interconsultas (IC) · Visor',
    symbolLabel: '▭ Subproceso Transversal',
    code: 'TRANSVERSAL · IC',
    title: 'Interconsultas (IC)',
    lane: 'Carril 4 · Procesos Transversales y Recambio',
    summary: 'Gestión centralizada de solicitudes de interconsulta médica tanto para pacientes en Lista de Espera como hospitalizados en cama DEIS.',
    whereInApp: 'Tarjeta de espera / Gestión de Caso → Solicitar IC · Seguimiento y cierre en Procesos Pendientes → Visor de IC.',
    actions: [
      'Muestra contador vivo de IC pendientes en la barra superior y píldora naranja en la tarjeta de cama.',
      'Permite consultar ficha completa, registrar atención realizada o desestimar y archivar en el historial.',
      'Si el paciente egresa o recibe alta médica, las IC pendientes se cancelan automáticamente.'
    ],
    roles: ['Solicitar y Resolver: Admin, Gestor de Camas, Médico, Médico HODOM', 'Solo Lectura: Gestora Serv. Clínico'],
    rules: 'Cada solicitud y resolución queda trazada con profesional solicitante, especialidad destino, prioridad y fecha/hora.'
  },
  {
    id: 'db_beds', s: 3, c: 0, l: 4, r: 0, t: 'db', tone: 'success',
    label: 'beds/ (125)',
    symbolLabel: '⛁ Colección Firestore',
    code: 'PERSISTENCIA DEIS',
    title: 'Colección Granular beds/ (125 Camas DEIS)',
    lane: 'Carril 5 · Sistemas y Colecciones Firestore',
    summary: 'Cada una de las 125 camas DEIS es un documento independiente en Firestore para actualizaciones quirúrgicas en tiempo real sin sobreescribir otras salas.',
    whereInApp: 'Sincronizada mediante useBedsCollection.js y protegida por bedSanitizer.js.',
    actions: [
      'Reconstruye el árbol Piso → Sector → Sala → Camas en memoria.',
      'Impone tope normativo de 125 camas oficiales desde Administrador → Infraestructura.'
    ],
    roles: ['Infraestructura: solo Super Admin / Admin'],
    rules: 'Base única del censo hospitalario oficial.'
  },
  {
    id: 'doc_turnos', s: 3, c: 1, l: 4, r: 0, span: 2, t: 'doc', tone: 'info',
    label: 'Entrega Turnos (14 cols.) · Traslados · Insights',
    symbolLabel: '⎘ Reportes / Excel',
    code: 'ESTADÍSTICAS DEIS',
    title: 'Entrega de Turnos, Traslados e Insights',
    lane: 'Carril 5 · Sistemas y Colecciones Firestore',
    summary: 'Conjunto de reportes operativos que incluyen el Diagnóstico Principal Descriptivo (14 columnas en Entrega de Turnos), KPIs en Dashboard Insights y Base de Traslados.',
    whereInApp: 'Menú Estadísticas → Dashboard Insights, Estado General, Entrega Turnos y Traslados.',
    actions: [
      'Entrega de Turnos: exclusivo para Admin, Gestor de Camas y Gestora de Servicio Clínico.',
      'Base de Traslados: en perfil Visor oculta columnas clínicas sensibles tanto en tabla como en Excel.'
    ],
    roles: ['Entrega Turnos: Admin, Gestor, Gestora', 'Insights / Estado: Admin, Gestor, Gestora, Médico, HODOM, Visor'],
    rules: 'Refleja únicamente camas oficiales DEIS.'
  },

  // ── SECCIÓN 5: EGRESOS Y HODOM ───────────────────────────────────
  {
    id: 'alta_doc', s: 4, c: 0, l: 2, r: 0, t: 'doc', tone: 'warning',
    label: 'Alta Médica (7 destinos incl. Pucón)',
    symbolLabel: '⎘ Salida / Documento',
    code: 'ETAPA 05 · SALIDA',
    title: 'Alta Médica (Mov. / Alta)',
    lane: 'Carril 3 · Hospitalización Oficial (125 Camas DEIS)',
    summary: 'Cierre oficial del episodio de hospitalización en cama DEIS. Alimenta Base de Altas, Base MQI y Base de Datos General.',
    whereInApp: 'Tarjeta de cama → botón "Mov. / Alta" → Sección 3 (o desde Tablero Piso 2 para pacientes en Variante B).',
    actions: [
      'Permite fijar Fecha y Hora de Alta retroactiva (Admin, Gestor de Camas y Gestora de Servicio Clínico).',
      'Selecciona destino: Domicilio, Hospitalización Domiciliaria (HODOM), Otro Establecimiento (Red Araucanía Sur, Hospital de Pucón o especificación libre), Red Privada, Alta Administrativa, Fuga o Fallecido.',
      'Cancela automáticamente IC pendientes, libera cupo SAIP/Pabellón si existía y habilita "Revocar Alta" para Admin/Gestor.'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas', 'Gestora Serv. Clínico'],
    rules: 'Guarda respaldo permanente en la colección discharges. Los pacientes de Cuidados Básicos, Medios, Pediatría y Neonatología pasan automáticamente a Base de Datos MQI (excluye UPC y Ginecología).'
  },
  {
    id: 'note_mqi', s: 4, c: 0, l: 2, r: 1, span: 2, t: 'n', tone: 'warning',
    label: 'Incluye Hospital de Pucón · Revocar Alta disponible para Admin/Gestor ante error operativo.',
    symbolLabel: '┆ Nota Operativa',
    code: 'RESGUARDO ALTA',
    title: 'Destinos Especiales y Revocación de Alta',
    lane: 'Carril 3 · Hospitalización Oficial (125 Camas DEIS)',
    summary: 'Contempla derivación directa a Hospital de Pucón bajo Otro Establecimiento y mecanismo seguro de recuperación de paciente si el alta fue registrada por error.',
    whereInApp: 'DischargeModal (Sección 3) y botón "Revocar Alta" en cama en Aseo / Disponible o en Base de Altas.',
    actions: [
      'Revocar Alta restaura al paciente en su cama original y marca el registro de alta como revertido.',
      'La edición y eliminación definitiva de registros históricos de Altas queda reservada a Super Admin / Admin.'
    ],
    roles: ['Revocar Alta: Admin, Gestor de Camas', 'Editar/Eliminar Altas: solo Admin'],
    rules: 'Evita pérdida de historial ante errores involuntarios de turno.'
  },
  {
    id: 'dec_hodom', s: 4, c: 1, l: 3, r: 0, t: 'd', tone: 'warning',
    label: '¿Destino es HODOM?',
    symbolLabel: '◇ Decisión BPMN',
    code: 'DECISIÓN 04',
    title: '¿El Destino del Alta es Hospitalización Domiciliaria?',
    lane: 'Carril 4 · Procesos Transversales y Recambio',
    summary: 'Bifurcación automática tras confirmar el Alta Médica para definir si la cama pasa a espera de retiro domiciliario o directamente a limpieza terminal.',
    whereInApp: 'Automático al confirmar el formulario de Alta Médica (DischargeModal).',
    actions: [
      'Rama SÍ (HODOM): exige checklist domiciliario y deja la cama en estado "Pend. HODOM".',
      'Rama NO (Domicilio, Pucón, Traslado, Red Privada, Alta adm., Fuga o Fallecido): envía la cama de inmediato a "En Aseo".'
    ],
    roles: ['Evaluación automática del flujo de alta'],
    rules: 'Impide liberar la cama antes de que el paciente sea retirado efectivamente a domicilio.'
  },
  {
    id: 'hodom_proc', s: 4, c: 2, l: 3, r: 0, t: 'a', tone: 'success',
    label: 'Pendiente HODOM (Confirmar ingreso)',
    symbolLabel: '▭ Subproceso Transversal',
    code: 'TRANSVERSAL · HODOM',
    title: 'Pendiente HODOM (Hospitalización Domiciliaria)',
    lane: 'Carril 4 · Procesos Transversales y Recambio',
    summary: 'Estado intermedio cuando el alta se dirige a Hospitalización Domiciliaria. Verifica requisitos domiciliarios antes de liberar físicamente la cama.',
    whereInApp: 'Procesos Pendientes → HODOM o botón verde "Confirmación de ingreso a HODOM" en la tarjeta de cama.',
    actions: [
      'Requiere dirección, profesional solicitante y checklist de criterios de ingreso HODOM.',
      'La cama permanece en estado "Pend. HODOM" hasta la confirmación del ingreso domiciliario efectivo.',
      'Al confirmar ingreso a HODOM, la cama pasa automáticamente a estado "En Aseo".'
    ],
    roles: ['Confirmar Ingreso: Admin, Gestor de Camas, Gestora Serv. Clínico, Personal de Aseo', 'Lectura: Médico, Médico HODOM, Visor', 'Eliminar: solo Admin'],
    rules: 'Sincroniza la liberación física de la cama con el retiro efectivo del paciente hacia domicilio.'
  },
  {
    id: 'db_discharges', s: 4, c: 0, l: 4, r: 0, t: 'db', tone: 'warning',
    label: 'discharges',
    symbolLabel: '⛁ Colección Firestore',
    code: 'PERSISTENCIA ALTAS',
    title: 'Colección discharges (Altas y MQI)',
    lane: 'Carril 5 · Sistemas y Colecciones Firestore',
    summary: 'Respaldo histórico permanente de egresos hospitalarios y de lista de espera, consultado bajo demanda según rango Desde–Hasta.',
    whereInApp: 'Alimenta Base de Datos de Altas, Base de Datos MQI y Base General.',
    actions: [
      'Asigna ID Paciente correlativo único para monitoreo MQI.',
      'Conserva trazabilidad de pasos previos por SAIP / Pabellón.'
    ],
    roles: ['Consulta por rango: Admin, Gestor, Gestora, Visor (administrativo)'],
    rules: 'Optimiza lecturas de Firestore exigiendo periodo Desde–Hasta.'
  },
  {
    id: 'doc_mqi', s: 4, c: 1, l: 4, r: 0, span: 2, t: 'doc', tone: 'warning',
    label: 'Base Altas y Base MQI (Excl. UPC/Gine · Visor sin Dx)',
    symbolLabel: '⎘ Reportes / Excel',
    code: 'ALTAS Y MQI',
    title: 'Base de Datos de Altas y Base de Datos MQI',
    lane: 'Carril 5 · Sistemas y Colecciones Firestore',
    summary: 'Reportes descargables a Excel con filtro de fechas y resguardo de privacidad administrativa.',
    whereInApp: 'Estadísticas → Base de Datos de Altas y Base de Datos MQI.',
    actions: [
      'Base MQI: filtra exclusivamente Cuidados Básicos, Medios, Pediatría y Neonatología (excluye UPC y Ginecología).',
      'Base de Altas (Visor Administrativo): oculta Diagnósticos, Precauciones, Especialidad Tratante y Actualizaciones tanto en pantalla como en Excel.'
    ],
    roles: ['MQI: Admin, Gestor, Gestora', 'Altas: Admin, Gestor, Gestora, Visor (vista administrativa)'],
    rules: 'Cumple con reserva de datos clínicos sensibles para usuarios administrativos.'
  },

  // ── SECCIÓN 6: ASEO, BLOQUEOS Y CIERRE ───────────────────────────
  {
    id: 'aseo_proc', s: 5, c: 0, l: 3, r: 0, t: 'a', tone: 'warning',
    label: 'Aseo Terminal (Finalizar Aseo)',
    symbolLabel: '▭ Actividad Recambio',
    code: 'RECAMBIO · ASEO',
    title: 'Aseo Terminal',
    lane: 'Carril 4 · Procesos Transversales y Recambio',
    summary: 'Etapa obligatoria posterior a un alta médica, confirmación HODOM o traslado libre antes de habilitar la cama para un nuevo ingreso.',
    whereInApp: 'Procesos Pendientes → Aseo o botón "Finalizar Aseo" directamente en la tarjeta de cama.',
    actions: [
      'Registra el tiempo de espera de limpieza (turnaround de aseo) visible en Dashboard Insights.',
      'Al pulsar "Finalizar Aseo", limpia completamente la ficha residual y deja la cama en estado Disponible.',
      'Personal de Aseo visualiza Precauciones/Aislamiento (IAAS) en el 1er layout para definir protocolo EPP sin acceder a diagnósticos ni ficha.'
    ],
    roles: ['Finalizar Aseo: Admin, Gestor de Camas, Personal de Aseo', 'Lectura: Gestora, Médico, Médico HODOM, Visor'],
    rules: 'Garantiza pizarra limpia sin datos residuales entre un paciente egresado y el siguiente ingreso.'
  },
  {
    id: 'dec_avail', s: 5, c: 1, l: 3, r: 0, t: 'd', tone: 'info',
    label: '¿Cama habilitada?',
    symbolLabel: '◇ Decisión BPMN',
    code: 'DECISIÓN 05',
    title: '¿Cama Habilitada para Nuevo Acueste?',
    lane: 'Carril 4 · Procesos Transversales y Recambio',
    summary: 'Al finalizar el aseo, la cama queda disponible en la oferta activa de 125 camas DEIS salvo que exista una causal operativa que exija bloquearla.',
    whereInApp: 'Tarjeta de cama disponible → botón "Bloqueo de cama" / "Desbloquear cama".',
    actions: [
      'Rama SÍ: queda inmediatamente disponible para recibir un nuevo acueste desde Lista de Espera.',
      'Rama NO: registra bloqueo operativo con causal formal (RRHH, Equipamiento, Infraestructura, Salud Mental o IAAS).'
    ],
    roles: ['Super Admin / Admin', 'Gestor de Camas'],
    rules: 'Todo bloqueo y desbloqueo genera trazabilidad en blockLogs e Informe de Camas Bloqueadas.'
  },
  {
    id: 'end_avail', s: 5, c: 2, l: 2, r: 0, t: 'e', tone: 'success',
    label: 'Disponible (Oferta 125 DEIS)',
    symbolLabel: '◎ Fin de Ciclo BPMN',
    code: 'FIN DE CICLO',
    title: 'Cama Disponible (Oferta Activa 125 DEIS)',
    lane: 'Carril 3 · Hospitalización Oficial (125 Camas DEIS)',
    summary: 'Cierre exitoso del ciclo de giro cama. La unidad queda habilitada, limpia y lista para el próximo acueste oficial DEIS.',
    whereInApp: 'Tablero principal Gestión de Camas (estado Disponible en verde) y Estado General de Camas.',
    actions: [
      'Se reincorpora al instante en el contador de camas disponibles por servicio.',
      'Acepta asignación directa por arrastre o desde Lista de Espera / Tablero SAIP-Pabellón.'
    ],
    roles: ['Visible por todos los perfiles'],
    rules: 'Forma parte del conteo estricto de 125 camas DEIS del Hospital de Villarrica.'
  },
  {
    id: 'block_proc', s: 5, c: 2, l: 3, r: 1, t: 'a', tone: 'danger',
    label: 'Cama Bloqueada (Causal operativa)',
    symbolLabel: '▭ Estado Bloqueo',
    code: 'BLOQUEO DEIS',
    title: 'Bloqueo y Desbloqueo de Cama',
    lane: 'Carril 4 · Procesos Transversales y Recambio',
    summary: 'Inhabilitación temporal de una cama disponible por causal de mantención, aislamiento, equipamiento o recurso humano.',
    whereInApp: 'Tarjeta de cama disponible → "Bloqueo de cama" / "Desbloquear cama" · Auditoría en Estadísticas → Informe de Camas Bloqueadas.',
    actions: [
      'Descuenta la cama de la oferta disponible y registra causal, observación, fecha/hora y autor en blockLogs.',
      'Al desbloquear, cierra el registro histórico y retorna la cama a estado Disponible.'
    ],
    roles: ['Bloquear/Desbloquear/Regularizar: Admin, Gestor de Camas', 'Consulta Informe: Admin, Gestor, Gestora, Visor'],
    rules: 'Las camas bloqueadas siguen integrando la dotación de 125 camas DEIS, pero se excluyen de la oferta disponible en tiempo real.'
  },
  {
    id: 'note_block', s: 5, c: 2, l: 3, r: 0, t: 'n', tone: 'danger',
    label: 'Sigue en dotación 125 DEIS; fuera de oferta hasta desbloqueo.',
    symbolLabel: '┆ Nota Normativa',
    code: 'DOTACIÓN',
    title: 'Regla de Bloqueo sobre Dotación DEIS',
    lane: 'Carril 4 · Procesos Transversales y Recambio',
    summary: 'Aclaración normativa: bloquear una cama no disminuye las 125 camas DEIS del hospital, solo suspende temporalmente su disponibilidad operativa.',
    whereInApp: 'Informe de Camas Bloqueadas y chequeo de integridad en Entrega de Turnos.',
    actions: [
      'Entrega de Turnos ejecuta verificación automática de bloqueos abiertos sobre camas ya disponibles.'
    ],
    roles: ['Regularización: Admin, Gestor de Camas'],
    rules: 'Permite medir horas-cama perdidas por causal en Control de Gestión.'
  },
  {
    id: 'db_blocks', s: 5, c: 1, l: 4, r: 0, span: 2, t: 'db', tone: 'danger',
    label: 'blockLogs · Inf. Bloqueos',
    symbolLabel: '⛁ Colección Firestore',
    code: 'AUDITORÍA BLOQUEOS',
    title: 'Colección blockLogs e Informe de Camas Bloqueadas',
    lane: 'Carril 5 · Sistemas y Colecciones Firestore',
    summary: 'Registro histórico de aperturas y cierres de bloqueo por cama DEIS con cálculo de horas perdidas y auditoría diaria.',
    whereInApp: 'Estadísticas → Informe de Camas Bloqueadas.',
    actions: [
      'Permite filtrar por rango Desde–Hasta y por causal normativa.',
      'Admin y Gestor de Camas pueden regularizar bloqueos históricos y exportar a Excel.'
    ],
    roles: ['Edición/Regularización: Admin, Gestor de Camas', 'Consulta: Gestora, Visor'],
    rules: 'Trazabilidad completa de disponibilidad real de camas.'
  }
];

const NODES = RAW_NODES.map(makeNode);
const NODE_MAP = Object.fromEntries(NODES.map(n => [n.id, n]));

/* Conectores limpios inspirados en asis_reference.html (sin cruces ni cajas pesadas) */
const EDGES = [
  // Sec 1 & 2
  { id: 'e_start_sol',     a: 'start',          b: 'sol_doc',        tone: 'info' },
  { id: 'e_sol_db',        a: 'sol_doc',        b: 'db_wait',        tone: 'info',    dash: true, mode: 'b_t', label: 'Registra' },
  { id: 'e_sol_wait',      a: 'sol_doc',        b: 'wait_list',      tone: 'info' },
  { id: 'e_wait_note',     a: 'wait_list',      b: 'note_wait',      tone: 'warning', dash: true, mode: 'b_t' },
  { id: 'e_wait_dinter',   a: 'wait_list',      b: 'dec_inter_wait', tone: 'info' },
  { id: 'e_dinter_no',     a: 'dec_inter_wait', b: 'dec_assign',     tone: 'info',    label: 'No',   fromDiamond: 'r' },
  { id: 'e_dinter_si',     a: 'dec_inter_wait', b: 'var_a',          tone: 'violet',  mode: 'b_l',    label: 'Sí',   fromDiamond: 'b' },
  { id: 'e_dassign_no',    a: 'dec_assign',     b: 'egreso_wait',    tone: 'warning', mode: 'b_t',    label: 'No',   fromDiamond: 'b' },
  { id: 'e_dassign_si',    a: 'dec_assign',     b: 'bed_deis',       tone: 'success', mode: 'corridor_l2_top', label: 'Sí · Acueste DEIS directo', fromDiamond: 'r' },

  // Sec 3 (SAIP / Pabellón No DEIS)
  { id: 'e_vara_ret',      a: 'var_a',          b: 'wait_list',      tone: 'info',    dash: true, mode: 'ret_wait', label: 'Retorno Urgencia' },
  { id: 'e_vara_bed',      a: 'var_a',          b: 'bed_deis',       tone: 'success', mode: 'vara_to_bed', label: 'Acueste DEIS (libera cupo)' },
  { id: 'e_vara_db',       a: 'var_a',          b: 'db_nodeis',      tone: 'violet',  dash: true, mode: 'b_t_off' },
  { id: 'e_dbnodeis_doc',  a: 'db_nodeis',      b: 'doc_nodeis',     tone: 'orange',  dash: true },
  { id: 'e_vara_note',     a: 'var_a',          b: 'note_nodeis',    tone: 'warning', dash: true, mode: 't_b' },

  // Sec 4 (Hospitalización DEIS 125)
  { id: 'e_bed_dstay',     a: 'bed_deis',       b: 'dec_stay_inter', tone: 'success' },
  { id: 'e_bed_note',      a: 'ic_proc',        b: 'note_deis',      tone: 'success', dash: true },
  { id: 'e_bed_ic',        a: 'bed_deis',       b: 'ic_proc',        tone: 'violet',  dash: true, mode: 'b_t', label: 'Solicita IC' },
  { id: 'e_bed_db',        a: 'ic_proc',        b: 'db_beds',        tone: 'success', dash: true, mode: 'b_t', label: 'beds/ + IC' },
  { id: 'e_dbbeds_turnos', a: 'db_beds',        b: 'doc_turnos',     tone: 'info',    dash: true },
  { id: 'e_dstay_si',      a: 'dec_stay_inter', b: 'var_b',          tone: 'orange',  mode: 'u_r',    label: 'Sí · Conserva cama', fromDiamond: 'u' },
  { id: 'e_varb_ret',      a: 'var_b',          b: 'bed_deis',       tone: 'success', dash: true, mode: 'varb_to_bed', label: 'Retorno Cama DEIS' },
  { id: 'e_varb_alta',     a: 'var_b',          b: 'alta_doc',       tone: 'warning', dash: true, mode: 'corridor_l1', label: 'Alta directa (libera ambos)' },
  { id: 'e_dstay_no',      a: 'dec_stay_inter', b: 'transfer',       tone: 'info',    label: 'No · Traslado', fromDiamond: 'r' },
  { id: 'e_transfer_alta', a: 'transfer',       b: 'alta_doc',       tone: 'info' },
  { id: 'e_dstay_alta',    a: 'dec_stay_inter', b: 'alta_doc',       tone: 'warning', mode: 'bypass_l2_bot', label: 'Alta Médica', fromDiamond: 'b' },

  // Sec 5 (Egresos y HODOM)
  { id: 'e_alta_dhodom',   a: 'alta_doc',       b: 'dec_hodom',      tone: 'warning', mode: 'r_to_d' },
  { id: 'e_alta_note',     a: 'alta_doc',       b: 'note_mqi',       tone: 'warning', dash: true, mode: 'b_t' },
  { id: 'e_alta_db',       a: 'note_mqi',       b: 'db_discharges',  tone: 'warning', dash: true, mode: 'b_t_left' },
  { id: 'e_dbdis_mqi',     a: 'db_discharges',  b: 'doc_mqi',        tone: 'warning', dash: true },
  { id: 'e_dhodom_si',     a: 'dec_hodom',      b: 'hodom_proc',     tone: 'success', label: 'Sí', fromDiamond: 'r' },
  { id: 'e_hodom_aseo',    a: 'hodom_proc',     b: 'aseo_proc',      tone: 'success', label: 'Confirma' },
  { id: 'e_dhodom_no',     a: 'dec_hodom',      b: 'aseo_proc',      tone: 'warning', mode: 'under_hodom', label: 'No · Directo a Aseo', fromDiamond: 'b' },

  // Sec 6 (Aseo, Bloqueos y Cierre)
  { id: 'e_aseo_davail',   a: 'aseo_proc',      b: 'dec_avail',      tone: 'warning' },
  { id: 'e_davail_si',     a: 'dec_avail',      b: 'end_avail',      tone: 'success', mode: 'u_l', label: 'Sí', fromDiamond: 'u' },
  { id: 'e_davail_no',     a: 'dec_avail',      b: 'block_proc',     tone: 'danger',  mode: 'b_l', label: 'No · Causal', fromDiamond: 'b' },
  { id: 'e_block_note',    a: 'block_proc',     b: 'note_block',     tone: 'danger',  dash: true, mode: 't_b' },
  { id: 'e_block_db',      a: 'block_proc',     b: 'db_blocks',      tone: 'danger',  dash: true, mode: 'b_t' }
];

function wrapText(text, maxChars) {
  const out = [];
  let line = '';
  String(text || '').split(' ').forEach(word => {
    if ((line + ' ' + word).trim().length > maxChars && line) {
      out.push(line);
      line = word;
    } else {
      line = (line + ' ' + word).trim();
    }
  });
  if (line) out.push(line);
  return out;
}

function getToneColors(tone) {
  switch (tone) {
    case 'violet':  return { bg: 'var(--tone-violet-bg)',  border: 'var(--tone-violet-border)',  text: 'var(--tone-violet-text)' };
    case 'warning': return { bg: 'var(--tone-warning-bg)', border: 'var(--tone-warning-border)', text: 'var(--tone-warning-text)' };
    case 'orange':  return { bg: 'var(--tone-orange-bg)',  border: 'var(--tone-orange-border)',  text: 'var(--tone-orange-text)' };
    case 'success': return { bg: 'var(--tone-success-bg)', border: 'var(--tone-success-border)', text: 'var(--tone-success-text)' };
    case 'danger':  return { bg: 'var(--tone-danger-bg)',  border: 'var(--tone-danger-border)',  text: 'var(--tone-danger-text)' };
    default:        return { bg: 'var(--tone-info-bg)',    border: 'var(--tone-info-border)',    text: 'var(--tone-info-text)' };
  }
}

function computeEdgePoints(edge) {
  const A = NODE_MAP[edge.a];
  const B = NODE_MAP[edge.b];
  if (!A || !B) return { pts: [], labelPos: null };

  const aR = A.x + A.w2;
  const aB = A.y + A.h;
  const bL = B.x;
  const bR = B.x + B.w2;
  const bB = B.y + B.h;

  let pts;
  let labelPos = null;

  switch (edge.mode) {
    case 'b_t':
      pts = [[A.cx, aB], [B.cx, B.y]];
      if (edge.label) {
        labelPos = edge.fromDiamond === 'b'
          ? { x: A.cx + 10, y: aB + 12, anchor: 'start' }
          : { x: A.cx + 8, y: (aB + B.y) / 2, anchor: 'start' };
      }
      break;
    case 'b_t_left':
      pts = [[B.cx, aB], [B.cx, B.y]];
      break;
    case 'b_t_off':
      pts = [[A.cx - 26, aB], [B.cx - 26, B.y]];
      break;
    case 'vara_to_bed': {
      const targetY = B.cy + 14;
      pts = [[A.cx + 18, aB], [A.cx + 18, targetY], [bL, targetY]];
      if (edge.label) {
        labelPos = { x: (A.cx + 18 + bL) / 2 + 24, y: targetY - 8, anchor: 'middle' };
      }
      break;
    }
    case 't_b':
      pts = [[A.cx, A.y], [A.cx, bB]];
      break;
    case 'b_l':
      pts = [[A.cx, aB], [A.cx, B.cy], [bL, B.cy]];
      if (edge.label) {
        labelPos = edge.fromDiamond === 'b'
          ? { x: A.cx + 8, y: aB + 14, anchor: 'start' }
          : { x: (A.cx + bL) / 2, y: B.cy - 8, anchor: 'middle' };
      }
      break;
    case 'u_l':
      pts = [[A.cx, A.y], [A.cx, B.cy], [bL, B.cy]];
      if (edge.label) {
        labelPos = { x: A.cx + 8, y: A.y - 8, anchor: 'start' };
      }
      break;
    case 'u_r':
      // Desde top de dec_stay_inter (Sec 3) sube a cy de var_b (Sec 2) y entra por su derecha
      pts = [[A.cx, A.y], [A.cx, B.cy], [bR, B.cy]];
      if (edge.label) {
        labelPos = { x: (A.cx + bR) / 2, y: B.cy - 8, anchor: 'middle' };
      }
      break;
    case 'corridor_l2_top': {
      // Acueste DEIS directo: sale derecha de dec_assign, baja al corredor libre superior del Carril 2 (l=2) y entra a bed_deis
      const turnX = aR + 22;
      const lane2Y = B.cy - 12;
      pts = [[aR, A.cy], [turnX, A.cy], [turnX, lane2Y], [bL, lane2Y]];
      if (edge.label) {
        labelPos = { x: (turnX + bL) / 2, y: lane2Y - 8, anchor: 'middle' };
      }
      break;
    }
    case 'ret_wait': {
      // Retorno Urgencia desde var_a (l=1, s=2) hasta wait_list (l=0, s=1) por corredor entre Carril 0 y Carril 1
      const corrY = HB + LH - 6;
      pts = [[A.cx - 24, A.y], [A.cx - 24, corrY], [B.cx + 38, corrY], [B.cx + 38, bB]];
      if (edge.label) {
        labelPos = { x: (A.cx - 24 + B.cx + 38) / 2, y: corrY - 7, anchor: 'middle' };
      }
      break;
    }
    case 'varb_to_bed': {
      // Retorno desde var_b (l=1, s=2 c=1) hacia bed_deis (l=2, s=3 c=0) entrando por arriba de bed_deis
      const midY = HB + 2 * LH + 4;
      pts = [[A.cx, aB], [A.cx, midY], [B.cx, midY], [B.cx, B.y]];
      if (edge.label) {
        labelPos = { x: (A.cx + B.cx) / 2, y: midY - 7, anchor: 'middle' };
      }
      break;
    }
    case 'corridor_l1': {
      // Alta directa desde var_b (l=1, s=2 c=1) cruzando el Carril 1 vacío de Sec 3 hasta alta_doc (l=2, s=4 c=0)
      pts = [[aR, A.cy - 10], [B.cx, A.cy - 10], [B.cx, B.y]];
      if (edge.label) {
        labelPos = { x: (aR + B.cx) / 2, y: A.cy - 18, anchor: 'middle' };
      }
      break;
    }
    case 'bypass_l2_bot': {
      // Alta Médica directa desde dec_stay_inter (sin traslado) por el corredor inferior abierto de Carril 2
      const lowY = aB + 22;
      pts = [[A.cx, aB], [A.cx, lowY], [B.cx - 24, lowY], [B.cx - 24, bB]];
      if (edge.label) {
        labelPos = { x: (A.cx + B.cx - 24) / 2, y: lowY - 6, anchor: 'middle' };
      }
      break;
    }
    case 'r_to_d': {
      // Desde alta_doc (l=2, c=0) hacia dec_hodom (l=3, c=1)
      const midX = aR + 18;
      pts = [[aR, A.cy], [midX, A.cy], [midX, B.cy], [bL, B.cy]];
      break;
    }
    case 'under_hodom': {
      // Rama NO de ¿Destino es HODOM? bordeando por debajo de hodom_proc hasta aseo_proc
      const botY = aB + 18;
      pts = [[A.cx, aB], [A.cx, botY], [B.cx, botY], [B.cx, bB]];
      if (edge.label) {
        labelPos = { x: (A.cx + B.cx) / 2, y: botY - 6, anchor: 'middle' };
      }
      break;
    }
    default: {
      if (Math.abs(A.cy - B.cy) < 2) {
        pts = [[aR, A.cy], [bL, B.cy]];
      } else {
        const xm = (aR + bL) / 2;
        pts = [[aR, A.cy], [xm, A.cy], [xm, B.cy], [bL, B.cy]];
      }
      if (edge.label) {
        labelPos = edge.fromDiamond === 'r'
          ? { x: aR + 6, y: A.cy - 8, anchor: 'start' }
          : { x: (aR + bL) / 2, y: A.cy - 8, anchor: 'middle' };
      }
      break;
    }
  }

  return { pts, labelPos };
}

export default function BpmnFlowTab() {
  const [activeRouteId, setActiveRouteId] = useState('all');
  const [selectedNodeId, setSelectedNodeId] = useState('bed_deis');
  const [zoom, setZoom] = useState(0.95);
  const scrollWrapRef = useRef(null);

  const activeRoute = useMemo(
    () => FLOW_ROUTES.find(r => r.id === activeRouteId) || FLOW_ROUTES[0],
    [activeRouteId]
  );

  const selectedNode = useMemo(
    () => NODE_MAP[selectedNodeId] || NODE_MAP.bed_deis,
    [selectedNodeId]
  );

  const scrollToSection = (secIdx) => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const targetLeft = Math.max(0, Math.round((SECTION_X[secIdx] - 8) * zoom));
    el.scrollTo({ left: targetLeft, behavior: 'smooth' });
  };

  const renderShape = (node) => {
    const c = getToneColors(node.tone);
    const isSelected = selectedNodeId === node.id;
    const isIncluded = activeRoute.nodes.includes(node.id);
    const strokeCol = isSelected ? c.text : c.border;
    const { x, y, w2: w, h, cx, cy } = node;

    const commonProps = {
      key: node.id,
      className: `mf-node-group mf-bpmn-node ${isSelected ? 'selected' : ''} ${!isIncluded ? 'dimmed' : ''}`,
      onClick: () => setSelectedNodeId(node.id),
      role: 'button',
      tabIndex: 0,
      'aria-label': `${node.symbolLabel} — ${node.title}`,
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setSelectedNodeId(node.id);
        }
      }
    };

    const renderLines = (lines, startCy, fs, extraStyle = {}) => {
      const lh = fs + 3;
      const y0 = startCy - ((lines.length - 1) * lh) / 2;
      return (
        <text textAnchor="middle" fontSize={fs} className="mf-bpmn-txt" style={extraStyle}>
          {lines.map((line, idx) => (
            <tspan key={idx} x={cx} y={y0 + idx * lh} dominantBaseline="central">
              {line}
            </tspan>
          ))}
        </text>
      );
    };

    if (node.t === 's' || node.t === 'e') {
      const lines = wrapText(node.label, 20);
      return (
        <g {...commonProps}>
          <circle
            cx={cx}
            cy={cy}
            r="16"
            fill={c.bg}
            stroke={c.text}
            strokeWidth={node.t === 'e' ? (isSelected ? 4.4 : 3.5) : (isSelected ? 2.8 : 1.8)}
            className="mf-bpmn-sh"
          />
          {node.t === 'e' && (
            <circle cx={cx} cy={cy} r="10.5" fill="none" stroke={c.text} strokeWidth="1.2" opacity="0.65" />
          )}
          {renderLines(lines, cy + 32, 10, { fontWeight: 700 })}
        </g>
      );
    }

    if (node.t === 'd') {
      const lines = wrapText(node.label, 15);
      const pts = `${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`;
      return (
        <g {...commonProps}>
          <polygon
            points={pts}
            fill="var(--surface-card)"
            stroke={isSelected ? c.text : c.border}
            strokeWidth={isSelected ? 2.8 : 1.7}
            className="mf-bpmn-sh"
          />
          <polygon
            points={`${cx},${y + 3.5} ${x + w - 5},${cy} ${cx},${y + h - 3.5} ${x + 5},${cy}`}
            fill={c.bg}
            opacity="0.55"
            stroke="none"
          />
          {renderLines(lines, cy, 9.6, { fontWeight: 700 })}
        </g>
      );
    }

    if (node.t === 'doc') {
      const lines = wrapText(node.label, w > 220 ? 34 : 20);
      const pathD = `M ${x},${y} h ${w} v ${h - 9} c ${-w * 0.25},-10 ${-w * 0.25},10 ${-w * 0.5},0 s ${-w * 0.25},10 ${-w * 0.5},0 z`;
      return (
        <g {...commonProps}>
          <path
            d={pathD}
            fill={c.bg}
            stroke={strokeCol}
            strokeWidth={isSelected ? 2.8 : 1.65}
            className="mf-bpmn-sh"
          />
          {isSelected && <circle cx={x + w - 10} cy={y + 10} r="3.6" fill={c.text} />}
          {renderLines(lines, cy - 3, 10.2, { fontWeight: 700 })}
        </g>
      );
    }

    if (node.t === 'db') {
      const bw = Math.min(w - 16, 126);
      const bx = x + (w - bw) / 2;
      const rx = bw / 2;
      const lines = wrapText(node.label, 18);
      return (
        <g {...commonProps}>
          <path
            d={`M ${bx},${y + 9} a ${rx},8.5 0 0 1 ${bw},0 v ${h - 18} a ${rx},8.5 0 0 1 ${-bw},0 z`}
            fill={c.bg}
            stroke={strokeCol}
            strokeWidth={isSelected ? 2.8 : 1.65}
            className="mf-bpmn-sh"
          />
          <path
            d={`M ${bx},${y + 9} a ${rx},8.5 0 0 0 ${bw},0`}
            fill="none"
            stroke={strokeCol}
            strokeWidth="1.4"
          />
          {renderLines(lines, cy + 5, 10.2, { fontWeight: 800, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' })}
        </g>
      );
    }

    if (node.t === 'n') {
      const lines = wrapText(node.label, w > 200 ? 46 : 23);
      return (
        <g {...commonProps}>
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx="10"
            fill={c.bg}
            fillOpacity="0.65"
            stroke={strokeCol}
            strokeWidth={isSelected ? 2.2 : 1.3}
            strokeDasharray="4 3"
          />
          {renderLines(lines, cy, 9.6, { fontStyle: 'italic', fill: 'var(--text-primary)' })}
        </g>
      );
    }

    // Actividad estándar redondeada (estética limpia del diagrama previo + asis.pages.dev)
    const lines = wrapText(node.label, w > 200 ? 34 : 21);
    return (
      <g {...commonProps}>
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx="11"
          fill={c.bg}
          stroke={strokeCol}
          strokeWidth={isSelected ? 2.8 : 1.65}
          className="mf-bpmn-sh"
        />
        <rect
          x={x + 1}
          y={y + 1}
          width={w - 2}
          height="5"
          rx="4"
          fill={c.text}
          opacity="0.7"
        />
        {isSelected && <circle cx={x + w - 10} cy={y + 13} r="3.8" fill={c.text} />}
        {renderLines(lines, cy + 2, 10.4, { fontWeight: 700 })}
      </g>
    );
  };

  const selectedColors = getToneColors(selectedNode.tone);

  return (
    <>
      {/* BARRA 1: IR A SECCIÓN (estilo asis.pages.dev) + ZOOM */}
      <div className="glass-panel mf-bpmn-nav-bar">
        <div className="mf-bpmn-sec-pills" role="navigation" aria-label="Saltar a fase del flujo">
          <span className="mf-bpmn-bar-label">
            <Navigation size={13} /> Ir a sección:
          </span>
          {SECTIONS.map((sec, idx) => (
            <button
              key={sec.num}
              type="button"
              className="mf-bpmn-sec-btn"
              onClick={() => scrollToSection(idx)}
            >
              {sec.num} · {sec.label}
            </button>
          ))}
        </div>

        <div className="mf-zoom-controls" aria-label="Control de zoom del diagrama">
          {[0.75, 0.95, 1.1].map(z => (
            <button
              key={z}
              type="button"
              className={`mf-zoom-btn ${zoom === z ? 'active' : ''}`}
              onClick={() => setZoom(z)}
            >
              {Math.round(z * 100)}%
            </button>
          ))}
        </div>
      </div>

      {/* BARRA 2: RESALTAR RUTA CLÍNICA (6 filtros interactivos) */}
      <div className="glass-panel mf-flow-toolbar">
        <div className="mf-route-pills" role="group" aria-label="Resaltar variante del flujo">
          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)', marginRight: '4px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Compass size={14} /> Resaltar ruta:
          </span>
          {FLOW_ROUTES.map(route => (
            <button
              key={route.id}
              type="button"
              className={`mf-route-pill ${activeRouteId === route.id ? 'active' : ''}`}
              onClick={() => {
                setActiveRouteId(route.id);
                if (!route.nodes.includes(selectedNodeId)) {
                  setSelectedNodeId(route.nodes[0]);
                }
              }}
            >
              {route.label}
            </button>
          ))}
        </div>
      </div>

      {/* LEYENDA UNIFICADA EN BANDA (estilo asis.pages.dev adaptado a Dark & Light) */}
      <div className="glass-panel mf-flow-legend">
        <span className="mf-legend-item">
          <span className="mf-legend-swatch" style={{ background: 'var(--tone-info-bg)', borderColor: 'var(--tone-info-text)' }} />
          Admisión / Espera / Traslado
        </span>
        <span className="mf-legend-item">
          <span className="mf-legend-swatch" style={{ background: 'var(--tone-violet-bg)', borderColor: 'var(--tone-violet-text)' }} />
          Var. A No DEIS / IC
        </span>
        <span className="mf-legend-item">
          <span className="mf-legend-swatch" style={{ background: 'var(--tone-orange-bg)', borderColor: 'var(--tone-orange-text)' }} />
          Var. B Conserva Cama DEIS
        </span>
        <span className="mf-legend-item">
          <span className="mf-legend-swatch" style={{ background: 'var(--tone-success-bg)', borderColor: 'var(--tone-success-text)' }} />
          Hospitalización DEIS / HODOM
        </span>
        <span className="mf-legend-item">
          <span className="mf-legend-swatch" style={{ background: 'var(--tone-warning-bg)', borderColor: 'var(--tone-warning-text)' }} />
          Decisión / Egreso / Aseo / Regla
        </span>
        <span className="mf-legend-item">
          <span className="mf-legend-swatch" style={{ background: 'var(--tone-danger-bg)', borderColor: 'var(--tone-danger-text)' }} />
          Bloqueo de Cama
        </span>
        <span className="mf-legend-divider" aria-hidden="true" />
        <span className="mf-legend-item">
          <span style={{ display: 'inline-block', width: '20px', borderTop: '2px solid var(--text-primary)' }} />
          secuencia
        </span>
        <span className="mf-legend-item">
          <span style={{ display: 'inline-block', width: '20px', borderTop: '2px dashed var(--text-secondary)' }} />
          retorno / trazabilidad / Firestore
        </span>
        <span className="mf-legend-divider" aria-hidden="true" />
        <span className="mf-legend-item" style={{ color: 'var(--text-primary)' }}>
          ▭ actividad · ◇ decisión (Sí/No) · ⎘ documento · ⛁ Firestore · ┆ regla · ○ inicio / ◎ fin
        </span>
      </div>

      {/* TABLERO HORIZONTAL BPMN AL 100% DE ANCHO CON CARRILES STICKY */}
      <div className="glass-panel mf-bpmn-board">
        <div className="mf-bpmn-board-badge">
          <span className="mf-bpmn-board-title">
            <span className="mf-bpmn-pulse-dot" />
            MODELO OPERATIVO HOSPITAL DE VILLARRICA — {activeRoute.label}
          </span>
          <small>{activeRoute.shortDesc}</small>
        </div>

        <div className="mf-bpmn-wrap" ref={scrollWrapRef}>
          <div className="mf-bpmn-grid">
            {/* Columna izquierda STICKY con los 5 carriles */}
            <div
              className="mf-bpmn-lanes"
              style={{ paddingTop: `${Math.round(HB * zoom)}px` }}
            >
              {LANES.map(lane => (
                <div
                  key={lane.id}
                  className="mf-bpmn-lane-cell"
                  style={{
                    height: `${Math.round(LH * zoom)}px`,
                    borderLeftColor: lane.accent
                  }}
                >
                  <strong style={{ color: 'var(--text-primary)' }}>{lane.title}</strong>
                  <small>{lane.sub}</small>
                </div>
              ))}
            </div>

            {/* Lienzo SVG horizontal con 6 secciones y 32 símbolos BPMN */}
            <svg
              className="mf-flow-svg"
              width={Math.round(CANVAS_W * zoom)}
              height={Math.round(CANVAS_H * zoom)}
              viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
              role="img"
              aria-label="Flujograma BPMN completo de gestión de camas Hospital de Villarrica en 6 fases y 5 carriles"
            >
              <defs>
                {[
                  { id: 'info',    color: 'var(--tone-info-text)' },
                  { id: 'violet',  color: 'var(--tone-violet-text)' },
                  { id: 'orange',  color: 'var(--tone-orange-text)' },
                  { id: 'warning', color: 'var(--tone-warning-text)' },
                  { id: 'success', color: 'var(--tone-success-text)' },
                  { id: 'danger',  color: 'var(--tone-danger-text)' }
                ].map(m => (
                  <marker
                    key={m.id}
                    id={`bpmn-ar-${m.id}`}
                    viewBox="0 0 10 10"
                    refX="8.2"
                    refY="5"
                    markerWidth="6.5"
                    markerHeight="6.5"
                    orient="auto"
                  >
                    <path
                      d="M 2 1.5 L 8.2 5 L 2 8.5"
                      fill="none"
                      stroke={m.color}
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </marker>
                ))}
              </defs>

              {/* Bandas verticales alternadas por fase (estilo asis.pages.dev) */}
              {SECTIONS.map((sec, idx) => {
                const secW = sec.cols * P + 28;
                return (
                  <g key={sec.num}>
                    <rect
                      x={SECTION_X[idx]}
                      y="0"
                      width={secW}
                      height={CANVAS_H}
                      fill={idx % 2 === 1 ? 'var(--surface-inset)' : 'var(--surface-card)'}
                      opacity={idx % 2 === 1 ? '0.68' : '0.96'}
                    />
                    <rect
                      x={SECTION_X[idx]}
                      y="0"
                      width={secW}
                      height={HB - 4}
                      fill="var(--surface-elevated)"
                    />
                    <rect
                      x={SECTION_X[idx]}
                      y={HB - 7}
                      width={secW}
                      height="3"
                      fill="var(--accent)"
                      opacity="0.65"
                    />
                    <text
                      x={SECTION_X[idx] + 12}
                      y={(HB - 5) / 2}
                      dominantBaseline="central"
                      className="mf-bpmn-sec-hd"
                    >
                      {sec.num} · {sec.label.toUpperCase()}
                    </text>
                  </g>
                );
              })}

              {/* Separadores horizontales de carriles */}
              {Array.from({ length: LANES.length + 1 }).map((_, idx) => (
                <line
                  key={idx}
                  x1="0"
                  x2={CANVAS_W}
                  y1={HB + idx * LH}
                  y2={HB + idx * LH}
                  stroke="var(--border-subtle)"
                  strokeWidth="1"
                />
              ))}

              {/* Capa 1: Flechas BPMN */}
              {EDGES.map(edge => {
                const { pts } = computeEdgePoints(edge);
                if (pts.length < 2) return null;
                const isIncluded = activeRoute.edges.includes(edge.id);
                const c = getToneColors(edge.tone);
                return (
                  <polyline
                    key={edge.id}
                    points={pts.map(p => p.join(',')).join(' ')}
                    className={`mf-bpmn-edge ${edge.dash ? 'dash' : ''} ${isIncluded ? (activeRouteId !== 'all' ? 'highlighted' : '') : 'dimmed'}`}
                    stroke={c.text}
                    markerEnd={`url(#bpmn-ar-${edge.tone})`}
                  />
                );
              })}

              {/* Capa 2: Símbolos BPMN interactivos */}
              {NODES.map(renderShape)}

              {/* Capa 3: Etiquetas limpias con halo (paint-order: stroke, sin cajas pesadas) */}
              {EDGES.map(edge => {
                if (!edge.label) return null;
                const { labelPos } = computeEdgePoints(edge);
                if (!labelPos) return null;
                const isIncluded = activeRoute.edges.includes(edge.id);
                return (
                  <text
                    key={`lbl-${edge.id}`}
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor={labelPos.anchor || 'middle'}
                    className="mf-bpmn-edge-lbl"
                    style={{ opacity: isIncluded ? 1 : 0.18 }}
                  >
                    {edge.label}
                  </text>
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* INSPECTOR HORIZONTAL DE PROTOCOLO (OPCIÓN 1 · 100% ANCHO DEBAJO DEL TABLERO) */}
      <section className="glass-panel mf-bpmn-inspector-horiz" aria-live="polite">
        <div className="mf-bpmn-insp-col-main">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <span
              className="mf-inspector-badge"
              style={{ background: selectedColors.bg, borderColor: selectedColors.border, color: selectedColors.text }}
            >
              {selectedNode.symbolLabel} · {selectedNode.code}
            </span>
            <span style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              {selectedNode.lane}
            </span>
          </div>
          <h3 className="mf-inspector-title" style={{ marginTop: '4px' }}>{selectedNode.title}</h3>
          <p className="mf-inspector-summary">{selectedNode.summary}</p>

          <div
            className="mf-inspector-block"
            style={{ background: selectedColors.bg, borderColor: selectedColors.border, marginTop: 'auto' }}
          >
            <div className="mf-inspector-block-title" style={{ color: selectedColors.text }}>
              <ShieldCheck size={13} /> Regla normativa y trazabilidad
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-primary)', lineHeight: 1.45 }}>
              {selectedNode.rules}
            </div>
          </div>
        </div>

        <div className="mf-bpmn-insp-col">
          <div className="mf-inspector-block" style={{ height: '100%' }}>
            <div className="mf-inspector-block-title">
              <CheckCircle2 size={13} color={selectedColors.text} /> Acciones clave y variantes operativas
            </div>
            <ul className="mf-inspector-list">
              {selectedNode.actions.map((act, idx) => (
                <li key={idx}>{act}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mf-bpmn-insp-col">
          <div className="mf-inspector-block">
            <div className="mf-inspector-block-title">
              <Compass size={13} color={selectedColors.text} /> Dónde se ejecuta en el aplicativo
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-primary)', lineHeight: 1.45, fontWeight: 600 }}>
              {selectedNode.whereInApp}
            </div>
          </div>

          <div className="mf-inspector-block" style={{ flex: 1 }}>
            <div className="mf-inspector-block-title">
              <Users size={13} color={selectedColors.text} /> Perfiles autorizados (Matriz RBAC vigente)
            </div>
            <div className="mf-inspector-chips">
              {selectedNode.roles.map(r => (
                <span key={r} className="mf-chip">{r}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* TARJETAS DE ACCESO RÁPIDO A LAS 5 VARIANTES */}
      <div className="mf-variants-grid">
        {FLOW_ROUTES.filter(r => r.id !== 'all').map(route => (
          <button
            key={route.id}
            type="button"
            className={`glass-panel mf-variant-card ${activeRouteId === route.id ? 'active' : ''}`}
            style={{ textAlign: 'left', fontFamily: 'var(--font)' }}
            onClick={() => {
              setActiveRouteId(route.id);
              setSelectedNodeId(route.nodes[0]);
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <strong style={{ fontSize: '0.86rem', color: activeRouteId === route.id ? 'var(--accent)' : 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Layers size={14} /> {route.label}
              </strong>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                {route.nodes.length} elementos
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.77rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              {route.shortDesc}
            </p>
          </button>
        ))}
      </div>
    </>
  );
}
