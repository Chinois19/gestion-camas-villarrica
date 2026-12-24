/**
 * permissions.js — Matriz Centralizada de Perfiles y Permisos (RBAC)
 * Hospital de Villarrica · Gestión de Camas
 *
 * Fuente única de verdad autorizada (24-12-2026) para los 7 perfiles del aplicativo:
 *   - superadmin (Super Administrador / Administrador)
 *   - gestor_camas (Gestor de Camas)
 *   - gestora_servicio (Gestora de Servicio Clínico)
 *   - medico_general (Médico)
 *   - medico_hodom (Médico HODOM)
 *   - personal_aseo (Personal de Aseo)
 *   - visor (Visor Administrativo — Solo Lectura)
 */

export function normalizeRoleKey(roleOrUser) {
  const raw = typeof roleOrUser === 'string'
    ? roleOrUser
    : (roleOrUser?.role || '');
  const norm = String(raw).toLowerCase().trim();

  if (norm === 'superadmin' || norm === 'administrador' || norm === 'admin') return 'superadmin';
  if (norm === 'gestor_camas') return 'gestor_camas';
  if (norm === 'gestora_servicio') return 'gestora_servicio';
  if (norm === 'medico_general' || norm === 'medico') return 'medico_general';
  if (norm === 'medico_hodom') return 'medico_hodom';
  if (norm === 'personal_aseo') return 'personal_aseo';
  if (norm === 'visor') return 'visor';
  return 'visor';
}

const ALL_FALSE = {
  // Nivel de visibilidad clínica: 'full' | 'basic1' | 'minimal'
  dataLevel: 'minimal',

  // 1. Visibilidad Tablero, 1er Layout, 2do Layout y Lista de Espera
  view_dashboard: false,
  view_bed_basic_identity: false,
  view_bed_precautions: false,
  view_bed_clinical_card: false,
  open_case_modal: false,
  view_waiting_list: false,
  open_waiting_detail: false,

  // 2. Solicitudes, Lista de Espera y Acueste
  create_solicitud: false,
  edit_waiting_patient: false,
  assign_bed_deis: false,
  assign_bed_retroactive: false,
  request_ic_waiting: false,
  discharge_waiting_list: false,

  // 3. Gestión Clínica de Hospitalizados (Camas DEIS)
  edit_case_clinical: false,
  edit_case_identity_retro: false,
  add_edit_procedures: false,
  transfer_bed: false,
  request_ic_inpatient: false,
  discharge_inpatient: false,
  discharge_retroactive: false,
  revoke_assignment: false,
  revoke_discharge: false,

  // 4. Flujos Intermedios No DEIS (SAIP y Pabellón/Recuperación)
  view_saip_pabellon_panel: false,
  move_waiting_to_intermediate: false,
  move_inpatient_to_intermediate: false,
  return_from_intermediate: false,
  note_intermediate_log: false,

  // 5. Aseo Terminal y Bloqueos
  view_aseo_panel: false,
  finish_cleaning: false,
  block_unblock_bed: false,

  // 6. Interconsultas (IC) y HODOM
  view_ic_panel: false,
  resolve_ic: false,
  view_hodom_panel: false,
  confirm_hodom_ingreso: false,
  delete_hodom_request: false,

  // 7. Estadísticas, Reportes y Exportaciones
  view_insights: false,
  view_general_status: false,
  view_db_turnos: false,
  view_db_traslados: false,
  view_db_altas: false,
  edit_delete_altas_log: false,
  view_db_mqi: false,
  view_db_general: false,
  view_report_blocked: false,
  edit_blocked_log: false,
  view_report_saip: false,

  // 8. Administración y Documentación
  manage_users_roles: false,
  manage_infrastructure: false,
  view_manual_flujo: true,
  view_class_diagram: false,
};

const ALL_READS_CLINICAL = {
  dataLevel: 'full',
  view_dashboard: true,
  view_bed_basic_identity: true,
  view_bed_precautions: true,
  view_bed_clinical_card: true,
  open_case_modal: true,
  view_waiting_list: true,
  open_waiting_detail: true,
  view_saip_pabellon_panel: true,
  view_aseo_panel: true,
  view_ic_panel: true,
  view_hodom_panel: true,
  view_insights: true,
  view_general_status: true,
  view_db_turnos: true,
  view_db_traslados: true,
  view_db_altas: true,
  view_db_mqi: true,
  view_db_general: true,
  view_report_blocked: true,
  view_report_saip: true,
  view_manual_flujo: true,
};

const MEDICO_SHARED = {
  ...ALL_FALSE,
  dataLevel: 'full',
  // 15 vistas permitidas (sin 6 reportes administrativos/BD clínicas)
  view_dashboard: true,
  view_bed_basic_identity: true,
  view_bed_precautions: true,
  view_bed_clinical_card: true,
  open_case_modal: true,
  view_waiting_list: true,
  open_waiting_detail: true,
  view_saip_pabellon_panel: true,
  view_aseo_panel: true,
  view_ic_panel: true,
  view_hodom_panel: true,
  view_insights: true,
  view_general_status: true,
  view_report_saip: true,
  view_manual_flujo: true,
  // 3 acciones de escritura permitidas (solo Interconsultas)
  request_ic_waiting: true,
  request_ic_inpatient: true,
  resolve_ic: true,
};

