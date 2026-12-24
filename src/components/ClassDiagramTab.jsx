import { useState, useMemo } from 'react';
import {
  Database, Code2, ShieldCheck, Layers, GitCommitHorizontal, Lock
} from 'lucide-react';

/* ══════════════════════════════════════════════════════════════════
   DIAGRAMA DE CLASES UML 2.5 — ARQUITECTURA REAL DEL APLICATIVO
   Exclusivo para el rol de Administrador / Super Administrador
══════════════════════════════════════════════════════════════════ */
const UML_DOMAINS = [
  {
    id: 'all',
    label: 'Arquitectura Completa (12 clases)',
    shortDesc: 'Modelo de dominio integral: Seguridad RBAC, Núcleo 125 Camas DEIS, Módulo No DEIS Piso 2, Trazabilidad Clínica y Egresos/MQI.',
    classes: ['C_USER', 'C_WAIT', 'C_BED', 'C_INFRA', 'C_INTER', 'C_INTER_HIST', 'C_PROC', 'C_IC', 'C_ALTA', 'C_HODOM', 'C_TRANS', 'C_BLOCK'],
    relations: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10a', 'R10b', 'R11', 'R12']
  },
  {
    id: 'deis_core',
    label: 'Núcleo DEIS (125 Camas y Espera)',
    shortDesc: 'Estructura de pisos/salas/camas DEIS, solicitudes en Lista de Espera, procedimientos e interconsultas.',
    classes: ['C_WAIT', 'C_BED', 'C_INFRA', 'C_PROC', 'C_IC'],
    relations: ['R2', 'R3', 'R7', 'R8']
  },
  {
    id: 'non_deis',
    label: 'Módulo No DEIS (SAIP / Pabellón)',
    shortDesc: 'Aislamiento arquitectónico de las 8 unidades Piso 2 (Variante A desde Espera, Variante B conservando Cama DEIS) y particionamiento mensual.',
    classes: ['C_WAIT', 'C_BED', 'C_INTER', 'C_INTER_HIST', 'C_ALTA'],
    relations: ['R4', 'R5', 'R6', 'R12']
  },
  {
    id: 'egresos_ops',
    label: 'Egresos, MQI, HODOM, Traslados y Bloqueos',
    shortDesc: 'Colecciones históricas independientes con carga perezosa (lazy loading) que alimentan Estadísticas y Excel.',
    classes: ['C_BED', 'C_ALTA', 'C_HODOM', 'C_TRANS', 'C_BLOCK'],
    relations: ['R9', 'R10a', 'R10b', 'R11']
  },
  {
    id: 'security',
    label: 'Seguridad, RBAC e Infraestructura',
    shortDesc: 'Autenticación en Firebase Auth, perfiles en appState/users y reglas de dotación máxima DEIS.',
    classes: ['C_USER', 'C_WAIT', 'C_BED', 'C_INFRA'],
    relations: ['R1', 'R2', 'R3']
  }
];

