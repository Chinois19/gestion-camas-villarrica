import { useState, useMemo } from 'react';
import {
  BookOpen, GitBranch, Printer, Search, Info, AlertTriangle,
  CheckCircle2, ShieldCheck, Layers, Users, FileText, Clock,
  BedDouble, ArrowRightLeft, HeartPulse, Sparkles, Lock,
  BarChart2, Settings, ChevronDown, ChevronUp, Stethoscope
} from 'lucide-react';
import './ManualAndFlowPanel.css';
import BpmnFlowTab from './BpmnFlowTab';
import ClassDiagramTab from './ClassDiagramTab';

/* ══════════════════════════════════════════════════════════════════
   DATOS DEL MANUAL DEL APLICATIVO (10 CAPÍTULOS COMPLETOS)
══════════════════════════════════════════════════════════════════ */
const MANUAL_CHAPTERS = [
  { id: 'cap-1',  num: '01', title: 'Visión General y Reglas DEIS',       keywords: 'arquitectura 125 camas deis no deis temas oscuro dia sesion inactividad 30 minutos' },
  { id: 'cap-2',  num: '02', title: 'Perfiles y Permisos de Acceso',       keywords: 'roles usuarios permisos superadmin administrador gestor gestora medico hodom aseo visor' },
  { id: 'cap-3',  num: '03', title: 'Solicitud de Cama (Interna y Pública)', keywords: 'solicitud formulario publico enlace cie10 diagnostico descriptivo nombre social rutina' },
  { id: 'cap-4',  num: '04', title: 'Lista de Espera y Acueste en Cama',   keywords: 'lista espera filtros urgencia drag drop asignar cama grd severidad discordancia' },
  { id: 'cap-5',  num: '05', title: 'Flujo SAIP y Pabellón / Recuperación', keywords: 'saip pabellon recuperacion piso 2 intermedio conserva cama bitacora anotaciones retorno' },
  { id: 'cap-6',  num: '06', title: 'Gestión de Caso, Traslados y Reversión', keywords: 'gestion caso editgrd procedimientos novedades traslado enroque revocar acueste revocar alta' },
  { id: 'cap-7',  num: '07', title: 'Alta Médica, Egresos, IC, HODOM y Aseo', keywords: 'alta medica egreso retroactivo pucon red privada domicilio hodom interconsulta aseo terminal' },
  { id: 'cap-8',  num: '08', title: 'Bloqueo y Desbloqueo de Camas',       keywords: 'bloqueo desbloqueo causal infraestructura rrhh aislamiento integridad' },
  { id: 'cap-9',  num: '09', title: 'Estadísticas, Reportes y Exportación', keywords: 'insights saturacion mapa calor entrega turnos 14 columnas mqi traslados altas general excel imprimir' },
  { id: 'cap-10', num: '10', title: 'Administración, Seguridad y FAQ',     keywords: 'usuarios crear editar rol administrador clave contraseña infraestructura preguntas frecuentes faq' }
];

const ROLES_MATRIX = [
  {
    key: 'superadmin',
    name: 'Super Administrador / Administrador',
    dashboard: 'Control total (solicitudes, acueste, edición clínica/GRD, traslados, altas, revocaciones, bloqueos)',
    pending: 'IC, Aseo, HODOM (incl. eliminar) y SAIP/Pabellón (Variantes A y B)',
    stats: 'Todos los informes + Exportación + Edición/Eliminación de Altas y Bloqueos',
    admin: 'Gestión de Usuarios/Roles, Infraestructura (tope 125 DEIS) y Diagrama de Clases UML'
  },
  {
    key: 'gestor_camas',
    name: 'Gestor de Camas',
    dashboard: 'Operación clínica plena (solicitudes, acueste, GRD, evoluciones, traslados, altas, revocaciones, bloqueos)',
    pending: 'IC, Aseo, HODOM (confirmación) y SAIP/Pabellón (Variantes A y B)',
    stats: 'Todos los informes + Exportación + Regularización de Camas Bloqueadas (sin editar/eliminar Altas)',
    admin: 'Sin acceso a Usuarios, Infraestructura ni Diagrama UML'
  },
  {
    key: 'gestora_servicio',
    name: 'Gestora de Servicio Clínico',
    dashboard: 'Visualización completa (1er y 2do layout) + Dar Alta Médica (incl. retroactiva) y SAIP/Pabellón Variante B',
    pending: 'SAIP/Pabellón (Variante B, retorno y bitácora), Confirmar HODOM; lectura en IC y Aseo',
    stats: 'Lectura y exportación de todos los informes (sin edición histórica)',
    admin: 'Sin edición de ficha/GRD/evoluciones, traslados, bloqueos ni administración'
  },
  {
    key: 'medico_general',
    name: 'Médico',
    dashboard: 'Visualización universal (1er y 2do layout + Lista de Espera) + Solicitar IC',
    pending: 'Resolver Interconsultas (Visor de IC); lectura en Aseo, HODOM y SAIP/Pabellón',
    stats: 'Dashboard Insights, Estado General y Resumen SAIP/Pabellón (sin bases de datos administrativas)',
    admin: 'Sin mover camas, dar de alta, editar ficha/GRD ni administración'
  },
  {
    key: 'medico_hodom',
    name: 'Médico HODOM',
    dashboard: 'Visualización universal (1er y 2do layout + Lista de Espera) + Solicitar IC',
    pending: 'Resolver Interconsultas (Visor de IC); lectura en Aseo, HODOM y SAIP/Pabellón',
    stats: 'Dashboard Insights, Estado General y Resumen SAIP/Pabellón (sin bases de datos administrativas)',
    admin: 'Sin mover camas, dar de alta, editar ficha/GRD ni administración'
  },
  {
    key: 'personal_aseo',
    name: 'Personal de Aseo',
    dashboard: 'Solo 1er layout básico + Precauciones IAAS (sin ficha, sin Dx/GRD, sin Lista de Espera) + Finalizar Aseo y Confirmar HODOM',
    pending: 'Aseo Terminal (finalizar), HODOM (confirmar ingreso) y lectura básica en SAIP/Pabellón',
    stats: 'Solo Resumen SAIP/Pabellón (sin diagnósticos ni notas clínicas)',
    admin: 'Sin acceso a ficha clínica, reportes clínicos ni administración'
  },
  {
    key: 'visor',
    name: 'Visor (Administrativo — Solo Lectura)',
    dashboard: 'Solo lectura de hospitalizados con datos mínimos (Nombre, RUT, Sala/Cama, Ingreso, Días); sin Lista de Espera ni ficha',
    pending: 'Solo lectura en Aseo y HODOM (sin botones operativos)',
    stats: 'Insights, Estado General, Bloqueos, Traslados, Altas y SAIP en vista administrativa (oculta datos clínicos sensibles en pantalla y Excel)',
    admin: '0 acciones de modificación; sin Turnos, MQI, Base General ni administración'
  }
];