export const ROLE_PERMISSIONS = {
  superadmin: {
    ...ALL_FALSE,
    ...ALL_READS_CLINICAL,
    // 28 acciones de escritura/gestión + Diagrama de Clases UML
    create_solicitud: true,
    edit_waiting_patient: true,
    assign_bed_deis: true,
    assign_bed_retroactive: true,
    request_ic_waiting: true,
    discharge_waiting_list: true,
    edit_case_clinical: true,
    edit_case_identity_retro: true,
    add_edit_procedures: true,
    transfer_bed: true,
    request_ic_inpatient: true,
    discharge_inpatient: true,
    discharge_retroactive: true,
    revoke_assignment: true,
    revoke_discharge: true,
    move_waiting_to_intermediate: true,
    move_inpatient_to_intermediate: true,
    return_from_intermediate: true,
    note_intermediate_log: true,
    finish_cleaning: true,
    block_unblock_bed: true,
    resolve_ic: true,
    confirm_hodom_ingreso: true,
    delete_hodom_request: true,
    edit_delete_altas_log: true,
    edit_blocked_log: true,
    manage_users_roles: true,
    manage_infrastructure: true,
    view_class_diagram: true,
  },

  gestor_camas: {
    ...ALL_FALSE,
    ...ALL_READS_CLINICAL,
    // 24 acciones de escritura/gestión (sin eliminar HODOM, sin editar/eliminar Altas, sin Admin)
    create_solicitud: true,
    edit_waiting_patient: true,
    assign_bed_deis: true,
    assign_bed_retroactive: true,
    request_ic_waiting: true,
    discharge_waiting_list: true,
    edit_case_clinical: true,
    edit_case_identity_retro: true,
    add_edit_procedures: true,
    transfer_bed: true,
    request_ic_inpatient: true,
    discharge_inpatient: true,
    discharge_retroactive: true,
    revoke_assignment: true,
    revoke_discharge: true,
    move_waiting_to_intermediate: true,
    move_inpatient_to_intermediate: true,
    return_from_intermediate: true,
    note_intermediate_log: true,
    finish_cleaning: true,
    block_unblock_bed: true,
    resolve_ic: true,
    confirm_hodom_ingreso: true,
    edit_blocked_log: true,
  },

  gestora_servicio: {
    ...ALL_FALSE,
    ...ALL_READS_CLINICAL,
    // 6 acciones de escritura/gestión permitidas
    discharge_inpatient: true,
    discharge_retroactive: true,
    move_inpatient_to_intermediate: true,
    return_from_intermediate: true,
    note_intermediate_log: true,
    confirm_hodom_ingreso: true,
  },

  medico_general: {
    ...MEDICO_SHARED,
  },

  medico_hodom: {
    ...MEDICO_SHARED,
  },

  personal_aseo: {
    ...ALL_FALSE,
    dataLevel: 'basic1',
    // 8 vistas permitidas (1er layout básico + Precauciones IAAS, sin ficha ni lista de espera)
    view_dashboard: true,
    view_bed_basic_identity: true,
    view_bed_precautions: true,
    view_saip_pabellon_panel: true,
    view_aseo_panel: true,
    view_hodom_panel: true,
    view_report_saip: true,
    view_manual_flujo: true,
    // 2 acciones de escritura permitidas
    finish_cleaning: true,
    confirm_hodom_ingreso: true,
  },

  visor: {
    ...ALL_FALSE,
    dataLevel: 'minimal',
    // 11 vistas permitidas (0 acciones de escritura; datos mínimos administrativos)
    view_dashboard: true,
    view_bed_basic_identity: true,
    view_aseo_panel: true,
    view_hodom_panel: true,
    view_insights: true,
    view_general_status: true,
    view_db_traslados: true,
    view_db_altas: true,
    view_report_blocked: true,
    view_report_saip: true,
    view_manual_flujo: true,
  },
};

export function getPermissions(roleOrUser) {
  const key = normalizeRoleKey(roleOrUser);
  return ROLE_PERMISSIONS[key] || ROLE_PERMISSIONS.visor;
}

export function can(roleOrUser, permissionKey) {
  const perms = getPermissions(roleOrUser);
  return !!perms[permissionKey];
}

export function isMinimalPrivacy(roleOrUser) {
  return getPermissions(roleOrUser).dataLevel === 'minimal';
}

export function isBasicFirstLayoutOnly(roleOrUser) {
  return getPermissions(roleOrUser).dataLevel === 'basic1';
}

/**
 * Construye el objeto navPermissions consumido por Navbar.jsx y los guardias de vista de App.jsx
 */
export function buildNavPermissions(roleOrUser) {
  const p = getPermissions(roleOrUser);
  return {
    canDashboard: p.view_dashboard,
    canInsights: p.view_insights,
    canGeneralStatus: p.view_general_status,
    canDbTurnos: p.view_db_turnos,
    canDbTraslados: p.view_db_traslados,
    canDbAltas: p.view_db_altas,
    canDbMqi: p.view_db_mqi,
    canDbGeneral: p.view_db_general,
    canBlockedReport: p.view_report_blocked,
    canPostDischargeReport: p.view_report_saip,
    canIC: p.view_ic_panel,
    canAseo: p.view_aseo_panel,
    canHodom: p.view_hodom_panel,
    canPostDischarge: p.view_saip_pabellon_panel,
    canSolicitud: p.create_solicitud,
    canUsuarios: p.manage_users_roles,
    canInfra: p.manage_infrastructure,
    canManual: p.view_manual_flujo,
  };
}
