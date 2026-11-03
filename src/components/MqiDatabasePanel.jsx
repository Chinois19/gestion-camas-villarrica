import { useState, useMemo } from 'react';
import {
  Search, Download, Printer, Calendar,
  Building2, AlertCircle
} from 'lucide-react';
import * as XLSX from 'xlsx';
import './DatabasePanel.css';
import { matchesSearch } from '../utils/search';
import { formatAgeDetailed } from '../utils/age';
import { toast } from 'sonner';

/**
 * Formato fecha y hora para visualización clínica
 */
const formatDateTime = (isoString) => {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return date.toLocaleString('es-CL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return isoString;
  }
};

/**
 * Identifica si una cama o sala pertenece a UPC o Ginecología / Puerperio / Maternidad
 * para excluirla estrictamente de este informe de MQI.
 */
function isExcludedService(item) {
  const sala = String(item.sala || item.habitacion || item.roomId || '').trim();
  const tag = String(item.bedType || item.tag || item.type || '').toUpperCase();
  const servicio = String(item.servicio || item.service || item.destino || '').toUpperCase();

  // Excluir UPC (UCI, UTI) y sala 201
  if (
    sala === '201' ||
    tag.includes('UCI') ||
    tag.includes('UTI') ||
    tag.includes('UPC') ||
    servicio.includes('UPC') ||
    servicio.includes('UCI') ||
    servicio.includes('UTI')
  ) {
    return true;
  }

  // Excluir Ginecología, Puerperio, Maternidad y salas correspondientes (301, 302, 303, 306, 307)
  if (
    ['301', '302', '303', '306', '307'].includes(sala) ||
    tag.includes('GINE') ||
    tag.includes('PUERPERIO') ||
    tag.includes('MATERNIDAD') ||
    servicio.includes('GINE') ||
    servicio.includes('PUERPERIO') ||
    servicio.includes('MATERNIDAD')
  ) {
    return true;
  }

  // Si fue alta previa a asignación (Lista de Espera pura sin sala clínica MQI)
  if (sala === 'Espera' || sala === '—' || sala === '') {
    return true;
  }

  return false;
}

/**
 * Determina el nombre del servicio clínico al momento del alta según la sala / tag
 */
function resolveServicioAlta(sala, tag) {
  const roomNum = parseInt(sala, 10);
  const tagUpper = String(tag || '').toUpperCase();

  if (roomNum === 305 || tagUpper.includes('NEONATOLOG') || tagUpper.includes('NEO')) {
    return 'Neonatología';
  }
  if (roomNum === 304 || roomNum === 310 || tagUpper.includes('INFANTIL') || tagUpper.includes('PEDIATR')) {
    return 'Pediatría';
  }
  if (roomNum >= 401 && roomNum <= 404 && tagUpper.includes('BÁSIC')) {
    return 'Cuidados Básicos (MQ)';
  }
  if (roomNum >= 401 && roomNum <= 418) {
    return 'Médico Quirúrgico Adulto (Piso 4)';
  }
  if (roomNum >= 308 && roomNum <= 314) {
    return 'Médico Quirúrgico (Piso 3 Oriente)';
  }
  return tag || `MQI (Sala ${sala})`;
}