const FAQ_ITEMS = [
  {
    q: '¿Por qué un paciente hospitalizado puede aparecer al mismo tiempo en su cama DEIS y en SAIP / Pabellón?',
    a: 'Es el comportamiento clínico esperado (Variante B). Cuando una puérpera baja a sala de partos o un paciente hospitalizado entra a pabellón/recuperación, su cama DEIS sigue reservada y sus días de estadía continúan sin interrupción. Como SAIP y Pabellón/Recuperación son unidades No DEIS, el establecimiento jamás supera ni duplica el conteo oficial de 125 camas DEIS.'
  },
  {
    q: '¿Se detiene el tiempo de espera de Urgencia si derivo un paciente en espera hacia SAIP o Pabellón?',
    a: 'No. La marca original requestedAt se conserva intacta. El paciente sigue visible en la Lista de Espera oficial con una insignia que indica su ubicación física temporal y puede filtrarse desde las pestañas SAIP o Pabellón.'
  },
  {
    q: '¿Cómo agrego una anotación clínica en SAIP/Pabellón sin mover ni dar de alta al paciente?',
    a: 'Al abrir "Mov. / Egreso" (en Lista de Espera) o "Mov. / Alta" (en Cama DEIS), escriba el texto en la "Bitácora de Anotaciones y Gestiones" y pulse "Agregar" (o presione Enter). La anotación se guarda inmediatamente en Firebase con su usuario y hora; luego puede pulsar "Guardar Anotación y Cerrar" o "Cerrar" sin seleccionar ningún movimiento.'
  },
  {
    q: '¿Qué pasa si doy de alta o revoco un acueste por error?',
    a: 'En camas en Aseo o recién Disponibles (y Pend. HODOM), los Gestores y Administradores disponen del botón "Revocar Alta", que devuelve al paciente a su cama y marca el alta como revertida. Para revertir un acueste reciente hacia Lista de Espera, utilice el botón "Revocar Acueste" en la tarjeta de la cama.'
  },
  {
    q: '¿Por qué en la Base de Datos MQI no aparecen pacientes de UCI, UTI o Ginecología?',
    a: 'Por definición normativa del reporte de monitoreo MQI del establecimiento, el informe filtra exclusivamente pacientes egresados desde Cuidados Básicos, Cuidados Medios, Infantil/Pediatría y Neonatología, excluyendo UPC (UCI/UTI) y Ginecología/Puerperio.'
  },
  {
    q: '¿Cómo funciona el cambio de tema entre Clínico Nocturno y Clínico Día?',
    a: 'El sistema inicia siempre en Clínico Nocturno (modo oscuro) por defecto para todos los perfiles. Si un funcionario prefiere trabajar en Clínico Día, puede cambiarlo desde el ícono de paleta en la barra superior; su preferencia queda guardada aislada para su propio usuario y no afecta a otros perfiles que inicien sesión en el mismo computador.'
  }
];