const UML_CLASSES = [
  {
    id: 'C_USER',
    stereotype: '«Auth / RBAC»',
    name: 'UsuarioSistema',
    tone: 'danger',
    x: 24, y: 26, w: 270, h: 256,
    collection: 'appState/users + Firebase Auth (+ users_lastBackup)',
    sourceFiles: ['src/utils/authService.js', 'src/components/UserManagement.jsx', 'src/App.jsx'],
    attributes: [
      '+ id: number',
      '+ username: string',
      '+ email: string',
      '+ role: RoleEnum (7 perfiles)',
      '+ status: "active" | "inactive"',
      '# firebaseUid: string'
    ],
    methods: [
      '+ authenticateUser(login, pwd)',
      '+ createAuthUserBackground()',
      '+ updateAuthPassword(newPwd)'
    ],
    responsibility: 'Gestiona autenticación contra Firebase Auth, sanitiza contraseñas antes de exponer el perfil en memoria y gobierna el control de acceso por rol (RBAC) en toda la interfaz.',
    integrityRules: 'Nunca almacena la propiedad password en el estado de React ni en el documento visible appState/users. Las altas/restablecimientos usan una instancia secundaria de Firebase Auth para no desconectar al administrador.'
  },
  {
    id: 'C_WAIT',
    stereotype: '«Entity · waitingList»',
    name: 'SolicitudListaEspera',
    tone: 'info',
    x: 356, y: 26, w: 298, h: 256,
    collection: 'waitingList/{docId} (tiempo real)',
    sourceFiles: ['src/components/SolicitudForm.jsx', 'src/components/WaitingList.jsx', 'src/App.jsx'],
    attributes: [
      '+ id: string',
      '+ rut / name / fechaNacimiento',
      '+ requestedAt: ISOString',
      '+ dxPrincipal / diagnosis: string[]',
      '+ bedTypeRequired: string',
      '+ ubicacionIntermedia?: InterRef'
    ],
    methods: [
      '+ assignToBedDEIS(bedId)',
      '+ moveToIntermediate(unitId)',
      '+ dischargeFromWaiting(destino)'
    ],
    responsibility: 'Representa toda demanda activa pendiente de acueste en una de las 125 camas DEIS, ya sea ingresada desde el menú interno o desde el enlace público /solicitud.',
    integrityRules: 'Valida duplicidad por RUT antes de crear la solicitud (tanto en espera como hospitalizado). Su sello requestedAt jamás se detiene al pasar por SAIP o Pabellón.'
  },
  {
    id: 'C_BED',
    stereotype: '«Entity · beds/ · Máx 125»',
    name: 'CamaDEIS',
    tone: 'success',
    x: 716, y: 26, w: 352, h: 256,
    collection: 'beds/{canonicalId} (colección granular tiempo real)',
    sourceFiles: ['src/hooks/useBedsCollection.js', 'src/utils/bedSanitizer.js', 'src/components/Dashboard.jsx'],
    attributes: [
      '+ canonicalId: string (piso_sala_cama)',
      '+ floor / sector / roomId / id',
      '+ status: available|occupied|cleaning|blocked|hodom',
      '+ patient / rut / assignedAt: ISOString',
      '+ dxPrincipal / diagnosis[] / grdId',
      '+ aislamiento[] / especialidadTratante[]',
      '+ ubicacionIntermedia?: InterRef'
    ],
    methods: [
      '+ reconstructBedsTree(bedsArray)',
      '+ transferOrSwapBed(targetBed)',
      '+ dischargeBed(destino, retroDate)',
      '+ blockBed() / finishCleaning()'
    ],
    responsibility: 'Entidad central del sistema. Cada cama oficial DEIS es un documento independiente en Firestore para ejecutar escrituras quirúrgicas sin sobreescribir el resto del hospital.',
    integrityRules: 'Protegida por el guard bedsWritingRef durante operaciones en vuelo y por sanitizeBedsStructure(). Puede referenciar simultáneamente una unidad de Piso 2 (Variante B) sin alterar la dotación oficial.'
  },
  {
    id: 'C_INFRA',
    stereotype: '«Config · Tope 125 DEIS»',
    name: 'InfraestructuraDEIS',
    tone: 'info',
    x: 1136, y: 26, w: 200, h: 256,
    collection: 'appState/infrastructure + camas base',
    sourceFiles: ['src/components/InfrastructureManagement.jsx', 'src/data/mockBeds.js'],
    attributes: [
      '+ floors: string[]',
      '+ sectors: SectorMap',
      '+ roomId: string',
      '+ roomType: string',
      '+ maxCapDEIS: 125 (const)'
    ],
    methods: [
      '+ addRoomOrBed()',
      '+ validateDeisCap()',
      '+ sanitizeBedsStructure()'
    ],
    responsibility: 'Define la topología física del Hospital de Villarrica (pisos, sectores, habitaciones y tipos de cama DEIS) que sirve de plantilla al árbol bedsData.',
    integrityRules: 'Impone el límite estructural de 125 camas DEIS oficiales. Las unidades de apoyo No DEIS (SAIP y Pabellón/Recuperación) viven en su propia colección desacoplada.'
  },
  {
    id: 'C_INTER',
    stereotype: '«No DEIS · Piso 2 · 8 Cupos»',
    name: 'UnidadIntermediaNoDEIS',
    tone: 'violet',
    x: 24, y: 360, w: 320, h: 256,
    collection: 'appState/postDischargeUnits (tiempo real)',
    sourceFiles: ['src/utils/postDischargeService.js', 'src/components/PostDischargePanel.jsx', 'src/components/DischargeModal.jsx'],
    attributes: [
      '+ id: "SAIP-1..4" | "REC-1..4"',
      '+ sector: "SAIP" | "Pabellón/Rec."',
      '+ status: "available" | "occupied"',
      '+ origenFlujo: "lista_espera" | "cama_deis"',
      '+ bedRef?: { floor, sector, roomId, bedId }',
      '+ notasIntermedias: ClinicalNote[]'
    ],
    methods: [
      '+ normalizePostDischargeUnits()',
      '+ moveUnit() / returnToOrigin()',
      '+ syncBedRefOnTransfer(newBedRef)'
    ],
    responsibility: 'Administra los 8 cupos intermedios de Piso 2 (4 SAIP + 4 Pabellón/Recuperación) tanto para pacientes en espera (Variante A) como hospitalizados conservando su cama DEIS (Variante B).',
    integrityRules: 'Totalmente excluida de conteos DEIS, ocupación oficial, Entrega de Turnos y Base MQI. Sincroniza automáticamente bedRef si la cama DEIS del paciente es trasladada.'
  },
  {
    id: 'C_INTER_HIST',
    stereotype: '«Partición Mensual · No DEIS»',
    name: 'HistorialIntermedioMes',
    tone: 'orange',
    x: 406, y: 360, w: 290, h: 256,
    collection: 'appState/postDischargeHistory_{YYYY-MM}',
    sourceFiles: ['src/utils/postDischargeService.js', 'src/components/PostDischargeReportPanel.jsx'],
    attributes: [
      '+ monthKey: string (YYYY-MM)',
      '+ isNonDeis: true (aislado)',
      '+ fechaIngreso / fechaSalida: ISO',
      '+ origenFlujo: "lista_espera" | "cama_deis"',
      '+ motivoSalida: IntermediateAction',
      '+ notasClinicas: ClinicalNote[]'
    ],
    methods: [
      '+ appendPostDischargeHistory(rec)',
      '+ fetchHistoryByRange(d1, d2)',
      '+ formatMonitoringDuration()'
    ],
    responsibility: 'Consolida cada episodio cerrado de paso por SAIP o Pabellón/Recuperación con trazabilidad de duración, origen, motivo de salida y bitácora clínica completa.',
    integrityRules: 'Particionado por mes (máx. 24 particiones por consulta) para leer en Firestore únicamente los meses solicitados en el filtro de fechas del reporte.'
  },
  {
    id: 'C_PROC',
    stereotype: '«Entity · procedures»',
    name: 'ProcedimientoYNota',
    tone: 'info',
    x: 768, y: 360, w: 256, h: 256,
    collection: 'procedures/{docId} (carga por demanda)',
    sourceFiles: ['src/utils/procedureService.js', 'src/utils/procedureUtils.js', 'src/components/EditGrdModal.jsx'],
    attributes: [
      '+ id: string',
      '+ rut / bedId / roomId',
      '+ contenido: string',
      '+ fecha / createdAt: ISOString',
      '+ usuario / rol: string',
      '+ origen: "DEIS" | "SAIP" | "Pab."'
    ],
    methods: [
      '+ addProcedure(entry)',
      '+ updateProcedure(id, patch)',
      '+ deleteProcedure(id)'
    ],
    responsibility: 'Bitácora longitudinal de procedimientos, evoluciones, notas intermedias heredadas de SAIP/Pabellón y resoluciones de IC visibles en Gestión de Caso y Entrega de Turnos.',
    integrityRules: 'Se ordena cronológicamente mediante getProcedureTimestamp() y mantiene trazabilidad inmutable de autor y rol por cada registro.'
  },
  {
    id: 'C_IC',
    stereotype: '«Sub-Entity · interconsultas[]»',
    name: 'Interconsulta',
    tone: 'violet',
    x: 1076, y: 360, w: 260, h: 256,
    collection: 'Emb. en beds[].interconsultas y waitingList[].interconsultas',
    sourceFiles: ['src/components/InterconsultaModal.jsx', 'src/components/InterconsultasPanel.jsx', 'src/components/ViewInterconsultaModal.jsx'],
    attributes: [
      '+ id: string',
      '+ especialidadDestino: string',
      '+ prioridad: "Urgente" | "Normal"',
      '+ estado: "pendiente" | "resuelta"',
      '+ medicoSolicitante / fecha',
      '+ respuesta? / resueltaAt?'
    ],
    methods: [
      '+ requestIC(patientOrBed)',
      '+ markICDone(respuesta)',
      '+ cancelPendingOnDischarge()'
    ],
    responsibility: 'Gestiona interconsultas solicitadas tanto en Lista de Espera como en hospitalización DEIS, alimentando el contador global en la barra superior y el Visor de IC.',
    integrityRules: 'Al concretar un Alta Médica o Egreso, toda interconsulta en estado pendiente se cierra automáticamente para evitar alertas huérfanas.'
  },
  {
    id: 'C_ALTA',
    stereotype: '«Entity · discharges · MQI»',
    name: 'RegistroAltaYMQI',
    tone: 'warning',
    x: 24, y: 698, w: 340, h: 260,
    collection: 'discharges/{docId} (consulta filtrada por fechas)',
    sourceFiles: ['src/components/DischargesDatabasePanel.jsx', 'src/components/MqiDatabasePanel.jsx', 'src/components/DischargeModal.jsx'],
    attributes: [
      '+ id / mqiCorrelativo: number (1..∞)',
      '+ patient / rut / age / comuna',
      '+ servicio / roomId / bedId',
      '+ assignedAt / dischargeAt: ISO',
      '+ destino: DestinoAlta (incl. Pucón)',
      '+ isWaitingListDischarge: boolean',
      '+ reverted?: boolean'
    ],
    methods: [
      '+ filterMqiScope() (excl. UPC/Gine)',
      '+ revokeDischarge(bedRef)',
      '+ exportAltasOrMqiExcel()'
    ],
    responsibility: 'Respaldo histórico oficial de egresos hospitalarios y egresos desde lista de espera. Sirve de fuente única para Base de Datos de Altas, Base de Datos MQI y Base General.',
    integrityRules: 'Asigna ID Paciente correlativo único para MQI y aplica filtro normativo que monitorea solo Cuidados Básicos, Medios, Pediatría y Neonatología (excluye UPC y Ginecología).'
  },
  {
    id: 'C_HODOM',
    stereotype: '«Entity · hodomRequests»',
    name: 'SolicitudHODOM',
    tone: 'success',
    x: 432, y: 698, w: 272, h: 260,
    collection: 'hodomRequests/{docId} (carga por demanda)',
    sourceFiles: ['src/components/HodomPanel.jsx', 'src/components/DischargeModal.jsx', 'src/App.jsx'],
    attributes: [
      '+ id: string',
      '+ patient / rut / bedRef',
      '+ direccion / solicitante',
      '+ criteriosCumplidos: boolean',
      '+ estado: "pendiente" | "ingresado"',
      '+ solicitadaAt / confirmadaAt?'
    ],
    methods: [
      '+ submitHodomRequest(form)',
      '+ markHodomDoneByBed(bed)',
      '+ releaseBedToCleaning()'
    ],
    responsibility: 'Controla el estado intermedio de pacientes derivados a Hospitalización Domiciliaria mientras la cama permanece en estado pending_hodom esperando retiro efectivo.',
    integrityRules: 'Solo al confirmar ingreso efectivo a HODOM la cama transita automáticamente a estado cleaning (En Aseo).'
  },
  {
    id: 'C_TRANS',
    stereotype: '«Entity · transfers»',
    name: 'RegistroTraslado',
    tone: 'info',
    x: 768, y: 698, w: 256, h: 260,
    collection: 'transfers/{docId} (carga por demanda)',
    sourceFiles: ['src/components/TransfersDatabasePanel.jsx', 'src/components/EditGrdModal.jsx'],
    attributes: [
      '+ id: string',
      '+ patient / rut / diagnosis',
      '+ origen: { roomId, bedId, serv }',
      '+ destino: { roomId, bedId, serv }',
      '+ tipo: "Traslado" | "Enroque"',
      '+ fechaTraslado / estadaPrevia'
    ],
    methods: [
      '+ bulkAddTransfers(items)',
      '+ exportTransfersExcel()'
    ],
    responsibility: 'Registra toda reubicación intrahospitalaria (traslado a cama libre o enroque simultáneo de dos pacientes) manteniendo trazabilidad de estada y diagnóstico.',
    integrityRules: 'En un enroque genera atómicamente ambos registros cruzados y, si existe ocupación activa en SAIP/Pabellón, invoca syncBedRefOnTransfer().'
  },
  {
    id: 'C_BLOCK',
    stereotype: '«Entity · blockLogs»',
    name: 'RegistroBloqueo',
    tone: 'danger',
    x: 1076, y: 698, w: 260, h: 260,
    collection: 'blockLogs/{docId} (carga por demanda)',
    sourceFiles: ['src/components/BlockBedModal.jsx', 'src/components/UnblockBedModal.jsx', 'src/components/BlockedBedsReportPanel.jsx'],
    attributes: [
      '+ id / canonicalBedId',
      '+ roomId / bedId / servicio',
      '+ motivo: CausaBloqueo',
      '+ blockedAt / unblockedAt?',
      '+ blockedBy / unblockedBy?',
      '+ status: "active" | "closed"'
    ],
    methods: [
      '+ blockBed(motivo, obs)',
      '+ unblockBed(logId)',
      '+ auditIntegrityOpenBlocks()'
    ],
    responsibility: 'Audita las horas de bloqueo operativo de camas DEIS por causal (mantención, aislamiento, falta de personal, etc.) y permite regularización de registros.',
    integrityRules: 'DatabasePanel ejecuta verificación automática de integridad para detectar bloqueos abiertos sin cerrar sobre camas ya disponibles.'
  }
];