export default function MqiDatabasePanel({
  discharges = [],
  dischargesLog = [],
  bedsData = {}
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const hasDateRange = Boolean(startDate && endDate);

  // Fuente de altas consolidadas
  const rawDischargesList = useMemo(() => {
    return (Array.isArray(discharges) && discharges.length > 0)
      ? discharges
      : (Array.isArray(dischargesLog) ? dischargesLog : []);
  }, [discharges, dischargesLog]);

  /**
   * Construcción y ordenación cronológica global de pacientes MQI
   * Asigna número correlativo numérico único 1, 2, 3... desde el primer caso hospitalario
   */
  const mqiPatients = useMemo(() => {
    const data = [];
    const seenKeys = new Set();
    const dupKey = (nombre, fecha) => `${(nombre || '').toLowerCase().trim()}|${fecha || ''}`;

    const processRecord = (p, meta = {}) => {
      if (!p || p._reverted) return null;

      const sala = String(meta.sala || p.habitacion || p.roomId || p.sala || '—').trim();
      const cama = String(meta.cama || p.cama || p.bedId || '—').trim();
      const bedType = meta.bedType || p.tag || p.bedType || p.type || '—';

      // Verificar si debe ser excluido (UPC, Ginecología, o sin sala)
      if (isExcludedService({ sala, cama, bedType, destino: p.destino, servicio: p.servicio })) {
        return null;
      }

      // Fechas de Ingreso y Alta
      const rawDischarge = p.cleaningAt || p.dischargeAt || null;
      const dischargeDateObj = rawDischarge ? new Date(rawDischarge) : null;
      if (!dischargeDateObj || isNaN(dischargeDateObj.getTime())) return null;

      const rawAdmission = p.assignedAt || p.admissionDate || p.fechaIngreso || p.originalWaitingRequest?.requestedAt || p.requestedAt;
      const admissionDateObj = rawAdmission ? new Date(rawAdmission) : null;

      // Especialidades
      let specs = [];
      if (p.especialidadTratante) {
        if (Array.isArray(p.especialidadTratante)) specs = [...specs, ...p.especialidadTratante];
        else specs.push(p.especialidadTratante);
      }
      if (p.especialidad) {
        if (Array.isArray(p.especialidad)) specs = [...specs, ...p.especialidad];
        else specs.push(p.especialidad);
      }
      const uniqueSpecs = [...new Set(specs.filter(Boolean))].join(', ') || 'No asignada';

      // Precauciones / Aislamiento
      let precautions = [];
      if (p.aislamiento) {
        if (Array.isArray(p.aislamiento)) precautions = [...p.aislamiento];
        else precautions.push(p.aislamiento);
      }
      const precStr = precautions.length > 0 ? precautions.join(', ') : 'Estándar';

      // Destino al alta
      let destinoFinal = p.destino || 'Domicilio';
      if (p.destino === 'Otro establecimiento') {
        const hosp = p.establecimientoRed === 'Otro'
          ? (p.otroEstablecimientoDetalle || 'Otro')
          : (p.establecimientoRed || 'Otro');
        destinoFinal = `Traslado: ${hosp}`;
      } else if (p.destino === 'Red Privada' && p.redPrivadaDetalle) {
        destinoFinal = `Privado: ${p.redPrivadaDetalle}`;
      }

      const servicioAlAlta = resolveServicioAlta(sala, bedType);
      const uniqueDocId = String(p._docId || p.id || p._logId || meta.index || '');

      return {
        uniqueDocId,
        sala,
        cama,
        fechaIngresoObj: admissionDateObj,
        fechaIngreso: formatDateTime(rawAdmission),
        fechaAltaObj: dischargeDateObj,
        fechaAlta: formatDateTime(rawDischarge),
        nombre: p.patient || p.patientName || p.nombre || 'Desconocido',
        rut: p.rut || p.run || '—',
        edad: formatAgeDetailed(p.fechaNacimiento, p.age || p.edad),
        especialidades: uniqueSpecs,
        precauciones: precStr,
        servicioAlta: servicioAlAlta,
        destinoAlta: destinoFinal,
        raw: p
      };
    };

    // 1. Recorrer colección principal de altas
    rawDischargesList.forEach((p, idx) => {
      const nombre = p.patient || p.patientName || p.nombre || '';
      const ts = p.cleaningAt || p.dischargeAt || '';
      const key = dupKey(nombre, ts);
      if (seenKeys.has(key)) return;

      const row = processRecord(p, {
        sala: p.sala || p.habitacion || p.roomId,
        cama: p.cama || p.bedId,
        bedType: p.bedType || p.tag,
        index: idx
      });

      if (row) {
        seenKeys.add(key);
        data.push(row);
      }
    });

    // 2. Recorrer historiales de altas en camas activas (fallback)
    const floors = Object.keys(bedsData || {}).filter(key =>
      key !== 'waitingListDischarges' &&
      bedsData[key] && typeof bedsData[key] === 'object' && !Array.isArray(bedsData[key])
    );

    floors.forEach(floor => {
      Object.keys(bedsData[floor] || {}).forEach(sector => {
        (bedsData[floor][sector] || []).forEach(room => {
          (room.beds || []).forEach(bed => {
            const extractAll = (bedObj, depth = 0) => {
              if (!bedObj || depth > 8) return [];
              const recs = [];
              if (Array.isArray(bedObj.dischargeHistory) && bedObj.dischargeHistory.length > 0) {
                bedObj.dischargeHistory.filter(r => !r._reverted).forEach(r => recs.push(r));
              }
              if (bedObj.previousPatient && (bedObj.previousPatient.cleaningAt || bedObj.previousPatient.dischargeAt)) {
                recs.push(bedObj.previousPatient);
              }
              return recs;
            };

            extractAll(bed).forEach((p, idx) => {
              const nombre = p.patient || p.patientName || p.nombre || '';
              const ts = p.cleaningAt || p.dischargeAt || '';
              const key = dupKey(nombre, ts);
              if (seenKeys.has(key)) return;

              const row = processRecord(p, {
                sala: room.roomId,
                cama: bed.id,
                bedType: bed.tag || bed.type,
                index: data.length + idx
              });

              if (row) {
                seenKeys.add(key);
                data.push(row);
              }
            });
          });
        });
      });
    });

    // Orden cronológico estricto (desde el egreso más antiguo al más reciente)
    data.sort((a, b) => {
      const diff = a.fechaAltaObj - b.fechaAltaObj;
      if (diff !== 0) return diff;
      return a.uniqueDocId.localeCompare(b.uniqueDocId);
    });

    // Asignación de ID correlativo número correlativo desde 1 en adelante
    return data.map((item, index) => ({
      ...item,
      correlativo: index + 1
    }));
  }, [rawDischargesList, bedsData]);

  /**
   * Filtrado por rango de fechas (obligatorio para optimizar lecturas) y término de búsqueda
   */
  const filteredData = useMemo(() => {
    if (!startDate || !endDate) return [];

    const [sy, sm, sd] = startDate.split('-').map(Number);
    const start = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
    const [ey, em, ed] = endDate.split('-').map(Number);
    const end = new Date(ey, em - 1, ed, 23, 59, 59, 999);

    let result = mqiPatients.filter(row => {
      const dDate = row.fechaAltaObj;
      if (!dDate) return false;
      return dDate >= start && dDate <= end;
    });

    if (searchTerm) {
      result = result.filter(row =>
        Object.entries(row).some(([key, val]) => {
          if (key === 'fechaAltaObj' || key === 'fechaIngresoObj' || key === 'raw') return false;
          return matchesSearch(String(val), searchTerm);
        })
      );
    }

    // Para la vista se muestra del más reciente al más antiguo dentro del rango
    return result.sort((a, b) => b.correlativo - a.correlativo);
  }, [mqiPatients, startDate, endDate, searchTerm]);

  /**
   * Exportar informe a Excel (.xlsx)
   */
  const handleExportExcel = () => {
    if (filteredData.length === 0) {
      toast.warning('No hay datos en el periodo seleccionado para exportar.');
      return;
    }

    const headers = [
      'ID PACIENTE',
      'SALA ALTA',
      'CAMA ALTA',
      'FECHA INGRESO MQI',
      'NOMBRE COMPLETO',
      'RUT',
      'EDAD',
      'ESPECIALIDAD TRATANTE',
      'PRECAUCIONES',
      'FECHA DE ALTA',
      'SERVICIO AL ALTA',
      'DESTINO AL ALTA'
    ];

    // Para Excel se exporta ordenado por número correlativo ascendente (1, 2, 3...)
    const sortedForExcel = [...filteredData].sort((a, b) => a.correlativo - b.correlativo);

    const rows = sortedForExcel.map(r => [
      r.correlativo,
      r.sala,
      r.cama,
      r.fechaIngreso,
      r.nombre,
      r.rut,
      r.edad,
      r.especialidades,
      r.precauciones,
      r.fechaAlta,
      r.servicioAlta,
      r.destinoAlta
    ]);

    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Base_MQI');
    XLSX.writeFile(wb, `Base_de_Datos_MQI_${startDate}_al_${endDate}.xlsx`);
    toast.success('Informe Base de Datos MQI exportado a Excel');
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="database-panel-container">
      {/* Cabecera matizada con acento Indigo/Teal para distinguirla de altas */}
      <div className="database-header" style={{
        background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.08) 0%, rgba(20, 184, 166, 0.05) 100%)',
        border: '1px solid rgba(99, 102, 241, 0.25)',
        borderRadius: '16px',
        padding: '16px 20px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div className="db-icon-wrapper" style={{
            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.2), rgba(20, 184, 166, 0.2))',
            borderColor: '#6366f1'
          }}>
            <Building2 size={24} color="#818cf8" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h2 className="db-title" style={{ margin: 0 }}>Base de Datos MQI</h2>
              <span style={{
                background: 'rgba(99, 102, 241, 0.15)',
                color: '#a5b4fc',
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '6px',
                border: '1px solid rgba(99, 102, 241, 0.3)',
                letterSpacing: '0.04em'
              }}>
                MONITOREO MQI
              </span>
            </div>
            <p className="db-subtitle" style={{ margin: '2px 0 0 0' }}>
              Monitoreo de pacientes en cuidados básicos, medios, pediátricos y neonatología (excluye UPC y Ginecología)
            </p>
          </div>
        </div>

        <div className="db-actions">
          <button
            className="glass-button primary"
            onClick={handleExportExcel}
            disabled={!hasDateRange || filteredData.length === 0}
            style={{
              background: hasDateRange && filteredData.length > 0 ? 'linear-gradient(135deg, #6366f1, #0d9488)' : undefined,
              borderColor: '#6366f1'
            }}
          >
            <Download size={16} />
            <span>Exportar Excel</span>
          </button>
          <button
            className="glass-button"
            onClick={handlePrint}
            disabled={!hasDateRange || filteredData.length === 0}
          >
            <Printer size={16} />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      {/* Barra de Filtros y Rango de Fechas */}
      <div className="database-filter-bar glass-panel" style={{
        borderColor: 'rgba(99, 102, 241, 0.2)',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '16px',
        alignItems: 'center',
        padding: '12px 18px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#818cf8', fontWeight: 600, fontSize: '0.85rem' }}>
            <Calendar size={18} />
            <span>Rango de Consulta:</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Desde:</label>
            <input
              type="date"
              className="glass-input"
              style={{ padding: '6px 10px', fontSize: '0.85rem', color: '#a5b4fc', borderColor: 'rgba(99,102,241,0.3)' }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Hasta:</label>
            <input
              type="date"
              className="glass-input"
              style={{ padding: '6px 10px', fontSize: '0.85rem', color: '#a5b4fc', borderColor: 'rgba(99,102,241,0.3)' }}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          {(startDate || endDate) && (
            <button
              className="glass-button"
              style={{ padding: '4px 10px', fontSize: '0.75rem' }}
              onClick={() => { setStartDate(''); setEndDate(''); }}
            >
              Limpiar Fechas
            </button>
          )}
        </div>

        {hasDateRange && (
          <div className="search-container" style={{ margin: 0, flex: 1, minWidth: '240px' }}>
            <Search size={16} color="var(--text-secondary)" />
            <input
              type="text"
              className="search-input"
              placeholder="Buscar por paciente, RUT, ID Paciente o servicio..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        )}

        {hasDateRange && (
          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginLeft: 'auto' }}>
            Mostrando <strong style={{ color: '#818cf8' }}>{filteredData.length}</strong> egresos MQI
          </div>
        )}
      </div>

      {/* Contenedor de la Tabla */}
      <div className="database-table-wrapper glass-panel" style={{ borderColor: 'rgba(99, 102, 241, 0.2)' }}>
        {!hasDateRange ? (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '60px 20px',
            color: 'var(--text-secondary)',
            textAlign: 'center',
            gap: '12px'
          }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'rgba(99, 102, 241, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid rgba(99, 102, 241, 0.3)'
            }}>
              <Calendar size={28} color="#818cf8" />
            </div>
            <h3 style={{ margin: '4px 0 0 0', color: 'var(--text-primary)', fontSize: '1.1rem' }}>
              Defina un periodo de consulta
            </h3>
            <p style={{ margin: 0, maxWidth: '460px', fontSize: '0.85rem', lineHeight: '1.5' }}>
              Para optimizar la carga y la lectura en la base de datos, seleccione la fecha <strong>Desde</strong> y <strong>Hasta</strong> en el panel superior.
            </p>
          </div>
        ) : filteredData.length === 0 ? (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '60px 20px',
            color: 'var(--text-secondary)',
            textAlign: 'center',
            gap: '10px'
          }}>
            <AlertCircle size={32} color="#94a3b8" />
            <p style={{ margin: 0, fontSize: '0.95rem' }}>
              No se encontraron registros de pacientes MQI en el periodo seleccionado.
            </p>
          </div>
        ) : (
          <table className="db-table">
            <thead>
              <tr style={{ background: 'rgba(15, 23, 42, 0.95)' }}>
                <th style={{ color: '#818cf8', textAlign: 'center' }}>ID Paciente</th>
                <th>Sala</th>
                <th>Cama</th>
                <th>Fecha Ingreso MQI</th>
                <th>Paciente</th>
                <th>RUT</th>
                <th>Edad</th>
                <th>Especialidad Tratante</th>
                <th>Precauciones</th>
                <th style={{ color: '#2dd4bf' }}>Fecha de Alta</th>
                <th>Servicio al Alta</th>
                <th>Destino al Alta</th>
              </tr>
            </thead>
            <tbody>
              {filteredData.map((row) => (
                <tr key={row.uniqueDocId || row.correlativo}>
                  <td style={{ textAlign: 'center' }}>
                    <span style={{
                      background: 'rgba(99, 102, 241, 0.15)',
                      color: '#a5b4fc',
                      padding: '3px 10px',
                      borderRadius: '8px',
                      fontSize: '0.85rem',
                      fontWeight: 700,
                      border: '1px solid rgba(99, 102, 241, 0.3)',
                      display: 'inline-block',
                      minWidth: '32px'
                    }}>
                      {row.correlativo}
                    </span>
                  </td>
                  <td>
                    <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      Hab {row.sala}
                    </span>
                  </td>
                  <td>
                    <span style={{ fontWeight: 600, color: '#38bdf8' }}>
                      Cama {row.cama}
                    </span>
                  </td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                    {row.fechaIngreso}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      {row.nombre}
                    </div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap', fontFamily: 'monospace' }}>
                    {row.rut}
                  </td>
                  <td>{row.edad}</td>
                  <td style={{ maxWidth: '200px' }}>
                    <span style={{ fontSize: '0.78rem' }}>{row.especialidades}</span>
                  </td>
                  <td>
                    <span style={{
                      fontSize: '0.72rem',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      background: row.precauciones !== 'Estándar' && row.precauciones !== 'Ninguna'
                        ? 'rgba(239, 68, 68, 0.15)'
                        : 'rgba(255, 255, 255, 0.05)',
                      color: row.precauciones !== 'Estándar' && row.precauciones !== 'Ninguna'
                        ? '#f87171'
                        : 'var(--text-secondary)',
                      border: row.precauciones !== 'Estándar' && row.precauciones !== 'Ninguna'
                        ? '1px solid rgba(239, 68, 68, 0.3)'
                        : '1px solid transparent'
                    }}>
                      {row.precauciones}
                    </span>
                  </td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: '#2dd4bf', fontWeight: 600 }}>
                    {row.fechaAlta}
                  </td>
                  <td>
                    <span style={{
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      color: '#93c5fd'
                    }}>
                      {row.servicioAlta}
                    </span>
                  </td>
                  <td>
                    <span style={{
                      fontSize: '0.75rem',
                      padding: '2px 8px',
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.06)',
                      border: '1px solid rgba(255, 255, 255, 0.1)'
                    }}>
                      {row.destinoAlta}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