/* ══════════════════════════════════════════════════════════════════
   COMPONENTE PRINCIPAL
══════════════════════════════════════════════════════════════════ */
export default function ManualAndFlowPanel({ currentUser }) {
  const [activeTab, setActiveTab] = useState('flowchart'); // 'flowchart' | 'manual' | 'class_diagram'

  // Estado del Manual
  const [manualSearch, setManualSearch] = useState('');
  const [activeChapter, setActiveChapter] = useState('cap-1');
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

  const normalizedSearch = manualSearch.trim().toLowerCase();
  const visibleChapters = useMemo(() => {
    if (!normalizedSearch) return MANUAL_CHAPTERS;
    return MANUAL_CHAPTERS.filter(c =>
      c.title.toLowerCase().includes(normalizedSearch) ||
      c.keywords.toLowerCase().includes(normalizedSearch)
    );
  }, [normalizedSearch]);

  const isChapterVisible = (id) => visibleChapters.some(c => c.id === id);

  const scrollToChapter = (id) => {
    setActiveChapter(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const currentRoleNorm = currentUser?.role === 'administrador' || currentUser?.role === 'admin'
    ? 'superadmin'
    : (currentUser?.role || '');
  const isAdminRole = currentRoleNorm === 'superadmin';
  const effectiveTab = (!isAdminRole && activeTab === 'class_diagram') ? 'flowchart' : activeTab;

  return (
    <div className="mf-container">

      {/* CABECERA EDITORIAL INSTITUCIONAL */}
      <div className="glass-panel mf-header">
        <div className="mf-header-brand">
          <div className="mf-header-icon">
            {effectiveTab === 'flowchart' ? <GitBranch size={24} /> : effectiveTab === 'class_diagram' ? <Layers size={24} /> : <BookOpen size={24} />}
          </div>
          <div>
            <h2 className="mf-header-title">
              Centro de Protocolos y Manual Operativo
            </h2>
            <p className="mf-header-subtitle">
              Hospital de Villarrica · Proceso oficial de acueste, flujos intermedios SAIP / Pabellón-Recuperación y guía paso a paso del aplicativo
            </p>
          </div>
        </div>

        <div className="mf-header-controls">
          <div className="mf-tab-strip" role="tablist" aria-label="Secciones de documentación">
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === 'flowchart'}
              className={`mf-tab-btn ${effectiveTab === 'flowchart' ? 'active' : ''}`}
              onClick={() => setActiveTab('flowchart')}
            >
              <GitBranch size={15} />
              Flujograma de Acueste
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === 'manual'}
              className={`mf-tab-btn ${effectiveTab === 'manual' ? 'active' : ''}`}
              onClick={() => setActiveTab('manual')}
            >
              <BookOpen size={15} />
              Manual del Aplicativo
            </button>
            {isAdminRole && (
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'class_diagram'}
                className={`mf-tab-btn ${effectiveTab === 'class_diagram' ? 'active' : ''}`}
                onClick={() => setActiveTab('class_diagram')}
                title="Exclusivo para rol Administrador"
              >
                <Layers size={15} />
                Diagrama de Clases
                <Lock size={12} style={{ opacity: 0.78 }} />
              </button>
            )}
          </div>

          <button
            type="button"
            className="glass-button"
            onClick={() => window.print()}
            title="Imprimir o guardar en PDF"
          >
            <Printer size={15} />
            Imprimir / PDF
          </button>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════
          PESTAÑA 1: FLUJOGRAMA HÍBRIDO BPMN (6 FASES × 5 CARRILES)
      ════════════════════════════════════════════════════════════ */}
      {effectiveTab === 'flowchart' && <BpmnFlowTab />}

      {/* ════════════════════════════════════════════════════════════
          PESTAÑA 2: MANUAL COMPLETO DEL APLICATIVO (PASO A PASO)
      ════════════════════════════════════════════════════════════ */}
      {effectiveTab === 'manual' && (
        <div className="mf-manual-layout">
          {/* Índice lateral fijo + buscador */}
          <aside className="glass-panel mf-toc-sidebar">
            <h3 className="mf-toc-title">
              <BookOpen size={15} color="var(--accent)" />
              Índice del Manual ({visibleChapters.length}/10)
            </h3>

            <div className="search-container" style={{ margin: 0, width: '100%' }}>
              <Search size={14} color="var(--text-secondary)" />
              <input
                type="text"
                className="search-input"
                placeholder="Buscar módulo o proceso..."
                aria-label="Buscar en el manual"
                value={manualSearch}
                onChange={e => setManualSearch(e.target.value)}
              />
            </div>

            {currentUser?.roleName && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: '9px',
                  background: 'var(--tone-info-bg)',
                  border: '1px solid var(--tone-info-border)',
                  fontSize: '0.73rem',
                  color: 'var(--text-primary)'
                }}
              >
                <span style={{ color: 'var(--tone-info-text)', fontWeight: 700 }}>Tu perfil actual:</span>{' '}
                <strong>{currentUser.roleName}</strong>
              </div>
            )}

            <nav className="mf-toc-list" aria-label="Capítulos del manual">
              {visibleChapters.map(ch => (
                <button
                  key={ch.id}
                  type="button"
                  className={`mf-toc-btn ${activeChapter === ch.id ? 'active' : ''}`}
                  onClick={() => scrollToChapter(ch.id)}
                >
                  <span className="mf-toc-num">{ch.num}</span>
                  <span>{ch.title}</span>
                </button>
              ))}
              {visibleChapters.length === 0 && (
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', padding: '8px' }}>
                  Sin coincidencias para &ldquo;{manualSearch}&rdquo;.
                </div>
              )}
            </nav>
          </aside>

          {/* Cuerpo detallado del manual */}
          <div className="mf-manual-body">

            {/* CAPÍTULO 01 */}
            {isChapterVisible('cap-1') && (
              <section id="cap-1" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-info-bg)', borderColor: 'var(--tone-info-border)', color: 'var(--tone-info-text)' }}>
                    <ShieldCheck size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">01. Visión General, Arquitectura DEIS y Reglas de Oro</h3>
                    <p className="mf-chapter-lead">
                      Principios operativos que resguardan la integridad clínica, el tope normativo de camas y la seguridad de sesión del Hospital de Villarrica.
                    </p>
                  </div>
                </div>

                <div className="mf-two-col">
                  <div className="mf-subcard">
                    <h4><BedDouble size={15} color="var(--accent)" /> Dotación Estricta de 125 Camas DEIS</h4>
                    <p>
                      El aplicativo opera sobre la dotación oficial fija de <strong>125 camas DEIS</strong> distribuidas en Piso 2, Piso 3 y Piso 4. Ningún flujo intermedio (SAIP ni Pabellón/Recuperación) suma camas ni altera la ocupación oficial, entregas de turno o indicadores MQI.
                    </p>
                  </div>
                  <div className="mf-subcard">
                    <h4><Clock size={15} color="var(--tone-warning-text)" /> Seguridad y Cierre por Inactividad</h4>
                    <p>
                      Cada sesión se autentica con credenciales personales en Firebase Auth. Tras <strong>30 minutos de inactividad</strong>, aparece un aviso previo antes de cerrar automáticamente la sesión para resguardar la confidencialidad clínica en estaciones compartidas.
                    </p>
                  </div>
                  <div className="mf-subcard">
                    <h4><Layers size={15} color="var(--tone-violet-text)" /> Dos Temas Oficiales Calibrados</h4>
                    <p>
                      El sistema inicia siempre por defecto en <strong>Clínico Nocturno</strong> (modo oscuro de baja fatiga visual). Cada usuario puede cambiar opcionalmente a <strong>Clínico Día</strong> desde el botón de paleta en la barra superior; la preferencia se guarda aislada solo para su perfil.
                    </p>
                  </div>
                  <div className="mf-subcard">
                    <h4><CheckCircle2 size={15} color="var(--tone-success-text)" /> Sincronización en Tiempo Real</h4>
                    <p>
                      Los cambios en camas, lista de espera y cupos Piso 2 se replican al instante en todas las pantallas conectadas, evitando asignaciones duplicadas entre turnos y servicios.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* CAPÍTULO 02 */}
            {isChapterVisible('cap-2') && (
              <section id="cap-2" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-violet-bg)', borderColor: 'var(--tone-violet-border)', color: 'var(--tone-violet-text)' }}>
                    <Users size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">02. Matriz de Perfiles y Permisos de Acceso</h3>
                    <p className="mf-chapter-lead">
                      Cada funcionario visualiza únicamente las herramientas acordes a su función clínica o administrativa. La fila resaltada corresponde a su perfil actual.
                    </p>
                  </div>
                </div>

                <div className="mf-table-wrap">
                  <table className="mf-table">
                    <thead>
                      <tr>
                        <th>Perfil / Rol</th>
                        <th>Gestión de Camas</th>
                        <th>Procesos Pendientes</th>
                        <th>Estadísticas e Informes</th>
                        <th>Administración</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ROLES_MATRIX.map(r => (
                        <tr key={r.key} className={currentRoleNorm === r.key ? 'mf-row-current-role' : ''}>
                          <td>
                            <strong>{r.name}</strong>
                            {currentRoleNorm === r.key && (
                              <div style={{ fontSize: '0.68rem', color: 'var(--accent)', fontWeight: 700, marginTop: '2px' }}>
                                ● Tu perfil activo
                              </div>
                            )}
                          </td>
                          <td>{r.dashboard}</td>
                          <td>{r.pending}</td>
                          <td>{r.stats}</td>
                          <td>{r.admin}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* CAPÍTULO 03 */}
            {isChapterVisible('cap-3') && (
              <section id="cap-3" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-info-bg)', borderColor: 'var(--tone-info-border)', color: 'var(--tone-info-text)' }}>
                    <FileText size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">03. Solicitud de Cama (Interna y Enlace Público)</h3>
                    <p className="mf-chapter-lead">
                      Cómo ingresar nuevas solicitudes de hospitalización desde el aplicativo interno o compartiendo el enlace seguro para servicios clínicos externos.
                    </p>
                  </div>
                </div>

                <div className="mf-steps">
                  <div className="mf-step-item">
                    <div className="mf-step-num">1</div>
                    <div className="mf-step-content">
                      <h4>Abrir el formulario o copiar enlace público</h4>
                      <p>Ingrese en la barra superior a <strong>Solicitud de Cama</strong>. Si requiere que un médico desde Urgencia u otro box ingrese una solicitud sin tener sesión interna, utilice el botón <strong>Copiar Enlace Público</strong> (ruta <code>/solicitud</code>).</p>
                    </div>
                  </div>
                  <div className="mf-step-item">
                    <div className="mf-step-num">2</div>
                    <div className="mf-step-content">
                      <h4>Completar Bloque 1 — Datos del Paciente</h4>
                      <p>Ingrese Nombre Completo, RUT, Fecha de Nacimiento (el sistema calcula automáticamente años, meses y días), Sexo, Previsión, Comuna y, cuando corresponda, <strong>Nombre Social</strong> para visibilizarlo en la tarjeta y entrega de turno.</p>
                    </div>
                  </div>
                  <div className="mf-step-item">
                    <div className="mf-step-num">3</div>
                    <div className="mf-step-content">
                      <h4>Completar Bloque 2 — Diagnóstico Clínico</h4>
                      <p>Registre el <strong>Diagnóstico Principal Descriptivo (texto libre)</strong> —campo clave que utilizan los equipos de enfermería en el Excel de Entrega de Turnos— y seleccione uno o más códigos en el buscador <strong>CIE-10</strong>.</p>
                    </div>
                  </div>
                  <div className="mf-step-item">
                    <div className="mf-step-num">4</div>
                    <div className="mf-step-content">
                      <h4>Completar Bloques 3 y 4 — Derivación y Requerimientos</h4>
                      <p>Defina Servicio Solicitante, <strong>Destino / Unidad Requerida</strong> (Cuidados Básicos, Medios, UTI, UCI, GINE/PUERPERIO, Infantil, Neonatología), Especialidad Tratante (hasta 2), Precauciones/Aislamiento y marcas clínicas (HODOM, TRR Diálisis, Traslado HFC/UGCC). Al pulsar <strong>Enviar Solicitud Segura</strong>, el paciente ingresa de inmediato a la Lista de Espera oficial.</p>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* CAPÍTULO 04 */}
            {isChapterVisible('cap-4') && (
              <section id="cap-4" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-success-bg)', borderColor: 'var(--tone-success-border)', color: 'var(--tone-success-text)' }}>
                    <BedDouble size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">04. Lista de Espera, Filtros Inteligentes y Acueste en Cama DEIS</h3>
                    <p className="mf-chapter-lead">
                      Priorización visual de la demanda pendiente y procedimiento seguro de asignación a una cama disponible.
                    </p>
                  </div>
                </div>

                <div className="mf-steps">
                  <div className="mf-step-item">
                    <div className="mf-step-num">1</div>
                    <div className="mf-step-content">
                      <h4>Filtrar pacientes en espera rápidamente</h4>
                      <p>En el panel derecho utilice las pestañas de ubicación (<strong>Todos · Urgencia · SAIP · Pabellón</strong>), los indicadores de espera (<strong>&gt;12h rojo · 4–12h ámbar · &lt;4h verde</strong>), los chips de <strong>Cama Requerida</strong> y el acordeón de <em>Servicio y Especialidad</em>.</p>
                    </div>
                  </div>
                  <div className="mf-step-item">
                    <div className="mf-step-num">2</div>
                    <div className="mf-step-content">
                      <h4>Asignar a una cama disponible (2 modalidades)</h4>
                      <p><strong>Opción A (Clic):</strong> haga clic sobre la tarjeta del paciente en espera —las camas disponibles se resaltarán en el tablero— y luego haga clic en la cama deseada. <strong>Opción B (Arrastrar):</strong> arrastre la tarjeta directamente sobre la cama DEIS disponible. También puede acostar desde el botón <strong>Mov. / Egreso → Acueste en Cama DEIS</strong> o desde el tablero de Piso 2.</p>
                    </div>
                  </div>
                  <div className="mf-step-item">
                    <div className="mf-step-num">3</div>
                    <div className="mf-step-content">
                      <h4>Confirmar en el Formulario de Asignación (GRD)</h4>
                      <p>Verifique si existe aviso de discordancia de tipo de cama, ajuste fecha/hora de ingreso si corresponde, seleccione opcionalmente el <strong>Grupo Diagnóstico (GRD)</strong> y nivel de severidad (Menor, Moderada, Mayor) para proyectar los días de estadía y confirme el acueste.</p>
                    </div>
                  </div>
                </div>

                <div className="mf-callout success">
                  <CheckCircle2 size={16} color="var(--tone-success-text)" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong>Trazabilidad automática al acostar:</strong> si el paciente estaba esperando físicamente en SAIP o Pabellón/Recuperación, al confirmar el acueste el sistema libera automáticamente su cupo en Piso 2 y transfiere todo su historial de movimientos y bitácora a la ficha de <em>Gestión de Caso</em> de la cama asignada.
                  </div>
                </div>
              </section>
            )}

            {/* CAPÍTULO 05 */}
            {isChapterVisible('cap-5') && (
              <section id="cap-5" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-violet-bg)', borderColor: 'var(--tone-violet-border)', color: 'var(--tone-violet-text)' }}>
                    <ArrowRightLeft size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">05. Flujo Intermedio Piso 2 — SAIP y Pabellón / Recuperación (No DEIS)</h3>
                    <p className="mf-chapter-lead">
                      Operación detallada de los 8 cupos No DEIS de Piso 2 (4 SAIP + 4 Pabellón/Recuperación) en sus dos variantes clínicas oficiales.
                    </p>
                  </div>
                </div>

                <div className="mf-two-col">
                  <div className="mf-subcard" style={{ borderColor: 'var(--tone-violet-border)' }}>
                    <h4 style={{ color: 'var(--tone-violet-text)' }}>Variante A · Desde Lista de Espera (Sin cama DEIS)</h4>
                    <ul>
                      <li><strong>Cuándo usarla:</strong> paciente en espera de cama que ingresa a sala de partos (SAIP) o debe operarse (Pabellón/Recuperación) sin tener cama DEIS asignada aún.</li>
                      <li><strong>Cómo hacerlo:</strong> tarjeta en Lista de Espera → <strong>Mov. / Egreso</strong> → <strong>Sección 2 (Movimientos)</strong> → elegir SAIP o Pabellón → seleccionar un cupo disponible en la cuadrícula → Guardar.</li>
                      <li><strong>Efecto:</strong> mantiene su reloj oficial de espera DEIS intacto, muestra la insignia en Lista de Espera y aparece en el tablero Piso 2.</li>
                      <li><strong>Salidas disponibles:</strong> Retorno a Espera en Urgencia, Acueste en Cama DEIS, Cambio de Unidad Intermedia (solo libres) o Egreso de Lista de Espera.</li>
                    </ul>
                  </div>

                  <div className="mf-subcard" style={{ borderColor: 'var(--tone-orange-border)' }}>
                    <h4 style={{ color: 'var(--tone-orange-text)' }}>Variante B · Desde Cama DEIS en Acueste (Conserva Cama)</h4>
                    <ul>
                      <li><strong>Cuándo usarla:</strong> paciente ya hospitalizado (ej. puérpera que va 12 horas a SAIP o paciente hospitalizado que baja a Pabellón/Recuperación) y luego regresa a su cama.</li>
                      <li><strong>Cómo hacerlo:</strong> tarjeta de Cama DEIS → <strong>Mov. / Alta</strong> → <strong>Sección 2 (Movimientos)</strong> → elegir SAIP o Pabellón → seleccionar cupo libre → Guardar.</li>
                      <li><strong>Efecto:</strong> el paciente aparece simultáneamente en su cama DEIS (conservando días de estada, GRD y gestiones) y en el cupo de Piso 2 marcado con <em>Conserva Cama DEIS: Hab X — Cama Y</em>.</li>
                      <li><strong>Salidas disponibles:</strong> Retorno a Cama DEIS (libera cupo Piso 2), Cambio de Unidad Intermedia o Alta Médica directa (libera cama DEIS a aseo + cupo Piso 2).</li>
                    </ul>
                  </div>
                </div>

                <div className="mf-callout violet">
                  <Info size={16} color="var(--tone-violet-text)" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong>Bitácora acumulativa sin obligación de mover:</strong> tanto desde <em>Mov. / Egreso</em>, <em>Mov. / Alta</em> como desde el tablero <em>Procesos Pendientes → SAIP / Pabellón-Rec.</em>, puede registrar cuantas anotaciones clínicas necesite (quedan firmadas con usuario, rol, fecha y hora). Cada movimiento y salida se archiva en la partición mensual <code>postDischargeHistory_YYYY-MM</code> consultable en <strong>Estadísticas → Resumen SAIP / Pabellón-Rec. (No DEIS)</strong>.
                  </div>
                </div>
              </section>
            )}

            {/* CAPÍTULO 06 */}
            {isChapterVisible('cap-6') && (
              <section id="cap-6" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-info-bg)', borderColor: 'var(--tone-info-border)', color: 'var(--tone-info-text)' }}>
                    <Stethoscope size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">06. Gestión de Caso Hospitalizado, Traslados y Reversiones</h3>
                    <p className="mf-chapter-lead">
                      Cómo actualizar la evolución clínica diaria, ejecutar traslados internos o revertir errores de acueste y alta.
                    </p>
                  </div>
                </div>

                <div className="mf-steps">
                  <div className="mf-step-item">
                    <div className="mf-step-num">1</div>
                    <div className="mf-step-content">
                      <h4>Abrir Gestión de Caso (doble clic en la cama o clic en el lápiz)</h4>
                      <p>Permite editar nombre, RUT, fecha de nacimiento, fecha/hora de ingreso, <strong>Diagnóstico Principal Descriptivo</strong>, hasta 5 códigos CIE-10, GRD/Severidad, Especialidad Tratante y Precauciones/Aislamiento.</p>
                    </div>
                  </div>
                  <div className="mf-step-item">
                    <div className="mf-step-num">2</div>
                    <div className="mf-step-content">
                      <h4>Registrar Procedimientos, Novedades y revisar Trazabilidad Intermedia</h4>
                      <p>En la columna derecha registre novedades o procedimientos con firma automática de usuario y hora (puede editar o eliminar sus propios registros). Justo debajo se visualiza la tarjeta <strong>Trazabilidad de Movimientos Intermedios y Evolución del Caso</strong> con todos los tramos en curso o cerrados en SAIP/Pabellón y su bitácora.</p>
                    </div>
                  </div>
                  <div className="mf-step-item">
                    <div className="mf-step-num">3</div>
                    <div className="mf-step-content">
                      <h4>Ejecutar Traslado a Cama Libre o Enroque</h4>
                      <p>Dentro de <em>Gestión de Caso</em> seleccione la cama destino. Si está <strong>Disponible</strong>, el paciente se traslada y la cama de origen pasa a <em>En Aseo</em>. Si está <strong>Ocupada</strong>, se ejecuta un <strong>Enroque</strong> intercambiando ambos pacientes con sus fichas íntegras. Todos los traslados quedan en <em>Base de Datos de Traslados</em>.</p>
                    </div>
                  </div>
                  <div className="mf-step-item">
                    <div className="mf-step-num">4</div>
                    <div className="mf-step-content">
                      <h4>Revocar Acueste o Revocar Alta (solo Gestores y Administradores)</h4>
                      <p><strong>Revocar Acueste:</strong> libera la cama y devuelve el caso a Lista de Espera. <strong>Revocar Alta:</strong> disponible en camas en Aseo, Disponibles o Pend. HODOM para recuperar al último paciente egresado y marcar el alta previa como revertida.</p>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* CAPÍTULO 07 */}
            {isChapterVisible('cap-7') && (
              <section id="cap-7" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-warning-bg)', borderColor: 'var(--tone-warning-border)', color: 'var(--tone-warning-text)' }}>
                    <HeartPulse size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">07. Alta Médica, Egresos y Procesos Pendientes (IC, HODOM y Aseo)</h3>
                    <p className="mf-chapter-lead">
                      Cierre formal del episodio clínico y seguimiento coordinado de interconsultas, hospitalización domiciliaria y limpieza terminal.
                    </p>
                  </div>
                </div>

                <div className="mf-two-col">
                  <div className="mf-subcard">
                    <h4>🚪 Destinos Oficiales de Alta / Egreso</h4>
                    <ul>
                      <li><strong>Domicilio</strong></li>
                      <li><strong>Hospitalización domiciliaria (HODOM)</strong> — despliega formulario obligatorio de criterios y dirección.</li>
                      <li><strong>Otro establecimiento</strong> — listado red Araucanía Sur, categoría <strong>Hospital de Pucón</strong> y opción <em>Especifique el establecimiento</em>.</li>
                      <li><strong>Red Privada</strong> (con campo para nombre de clínica/centro).</li>
                      <li><strong>Alta administrativa · Fuga · Fallecido</strong>.</li>
                    </ul>
                  </div>
                  <div className="mf-subcard">
                    <h4><Sparkles size={15} color="var(--tone-warning-text)" /> Flujo de Procesos Pendientes</h4>
                    <ul>
                      <li><strong>Visor de IC:</strong> muestra las interconsultas pendientes con prioridad, resumen clínico y botón para registrar respuesta/cierre.</li>
                      <li><strong>HODOM:</strong> lista pacientes pendientes de ingreso domiciliario; al confirmar ingreso, libera automáticamente la cama DEIS a Aseo.</li>
                      <li><strong>Aseo Terminal:</strong> muestra todas las camas en limpieza con cronómetro; pulsar <em>Finalizar Aseo</em> habilita la cama como Disponible.</li>
                    </ul>
                  </div>
                </div>
              </section>
            )}

            {/* CAPÍTULO 08 */}
            {isChapterVisible('cap-8') && (
              <section id="cap-8" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-danger-bg)', borderColor: 'var(--tone-danger-border)', color: 'var(--tone-danger-text)' }}>
                    <Lock size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">08. Bloqueo y Desbloqueo de Camas</h3>
                    <p className="mf-chapter-lead">
                      Inhabilitación controlada de camas disponibles con respaldo auditable para gestión de capacidad real.
                    </p>
                  </div>
                </div>

                <div className="mf-steps">
                  <div className="mf-step-item">
                    <div className="mf-step-num">1</div>
                    <div className="mf-step-content">
                      <h4>Bloquear una cama disponible</h4>
                      <p>En cualquier cama en estado <strong>Disponible</strong>, haga clic en <strong>Bloqueo de cama</strong>, seleccione la causal normativa (Infraestructura, Falta de RRHH, Aislamiento, Mantención, etc.) y añada observaciones. La cama se descuenta de la oferta disponible y se abre un registro en <code>blockLogs</code>.</p>
                    </div>
                  </div>
                  <div className="mf-step-item">
                    <div className="mf-step-num">2</div>
                    <div className="mf-step-content">
                      <h4>Desbloquear y auditar integridad</h4>
                      <p>Al pulsar <strong>Desbloquear cama</strong>, se registra la fecha/hora de término del bloqueo y la cama vuelve a estar disponible. Adicionalmente, la vista <em>Base de Datos Entrega Turnos</em> valida automáticamente que no existan bloqueos huérfanos abiertos para camas ya disponibles.</p>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* CAPÍTULO 09 */}
            {isChapterVisible('cap-9') && (
              <section id="cap-9" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-info-bg)', borderColor: 'var(--tone-info-border)', color: 'var(--tone-info-text)' }}>
                    <BarChart2 size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">09. Estadísticas, Informes y Exportaciones Excel / Impresión</h3>
                    <p className="mf-chapter-lead">
                      Todos los perfiles clínicos e institucionales pueden consultar y exportar las bases de datos. Los reportes históricos optimizan lecturas consultando únicamente el periodo seleccionado.
                    </p>
                  </div>
                </div>

                <div className="mf-table-wrap">
                  <table className="mf-table">
                    <thead>
                      <tr>
                        <th>Informe (Menú Estadísticas)</th>
                        <th>Propósito y Contenido Principal</th>
                        <th>Exportación / Regla Especial</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>Dashboard Insights</strong></td>
                        <td>Semáforo de Saturación (0–100 pts: Normal / Amarilla / Naranja / Estado Negro), Mismatch Oferta vs Demanda, Trazabilidad de Tiempos, Auditoría Operativa y Mapa de Calor horario.</td>
                        <td>Exportar CSV y modal explicativo de ponderación del índice.</td>
                      </tr>
                      <tr>
                        <td><strong>Estado General de Camas</strong></td>
                        <td>Mapa sinóptico compacto de las 125 camas por piso y habitación (Disponibles, Ocupadas, Aseo, Bloqueadas).</td>
                        <td>Lectura rápida de estado global del hospital.</td>
                      </tr>
                      <tr>
                        <td><strong>Base de Datos Entrega Turnos</strong></td>
                        <td>Nómina completa de pacientes actualmente acostados (14 columnas, incluyendo <strong>Diagnóstico Principal Descriptivo</strong> y panel desplegable de actualizaciones/notas).</td>
                        <td>Excel (.xlsx) + Impresión horizontal optimizada a 14 columnas.</td>
                      </tr>
                      <tr>
                        <td><strong>Base de Datos de Traslados</strong></td>
                        <td>Registro de traslados internos con servicio/cama origen, destino, estada pre-traslado y KPIs de corredores frecuentes.</td>
                        <td>Filtros por periodo, origen y destino + Excel (.xlsx).</td>
                      </tr>
                      <tr>
                        <td><strong>Base de Datos de Altas</strong></td>
                        <td>Historial definitivo de egresos desde cama DEIS y altas previas a asignación de cama desde Lista de Espera.</td>
                        <td>Filtro Desde–Hasta, botón rápido <em>Hoy</em>, edición/revocación (admin) + Excel.</td>
                      </tr>
                      <tr>
                        <td><strong>Base de Datos MQI</strong></td>
                        <td>Monitoreo de egresos con <strong>ID Paciente</strong> correlativo único, Sala/Cama al alta, Fecha de ingreso, Precauciones, Especialidad, Servicio y Destino al alta.</td>
                        <td><strong>Excluye UPC y Ginecología</strong> por definición. Consulta solo el periodo elegido + Excel.</td>
                      </tr>
                      <tr>
                        <td><strong>Base de Datos General</strong></td>
                        <td>Consolidado integral que cruza pacientes hospitalizados, egresados, trasladados y en lista de espera en una sola vista.</td>
                        <td>Búsqueda transversal + Exportación Excel (.xlsx).</td>
                      </tr>
                      <tr>
                        <td><strong>Informe de Camas Bloqueadas</strong></td>
                        <td>Matriz de días-cama perdidos por causal de bloqueo, filtro de fechas, corte censal y registro de bloqueos retroactivos.</td>
                        <td>Disponible para Gestores, Visor y Admin + Excel.</td>
                      </tr>
                      <tr>
                        <td><strong>Resumen SAIP / Pabellón-Rec. (No DEIS)</strong></td>
                        <td>Pacientes presentes en tiempo real en Piso 2 e historial mensual de permanencias, diferenciando <em>En Acueste DEIS</em> vs <em>Lista de Espera</em>.</td>
                        <td>Consulta particionada por mes (lectura optimizada) + Excel con 2 hojas.</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* CAPÍTULO 10 */}
            {isChapterVisible('cap-10') && (
              <section id="cap-10" className="glass-panel mf-chapter-card">
                <div className="mf-chapter-head">
                  <div className="mf-chapter-icon" style={{ background: 'var(--tone-success-bg)', borderColor: 'var(--tone-success-border)', color: 'var(--tone-success-text)' }}>
                    <Settings size={20} />
                  </div>
                  <div>
                    <h3 className="mf-chapter-title">10. Administración, Credenciales y Preguntas Frecuentes (FAQ)</h3>
                    <p className="mf-chapter-lead">
                      Gestión segura de funcionarios, delegación del rol Administrador, resguardo de infraestructura y solución a dudas frecuentes en turno.
                    </p>
                  </div>
                </div>

                <div className="mf-two-col">
                  <div className="mf-subcard">
                    <h4>👥 Usuarios, Roles y Contraseñas</h4>
                    <ul>
                      <li><strong>Crear / Editar Usuarios:</strong> desde <em>Administrador → Usuarios</em>. Incluye el rol <strong>Administrador</strong> para delegar funciones durante vacaciones o reemplazos sin afectar la sesión actual.</li>
                      <li><strong>Credenciales y respaldo seguro:</strong> al crear un usuario o generar una clave provisoria, las credenciales se escriben en Firebase Auth y pueden copiarse o enviarse por correo.</li>
                      <li><strong>Cambio de clave personal:</strong> todo funcionario puede actualizar su propia contraseña desde el ícono de llave en la esquina superior derecha.</li>
                    </ul>
                  </div>
                  <div className="mf-subcard">
                    <h4>🏗️ Infraestructura (Tope 125 Camas DEIS)</h4>
                    <ul>
                      <li>Desde <em>Administrador → Infraestructura</em> se administran pisos, sectores, habitaciones y tipos de cama (UCI, UTI, Medios, Básicos, GINE/PUERPERIO, Infantil, Neo).</li>
                      <li>El sistema incorpora un <strong>contador normativo visible (X / 125 camas DEIS)</strong> para resguardar que nunca se sobrepase la dotación oficial del establecimiento.</li>
                    </ul>
                  </div>
                </div>

                <div style={{ marginTop: '4px' }}>
                  <h4 style={{ margin: '0 0 10px 0', fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <AlertTriangle size={15} color="var(--tone-warning-text)" /> Preguntas Frecuentes en Turno (FAQ)
                  </h4>
                  <div className="mf-faq-list">
                    {FAQ_ITEMS.map((item, idx) => {
                      const isOpen = openFaqIdx === idx;
                      return (
                        <div key={idx} className="mf-faq-item">
                          <button
                            type="button"
                            className="mf-faq-trigger"
                            aria-expanded={isOpen}
                            onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                          >
                            <span>{item.q}</span>
                            {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                          {isOpen && <div className="mf-faq-body">{item.a}</div>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════
          PESTAÑA 3: DIAGRAMA DE CLASES UML 2.5 (EXCLUSIVO ADMINISTRADOR)
      ════════════════════════════════════════════════════════════ */}
      {effectiveTab === 'class_diagram' && isAdminRole && (
        <ClassDiagramTab />
      )}
    </div>
  );
}