/* Relaciones UML 2.5 con ruteo ortogonal libre de cruces */
const UML_RELATIONS = [
  {
    id: 'R1', from: 'C_USER', to: 'C_WAIT', kind: 'dependency', tone: 'danger',
    d: 'M 294 154 L 356 154',
    label: { x: 325, y: 138, text: 'opera' },
    multStart: { x: 306, y: 168, text: '1' },
    multEnd:   { x: 344, y: 168, text: '*' }
  },
  {
    id: 'R2', from: 'C_WAIT', to: 'C_BED', kind: 'association', tone: 'success',
    d: 'M 654 154 L 716 154',
    label: { x: 685, y: 138, text: 'acuesta' },
    multStart: { x: 668, y: 168, text: '0..1' },
    multEnd:   { x: 702, y: 168, text: '0..1' }
  },
  {
    id: 'R3', from: 'C_INFRA', to: 'C_BED', kind: 'composition', tone: 'info',
    d: 'M 1136 154 L 1068 154',
    label: { x: 1102, y: 138, text: 'contiene' },
    multStart: { x: 1126, y: 168, text: '1' },
    multEnd:   { x: 1086, y: 168, text: '1..125' }
  },
  {
    id: 'R4', from: 'C_WAIT', to: 'C_INTER', kind: 'association', tone: 'violet',
    d: 'M 430 282 L 430 306 L 170 306 L 170 360',
    label: { x: 300, y: 306, text: 'Var. A · espera en (0..1)' }
  },
  {
    id: 'R5', from: 'C_BED', to: 'C_INTER', kind: 'association', tone: 'orange',
    d: 'M 728 282 L 728 334 L 282 334 L 282 360',
    label: { x: 508, y: 334, text: 'Var. B · conserva cama via bedRef (0..1)' }
  },
  {
    id: 'R6', from: 'C_INTER', to: 'C_INTER_HIST', kind: 'association', tone: 'orange',
    d: 'M 344 488 L 406 488',
    label: { x: 375, y: 472, text: 'archiva' },
    multStart: { x: 355, y: 503, text: '1' },
    multEnd:   { x: 392, y: 503, text: '0..*' }
  },
  {
    id: 'R7', from: 'C_BED', to: 'C_PROC', kind: 'aggregation', tone: 'info',
    d: 'M 896 282 L 896 360',
    label: { x: 896, y: 322, text: 'registra 0..*' }
  },
  {
    id: 'R8', from: 'C_BED', to: 'C_IC', kind: 'aggregation', tone: 'violet',
    d: 'M 1054 282 L 1054 318 L 1206 318 L 1206 360',
    label: { x: 1134, y: 318, text: 'solicita 0..*' }
  },
  {
    id: 'R9', from: 'C_BED', to: 'C_ALTA', kind: 'association', tone: 'warning',
    d: 'M 750 282 L 750 644 L 266 644 L 266 698',
    label: { x: 508, y: 644, text: 'egresa a Altas / MQI (0..*)' }
  },
  {
    id: 'R10a', from: 'C_BED', to: 'C_TRANS', kind: 'association', tone: 'info',
    d: 'M 1038 282 L 1038 658 L 896 658 L 896 698',
    label: { x: 944, y: 658, text: 'traslados (0..*)' }
  },
  {
    id: 'R10b', from: 'C_BED', to: 'C_BLOCK', kind: 'association', tone: 'danger',
    d: 'M 1038 658 L 1206 658 L 1206 698',
    label: { x: 1134, y: 658, text: 'bloqueos (0..*)' }
  },
  {
    id: 'R11', from: 'C_ALTA', to: 'C_HODOM', kind: 'association', tone: 'success',
    d: 'M 364 828 L 432 828',
    label: { x: 398, y: 812, text: 'si HODOM' },
    multStart: { x: 378, y: 843, text: '0..1' },
    multEnd:   { x: 418, y: 843, text: '0..1' }
  },
  {
    id: 'R12', from: 'C_INTER', to: 'C_ALTA', kind: 'dependency', tone: 'violet',
    d: 'M 128 616 L 128 698',
    label: { x: 128, y: 662, text: 'egreso directo' }
  }
];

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

export default function ClassDiagramTab() {
  const [activeDomainId, setActiveDomainId] = useState('all');
  const [selectedClassId, setSelectedClassId] = useState('C_BED');
  const [zoom, setZoom] = useState(0.85);

  const activeDomain = useMemo(
    () => UML_DOMAINS.find(d => d.id === activeDomainId) || UML_DOMAINS[0],
    [activeDomainId]
  );

  const selectedClass = useMemo(
    () => UML_CLASSES.find(c => c.id === selectedClassId) || UML_CLASSES[0],
    [selectedClassId]
  );

  const relatedEdges = useMemo(
    () => UML_RELATIONS.filter(r => r.from === selectedClass.id || r.to === selectedClass.id),
    [selectedClass.id]
  );

  const getClassNameById = (id) => UML_CLASSES.find(c => c.id === id)?.name || id;

  return (
    <>
      {/* Barra superior exclusiva Admin + filtros de dominio UML + zoom */}
      <div className="glass-panel mf-flow-toolbar">
        <div className="mf-route-pills" role="group" aria-label="Filtrar dominio UML">
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              color: 'var(--tone-danger-text)',
              background: 'var(--tone-danger-bg)',
              border: '1px solid var(--tone-danger-border)',
              padding: '4px 10px',
              borderRadius: '999px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              marginRight: '4px'
            }}
          >
            <Lock size={12} /> Solo Administrador
          </span>
          {UML_DOMAINS.map(dom => (
            <button
              key={dom.id}
              type="button"
              className={`mf-route-pill ${activeDomainId === dom.id ? 'active' : ''}`}
              onClick={() => {
                setActiveDomainId(dom.id);
                if (!dom.classes.includes(selectedClassId)) {
                  setSelectedClassId(dom.classes[0]);
                }
              }}
            >
              {dom.label}
            </button>
          ))}
        </div>

        <div className="mf-zoom-controls" aria-label="Control de zoom del diagrama UML">
          {[0.75, 0.85, 1, 1.15].map(z => (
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

      {/* Espacio de trabajo: Diagrama UML 2.5 + Inspector Técnico */}
      <div className="mf-flow-workspace">
        <div className="glass-panel mf-flow-canvas-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Diagrama de Clases UML 2.5 — {activeDomain.label}
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                {activeDomain.shortDesc} Haga clic en cualquier clase para inspeccionar su colección Firestore, archivos fuente y reglas de integridad.
              </p>
            </div>
          </div>

          <div className="mf-flow-scroll">
            <div
              className="mf-svg-stage"
              style={{
                width: `${Math.round(1360 * zoom)}px`,
                height: `${Math.round(980 * zoom)}px`
              }}
            >
              <svg
                className="mf-flow-svg"
                width={Math.round(1360 * zoom)}
                height={Math.round(980 * zoom)}
                viewBox="0 0 1360 980"
                role="img"
                aria-label="Diagrama de Clases UML 2.5 del aplicativo Gestión de Camas Hospital de Villarrica"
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
                    <g key={m.id}>
                      {/* Flecha abierta UML (Asociación / Dependencia) */}
                      <marker
                        id={`uml-arrow-${m.id}`}
                        viewBox="0 0 12 12"
                        refX="10"
                        refY="6"
                        markerWidth="8"
                        markerHeight="8"
                        orient="auto"
                      >
                        <path d="M 2 2 L 10 6 L 2 10" fill="none" stroke={m.color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </marker>
                      {/* Rombo relleno UML (Composición) */}
                      <marker
                        id={`uml-comp-${m.id}`}
                        viewBox="0 0 16 12"
                        refX="2"
                        refY="6"
                        markerWidth="11"
                        markerHeight="9"
                        orient="auto"
                      >
                        <polygon points="1,6 7,2 13,6 7,10" fill={m.color} stroke={m.color} strokeWidth="1" />
                      </marker>
                      {/* Rombo vacío UML (Agregación) */}
                      <marker
                        id={`uml-aggr-${m.id}`}
                        viewBox="0 0 16 12"
                        refX="2"
                        refY="6"
                        markerWidth="11"
                        markerHeight="9"
                        orient="auto"
                      >
                        <polygon points="1,6 7,2 13,6 7,10" fill="var(--surface-card)" stroke={m.color} strokeWidth="1.6" />
                      </marker>
                    </g>
                  ))}
                </defs>

                {/* ── CAPA 1: RELACIONES UML 2.5 ── */}
                {UML_RELATIONS.map(rel => {
                  const isIncluded = activeDomain.relations.includes(rel.id);
                  const isConnectedToSelected = rel.from === selectedClassId || rel.to === selectedClassId;
                  const colors = getToneColors(rel.tone);
                  const markerStart =
                    rel.kind === 'composition'
                      ? `url(#uml-comp-${rel.tone})`
                      : rel.kind === 'aggregation'
                      ? `url(#uml-aggr-${rel.tone})`
                      : undefined;
                  const markerEnd = `url(#uml-arrow-${rel.tone})`;

                  return (
                    <path
                      key={rel.id}
                      d={rel.d}
                      className={`mf-edge-path ${isIncluded ? (isConnectedToSelected ? 'highlighted' : '') : 'dimmed'}`}
                      stroke={colors.text}
                      strokeDasharray={rel.kind === 'dependency' ? '6 4' : undefined}
                      markerStart={markerStart}
                      markerEnd={markerEnd}
                    />
                  );
                })}

                {/* ── CAPA 2: 12 CLASES UML DE 3 COMPARTIMENTOS ── */}
                {UML_CLASSES.map(cls => {
                  const colors = getToneColors(cls.tone);
                  const isSelected = selectedClassId === cls.id;
                  const isIncluded = activeDomain.classes.includes(cls.id);
                  const strokeColor = isSelected ? colors.text : colors.border;

                  const headerH = 44;
                  const attrStart = cls.y + headerH + 15;
                  const attrLineH = 16.5;
                  const dividerY = cls.y + headerH + 8 + cls.attributes.length * attrLineH + 6;
                  const methodStart = dividerY + 15.5;
                  const methodLineH = 15.5;

                  return (
                    <g
                      key={cls.id}
                      className={`mf-node-group ${isSelected ? 'selected' : ''} ${!isIncluded ? 'dimmed' : ''}`}
                      onClick={() => setSelectedClassId(cls.id)}
                      role="button"
                      tabIndex={0}
                      aria-label={`Clase UML ${cls.name} (${cls.stereotype})`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedClassId(cls.id);
                        }
                      }}
                    >
                      {/* Contenedor exterior de la clase */}
                      <rect
                        x={cls.x}
                        y={cls.y}
                        width={cls.w}
                        height={cls.h}
                        rx="8"
                        className="mf-node-rect"
                        fill="var(--surface-card)"
                        stroke={strokeColor}
                      />

                      {/* Compartimento 1: Cabecera con Estereotipo + Nombre de Clase */}
                      <rect
                        x={cls.x + 1}
                        y={cls.y + 1}
                        width={cls.w - 2}
                        height={headerH}
                        rx="7"
                        fill={colors.bg}
                      />
                      <line
                        x1={cls.x}
                        y1={cls.y + headerH}
                        x2={cls.x + cls.w}
                        y2={cls.y + headerH}
                        stroke={strokeColor}
                        strokeWidth="1.2"
                      />
                      <text
                        x={cls.x + cls.w / 2}
                        y={cls.y + 16}
                        textAnchor="middle"
                        className="mf-uml-stereo"
                        fill={colors.text}
                      >
                        {cls.stereotype}
                      </text>
                      <text
                        x={cls.x + cls.w / 2}
                        y={cls.y + 34}
                        textAnchor="middle"
                        className="mf-uml-classname"
                      >
                        {cls.name}
                      </text>
                      {isSelected && (
                        <circle cx={cls.x + cls.w - 13} cy={cls.y + 14} r="4.2" fill={colors.text} />
                      )}

                      {/* Compartimento 2: Atributos */}
                      {cls.attributes.map((attr, idx) => (
                        <text
                          key={idx}
                          x={cls.x + 10}
                          y={attrStart + idx * attrLineH}
                          className="mf-uml-member"
                        >
                          {attr}
                        </text>
                      ))}

                      {/* Divisor Atributos / Métodos */}
                      <line
                        x1={cls.x}
                        y1={dividerY}
                        x2={cls.x + cls.w}
                        y2={dividerY}
                        stroke="var(--border-subtle)"
                        strokeWidth="1.1"
                      />

                      {/* Compartimento 3: Métodos / Operaciones */}
                      {cls.methods.map((meth, idx) => (
                        <text
                          key={idx}
                          x={cls.x + 10}
                          y={methodStart + idx * methodLineH}
                          className="mf-uml-method"
                          fill={colors.text}
                        >
                          {meth}
                        </text>
                      ))}
                    </g>
                  );
                })}

                {/* ── CAPA 3: ETIQUETAS Y CARDINALIDADES UML ── */}
                {UML_RELATIONS.map(rel => {
                  const isIncluded = activeDomain.relations.includes(rel.id);
                  return (
                    <g key={`lbl-${rel.id}`} style={{ opacity: isIncluded ? 1 : 0.18, pointerEvents: 'none' }}>
                      {rel.label && (() => {
                        const pillW = Math.max(rel.label.text.length * 5.9 + 14, 34);
                        return (
                          <>
                            <rect
                              x={rel.label.x - pillW / 2}
                              y={rel.label.y - 9}
                              width={pillW}
                              height="17"
                              rx="5"
                              className="mf-edge-label-bg"
                            />
                            <text x={rel.label.x} y={rel.label.y + 3} textAnchor="middle" className="mf-edge-label">
                              {rel.label.text}
                            </text>
                          </>
                        );
                      })()}
                      {rel.multStart && (
                        <text x={rel.multStart.x} y={rel.multStart.y} textAnchor="middle" className="mf-uml-mult">
                          {rel.multStart.text}
                        </text>
                      )}
                      {rel.multEnd && (
                        <text x={rel.multEnd.x} y={rel.multEnd.y} textAnchor="middle" className="mf-uml-mult">
                          {rel.multEnd.text}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Leyenda técnica UML 2.5 */}
          <div className="mf-flow-legend">
            <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>Notación UML 2.5:</span>

            <span className="mf-legend-item">
              <svg width="34" height="14" viewBox="0 0 34 14" className="mf-legend-svg" aria-hidden="true">
                <polygon points="1,7 6,3 11,7 6,11" fill="var(--tone-info-text)" />
                <line x1="11" y1="7" x2="32" y2="7" stroke="var(--tone-info-text)" strokeWidth="1.6" />
              </svg>
              Composición (ciclo de vida propio)
            </span>

            <span className="mf-legend-item">
              <svg width="34" height="14" viewBox="0 0 34 14" className="mf-legend-svg" aria-hidden="true">
                <polygon points="1,7 6,3 11,7 6,11" fill="var(--surface-card)" stroke="var(--tone-violet-text)" strokeWidth="1.5" />
                <line x1="11" y1="7" x2="32" y2="7" stroke="var(--tone-violet-text)" strokeWidth="1.6" />
              </svg>
              Agregación (colección asociada)
            </span>

            <span className="mf-legend-item">
              <svg width="30" height="14" viewBox="0 0 30 14" className="mf-legend-svg" aria-hidden="true">
                <line x1="1" y1="7" x2="26" y2="7" stroke="var(--tone-success-text)" strokeWidth="1.6" />
                <path d="M 21 3 L 27 7 L 21 11" fill="none" stroke="var(--tone-success-text)" strokeWidth="1.6" />
              </svg>
              Asociación directa
            </span>

            <span className="mf-legend-item">
              <svg width="30" height="14" viewBox="0 0 30 14" className="mf-legend-svg" aria-hidden="true">
                <line x1="1" y1="7" x2="26" y2="7" stroke="var(--tone-danger-text)" strokeWidth="1.6" strokeDasharray="4 3" />
                <path d="M 21 3 L 27 7 L 21 11" fill="none" stroke="var(--tone-danger-text)" strokeWidth="1.6" />
              </svg>
              Dependencia / Auditoría
            </span>

            <span className="mf-legend-divider" aria-hidden="true" />
            <span className="mf-legend-item"><code>+</code> Público · <code>#</code> Protegido · <code>0..*</code> Multiplicidad</span>
          </div>
        </div>

        {/* INSPECTOR TÉCNICO DE LA CLASE SELECCIONADA */}
        <aside className="glass-panel mf-inspector" aria-live="polite">
          {(() => {
            const c = getToneColors(selectedClass.tone);
            return (
              <>
                <span
                  className="mf-inspector-badge"
                  style={{ background: c.bg, borderColor: c.border, color: c.text }}
                >
                  {selectedClass.stereotype}
                </span>

                <h3 className="mf-inspector-title" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }}>
                  {selectedClass.name}
                </h3>
                <p className="mf-inspector-summary">{selectedClass.responsibility}</p>

                <div className="mf-inspector-block">
                  <div className="mf-inspector-block-title">
                    <Database size={13} color={c.text} /> Persistencia en Cloud Firestore
                  </div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }}>
                    {selectedClass.collection}
                  </div>
                </div>

                <div className="mf-inspector-block">
                  <div className="mf-inspector-block-title">
                    <Code2 size={13} color={c.text} /> Archivos fuente principales
                  </div>
                  <div className="mf-inspector-chips">
                    {selectedClass.sourceFiles.map(f => (
                      <span key={f} className="mf-chip" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: '0.67rem' }}>
                        {f}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mf-inspector-block">
                  <div className="mf-inspector-block-title">
                    <GitCommitHorizontal size={13} color={c.text} /> Relaciones UML ({relatedEdges.length})
                  </div>
                  <ul className="mf-inspector-list">
                    {relatedEdges.map(r => (
                      <li key={r.id}>
                        <strong>{getClassNameById(r.from)}</strong> → <strong>{getClassNameById(r.to)}</strong>{' '}
                        <span style={{ color: 'var(--text-secondary)' }}>
                          ({r.kind}{r.label ? `: ${r.label.text}` : ''})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mf-inspector-block" style={{ background: c.bg, borderColor: c.border }}>
                  <div className="mf-inspector-block-title" style={{ color: c.text }}>
                    <ShieldCheck size={13} /> Reglas de integridad arquitectónica
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-primary)', lineHeight: 1.45 }}>
                    {selectedClass.integrityRules}
                  </div>
                </div>
              </>
            );
          })()}
        </aside>
      </div>

      {/* Tarjetas de filtro rápido por subdominio */}
      <div className="mf-variants-grid">
        {UML_DOMAINS.filter(d => d.id !== 'all').map(dom => (
          <button
            key={dom.id}
            type="button"
            className={`glass-panel mf-variant-card ${activeDomainId === dom.id ? 'active' : ''}`}
            style={{ textAlign: 'left', fontFamily: 'var(--font)' }}
            onClick={() => {
              setActiveDomainId(dom.id);
              setSelectedClassId(dom.classes[0]);
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <strong style={{ fontSize: '0.85rem', color: activeDomainId === dom.id ? 'var(--accent)' : 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Layers size={14} /> {dom.label}
              </strong>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                {dom.classes.length} clases
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              {dom.shortDesc}
            </p>
          </button>
        ))}
      </div>
    </>
  );
}
