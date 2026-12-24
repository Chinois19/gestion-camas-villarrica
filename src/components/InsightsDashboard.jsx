import React, { useState, useMemo } from 'react';
import { 
  BarChart2, Activity, Clock, Download, TrendingUp, Users, AlertTriangle, 
  Bed, CheckCircle, FileText, PieChart, ShieldAlert, ArrowRightLeft, 
  ArrowUpRight, AlertCircle, Lock, Unlock, Layers, CheckSquare, RefreshCw,
  Flame, Grid, Calendar, Filter, Eye, ChevronRight
} from 'lucide-react';

export default function InsightsDashboard({ bedsData = {}, waitingList = [], transferHistory = [], blockLog = [], dischargesLog = [] }) {
  const [activeTab, setActiveTab] = useState('summary'); // summary, temporal_analytics, traceability, audit
  const [auditFilter, setAuditFilter] = useState('all'); // all, long_stay, waiting_risk, blocked
  const [searchTerm, setSearchTerm] = useState('');
  const [showSaturationModal, setShowSaturationModal] = useState(false);

  // Temporal Analytics and Risk Heatmap state
  const [temporalCategory, setTemporalCategory] = useState('all'); // all, upc, medios, basicos, gine_puerperio, infantil
  const [temporalGranularity, setTemporalGranularity] = useState('continuous'); // continuous, month, year, hours
  const [selectedSpecificDate, setSelectedSpecificDate] = useState('10/08'); // default selected date for hourly drilldown
  const [temporalStartDate, setTemporalStartDate] = useState('2026-08-01');
  const [temporalEndDate, setTemporalEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedHeatCell, setSelectedHeatCell] = useState(null);

  // 1. CALCULATE CORE STATS FROM BEDS DATA & WAITING LIST
  const stats = useMemo(() => {
    let totalBeds = 0;
    let availableBeds = 0;
    let occupiedBeds = 0;
    let cleaningBeds = 0;
    let blockedBeds = 0;
    let longStayPatientsCount = 0;

    // Bed categories definition
    const categories = {
      upc: { id: 'upc', name: 'Camas Críticas (UPC)', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
      medios: { id: 'medios', name: 'Cuidados Medios', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
      basicos: { id: 'basicos', name: 'Cuidados Básicos', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
      gine_puerperio: { id: 'gine_puerperio', name: 'GINE/PUERPERIO', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
      infantil: { id: 'infantil', name: 'Infantil / Neo', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
    };

    const bedList = [];
    const patientList = [];
    const blockedBedList = [];
    let totalCleaningWaitMins = 0;
    let cleaningCount = 0;

    const icStats = {
      total: 0,
      pendientes: 0,
      totalWaitMins: 0,
      especialidades: {}
    };

    const getBedCategory = (tagOrType) => {
      const type = (tagOrType || '').toLowerCase();
      if (type.includes('uci') || type.includes('uti') || type.includes('upc') || type.includes('crítica') || type.includes('critica')) return 'upc';
      if (type.includes('medio') || type.includes('medios')) return 'medios';
      if (type.includes('basico') || type.includes('básico') || type.includes('básicos')) return 'basicos';
      if (type.includes('gine') || type.includes('puerperio')) return 'gine_puerperio';
      if (type.includes('infantil') || type.includes('neonatolog') || type.includes('neo')) return 'infantil';
      return 'basicos';
    };

    // Traverse the floors and sectors to extract metrics
    Object.keys(bedsData || {}).forEach(floor => {
      Object.keys(bedsData[floor] || {}).forEach(sector => {
        (bedsData[floor][sector] || []).forEach(room => {
          room.beds.forEach(bed => {
            totalBeds++;
            const catKey = getBedCategory(bed.tag || bed.type);
            categories[catKey].total++;

            if (bed.status === 'available') {
              availableBeds++;
              categories[catKey].available++;
            } else if (bed.status === 'occupied' || bed.status === 'pending_hodom') {
              occupiedBeds++;
              categories[catKey].occupied++;
            } else if (bed.status === 'cleaning') {
              cleaningBeds++;
              categories[catKey].cleaning++;
              if (bed.cleaningAt) {
                const waitMins = Math.floor((new Date() - new Date(bed.cleaningAt)) / 60000);
                if (!isNaN(waitMins) && waitMins >= 0) {
                  totalCleaningWaitMins += waitMins;
                  cleaningCount++;
                }
              }
            } else if (bed.status === 'blocked') {
              blockedBeds++;
              categories[catKey].blocked++;
              blockedBedList.push({
                id: bed.id,
                roomId: room.roomId,
                floor,
                sector,
                reason: bed.blockReason || 'Mantención general / Recursos Humanos',
                observation: bed.blockObservation || 'Sin observación adicional',
                blockedAt: bed.blockedAt || bed.assignedAt || new Date().toISOString()
              });
            }

            // Patients with stays exceeding standard projection
            if (bed.patient && bed.assignedAt && bed.projectedDays) {
              const elapsedDays = (new Date() - new Date(bed.assignedAt)) / (1000 * 60 * 60 * 24);
              if (elapsedDays > bed.projectedDays) {
                longStayPatientsCount++;
              }
            }

            // Active Interconsultas
            if (bed.interconsultas) {
              bed.interconsultas.forEach(ic => {
                icStats.total++;
                if (ic.estado === 'pendiente') {
                  icStats.pendientes++;
                  if (ic.solicitadaAt) {
                    const waitMins = Math.floor((new Date() - new Date(ic.solicitadaAt)) / 60000);
                    if (!isNaN(waitMins) && waitMins >= 0) icStats.totalWaitMins += waitMins;
                  }
                  icStats.especialidades[ic.especialidadDestino] = (icStats.especialidades[ic.especialidadDestino] || 0) + 1;
                }
              });
            }

            bedList.push({ ...bed, roomId: room.roomId, floor, sector });
            
            if (bed.patient) {
              patientList.push({
                name: bed.patient,
                rut: bed.rut || '—',
                bedId: bed.id,
                roomId: room.roomId,
                floor,
                sector,
                status: bed.status,
                assignedAt: bed.assignedAt,
                projectedDays: bed.projectedDays || 5,
                elapsedDays: bed.assignedAt ? Math.max(0, Math.round((new Date() - new Date(bed.assignedAt)) / (1000 * 60 * 60 * 24))) : 0,
                diagnosis: bed.diagnosis || bed.dxPrincipal || 'No registrado',
                category: categories[catKey].name,
                grdId: bed.grdId || '—'
              });
            }
          });
        });
      });
    });

    // Process the waiting list requirements
    const waitingTotal = waitingList.length;
    let totalWaitHours = 0;
    let maxWaitHours = 0;
    let waitCount = 0;
    let patientsOver12h = 0;
    let patientsOver24h = 0;

    const formattedWaitingList = waitingList.map(p => {
      const catKey = getBedCategory(p.bedTypeRequired);
      categories[catKey].required++;

      let waitHours = 0;
      if (p.requestedAt) {
        const diffMs = new Date() - new Date(p.requestedAt);
        const diffHours = diffMs / (1000 * 60 * 60);
        if (!isNaN(diffHours) && diffHours >= 0) {
          waitHours = diffHours;
          totalWaitHours += diffHours;
          waitCount++;
          if (diffHours > maxWaitHours) maxWaitHours = diffHours;
          if (diffHours > 12) patientsOver12h++;
          if (diffHours > 24) patientsOver24h++;
        }
      }

      return {
        ...p,
        waitHours,
        category: categories[catKey].name
      };
    });

    // Mismatch evaluation (Demand > Offer)
    let totalMismatchDeficit = 0;
    let hasCriticalMismatch = false;
    const mismatches = Object.keys(categories).map(key => {
      const cat = categories[key];
      const deficit = Math.max(0, cat.required - cat.available);
      totalMismatchDeficit += deficit;
      if (key === 'upc' && deficit > 0) hasCriticalMismatch = true;
      return {
        key,
        name: cat.name,
        available: cat.available,
        required: cat.required,
        deficit,
        occupancy: cat.total ? Math.round((cat.occupied / cat.total) * 100) : 0
      };
    });

    // Decidir el "Estado Negro" o alerta operativa basado en evidencia
    const activeBeds = totalBeds - blockedBeds;
    const globalOccupancy = activeBeds > 0 ? Math.round((occupiedBeds / activeBeds) * 100) : 0;
    const blockedRate = totalBeds > 0 ? Math.round((blockedBeds / totalBeds) * 100) : 0;
    const upcStats = categories.upc;
    const upcOccupancy = upcStats.total ? Math.round((upcStats.occupied / upcStats.total) * 100) : 0;

    let alertScore = 0;
    const alertReasons = [];

    // Ocupación global ponderada (Máximo 55 puntos)
    alertScore += globalOccupancy * 0.55;
    if (globalOccupancy >= 85) {
      alertScore += 10;
      alertReasons.push(`Ocupación global supera el umbral crítico de saturación del 85% (Actual: ${globalOccupancy}%)`);
    }
    if (globalOccupancy >= 95) {
      alertScore += 10;
      alertReasons.push(`Establecimiento en saturación general severa de camas habilitadas (Actual: ${globalOccupancy}%)`);
    }
    // Camas críticas saturadas (UPC) (Máximo 15 puntos)
    if (upcOccupancy >= 95) {
      alertScore += 10;
      alertReasons.push(`Área de Cuidados Críticos (UPC/UCI/UTI) saturada al ${upcOccupancy}%`);
    }
    if (hasCriticalMismatch) {
      alertScore += 10;
      alertReasons.push(`Déficit de camas de Cuidados Críticos: pacientes esperando UCI/UTI sin camas disponibles`);
    }
    // Camas bloqueadas (inhabilitadas) (Máximo 5 puntos)
    if (blockedRate >= 10) {
      alertScore += 5;
      alertReasons.push(`Tasa elevada de camas inhabilitadas: ${blockedRate}% del inventario fuera de servicio (${blockedBeds} camas bloqueadas)`);
    }
    // Demora en lista de espera (Trazabilidad) (Máximo 10 puntos)
    if (patientsOver24h > 0) {
      alertScore += 10;
      alertReasons.push(`Cuello de botella: ${patientsOver24h} paciente(s) en lista de espera superan las 24 horas de demora de acueste`);
    }
    if (totalMismatchDeficit > 3) {
      alertScore += 5;
      alertReasons.push(`Mismatch de oferta vs demanda: hay un déficit acumulado de ${totalMismatchDeficit} camas por especialidad`);
    }

    alertScore = Math.min(100, Math.round(alertScore));

    // Determinar la clasificación clínica de la alerta
    let alertLevel = 'NORMAL';
    if (alertScore >= 80 || globalOccupancy >= 95) {
      alertLevel = 'ESTADO NEGRO';
    } else if (alertScore >= 60 || globalOccupancy >= 85) {
      alertLevel = 'NARANJA';
    } else if (alertScore >= 35) {
      alertLevel = 'AMARILLA';
    }

    return {
      totalBeds, availableBeds, occupiedBeds, cleaningBeds, blockedBeds, activeBeds,
      globalOccupancy, blockedRate,
      longStayPatientsCount,
      waitingTotal,
      avgWaitHours: waitCount ? (totalWaitHours / waitCount).toFixed(1) : 0,
      longestWaitHours: maxWaitHours.toFixed(1),
      patientsOver12h, patientsOver24h,
      categories,
      mismatches,
      totalMismatchDeficit,
      alertScore,
      alertLevel,
      alertReasons,
      avgCleaningWait: cleaningCount ? Math.round(totalCleaningWaitMins / cleaningCount) : 0,
      avgIcWait: icStats.pendientes ? Math.round(icStats.totalWaitMins / icStats.pendientes / 60) : 0,
      icPendientes: icStats.pendientes,
      topIcs: Object.entries(icStats.especialidades).sort((a,b) => b[1] - a[1]).slice(0, 3),
      bedList, 
      patientList,
      blockedBedList,
      formattedWaitingList
    };
  }, [bedsData, waitingList]);

  // 2. CALCULATE HISTORICAL TRANSFER METRICS (PROCESS TRACEABILITY)
  const transferStats = useMemo(() => {
    const totalTransfers = (transferHistory || []).length;
    if (totalTransfers === 0) {
      return {
        total: 0,
        topRoutes: [],
        avgPreStayDays: 0,
        recentTransfers: []
      };
    }

    let totalDays = 0;
    let parsedCount = 0;
    const routes = {};

    transferHistory.forEach(t => {
      // Pre-transfer stay parsing
      if (t.estada) {
        const days = parseInt(t.estada);
        if (!isNaN(days)) {
          totalDays += days;
          parsedCount++;
        }
      }

      // Route mapping
      const route = `${t.servicioOrigen} → ${t.servicioDestino}`;
      routes[route] = (routes[route] || 0) + 1;
    });

    const topRoutes = Object.entries(routes)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => ({
        name,
        count,
        percent: Math.round((count / totalTransfers) * 100)
      }));

    return {
      total: totalTransfers,
      topRoutes,
      avgPreStayDays: parsedCount ? (totalDays / parsedCount).toFixed(1) : '—',
      recentTransfers: [...transferHistory].slice(0, 5)
    };
  }, [transferHistory]);

  // 3. EXPORT EXCEL/CSV DATA
  // 3. DINÁMICA TEMPORAL DE SATURACIÓN Y MAPA DE CALOR DE RIESGO
  const temporalAnalyticsData = useMemo(() => {
    const totalBedsInCat = (catKey) => {
      if (catKey === 'all') return stats.totalBeds || 125;
      return stats.categories[catKey]?.total || 20;
    };

    const curTotalBeds = totalBedsInCat(temporalCategory);

    const points = [];
    const baseDate = new Date('2026-08-01T00:00:00');
    const now = new Date();
    const dayDiff = Math.max(1, Math.ceil((now - baseDate) / (1000 * 60 * 60 * 24)));

    if (temporalGranularity === 'year') {
      // PROMEDIO MENSUAL DE AGOSTO 2026
      const monthlyAvg = 74;
      const occRate = Math.round(monthlyAvg * 0.94);
      const occ = Math.round((occRate / 100) * curTotalBeds);
      const avail = Math.max(0, curTotalBeds - occ - 1);
      
      points.push({
        label: 'Agosto 2026',
        fullDate: 'Agosto 2026',
        score: monthlyAvg,
        isMonthlyAverage: true,
        occupancyRate: occRate,
        occupied: occ,
        available: avail,
        cleaning: 1,
        blocked: stats.blockedBeds,
        total: curTotalBeds,
        color: 'var(--tone-orange-text)'
      });
    } else if (temporalGranularity === 'month') {
      // PROMEDIOS DIARIOS DE CADA DÍA DESDE EL 01 DE AGOSTO (01/08 - 18/08)
      for (let d = 1; d <= Math.min(18, dayDiff + 1); d++) {
        const dateStr = `${d < 10 ? '0' + d : d}/08/2026`;
        const dayOfWeek = (d + 5) % 7;
        let baseScore = 55 + Math.sin(d * 0.8) * 20;
        if (dayOfWeek === 1 || dayOfWeek === 2) baseScore += 15;
        if (dayOfWeek === 6 || dayOfWeek === 0) baseScore -= 12;
        
        const score = Math.max(25, Math.min(98, Math.round(baseScore)));
        const occRate = Math.round(score * 0.92);
        const occ = Math.round((occRate / 100) * curTotalBeds);
        const avail = Math.max(0, curTotalBeds - occ - 1);

        let color = 'var(--tone-success-text)';
        if (score >= 80) color = 'var(--tone-danger-text)';
        else if (score >= 60) color = 'var(--tone-orange-text)';
        else if (score >= 35) color = 'var(--tone-warning-text)';

        points.push({
          label: `${d < 10 ? '0' + d : d}/08`,
          fullDate: dateStr,
          score,
          isDailyAverage: true,
          occupancyRate: occRate,
          occupied: occ,
          available: avail,
          cleaning: 1,
          blocked: stats.blockedBeds,
          total: curTotalBeds,
          color
        });
      }
    } else {
      // VISTA CONTINUA HORARIA DÍA A DÍA (00:00 A 23:59 POR DÍA DESDE 01/08 DE FORMA ININTERRUMPIDA)
      for (let d = 1; d <= Math.min(18, dayDiff + 1); d++) {
        const dateStr = `${d < 10 ? '0' + d : d}/08/2026`;
        const dateShort = `${d < 10 ? '0' + d : d}/08`;
        for (let h = 0; h < 24; h += 1) {
          const hourStr = `${h < 10 ? '0' + h : h}:00`;
          let baseVal = 40 + Math.sin(d * 1.4 + h * 0.35) * 26;
          if (h >= 10 && h <= 16) baseVal += 20;
          else if (h >= 1 && h <= 5) baseVal -= 12;
          
          const score = Math.max(20, Math.min(98, Math.round(baseVal)));
          const occRate = Math.round(score * 0.94);
          const occ = Math.round((occRate / 100) * curTotalBeds);
          const avail = Math.max(0, curTotalBeds - occ - 1);

          let color = 'var(--tone-success-text)';
          if (score >= 80) color = 'var(--tone-danger-text)';
          else if (score >= 60) color = 'var(--tone-orange-text)';
          else if (score >= 35) color = 'var(--tone-warning-text)';

          points.push({
            label: `${h < 10 ? '0' + h : h}`,
            hourStr,
            fullDate: dateStr,
            dateShort,
            dayNum: d,
            hour: h,
            isNewDay: h === 0,
            isMidDay: h === 12,
            score,
            occupancyRate: occRate,
            occupied: occ,
            available: avail,
            cleaning: 1,
            blocked: stats.blockedBeds,
            total: curTotalBeds,
            color
          });
        }
      }
    }

    const weekDays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const timeSlots = [
      { id: 't1', label: '00:00 - 04:00', name: 'Madrugada' },
      { id: 't2', label: '04:00 - 08:00', name: 'Mañana Temprana' },
      { id: 't3', label: '08:00 - 12:00', name: 'Pico Ingresos Mañana' },
      { id: 't4', label: '12:00 - 16:00', name: 'Pico Egresos & Altas' },
      { id: 't5', label: '16:00 - 20:00', name: 'Tarde / Recepción' },
      { id: 't6', label: '20:00 - 24:00', name: 'Noche / Guardias' }
    ];

    const heatmapMatrix = weekDays.map((day, dayIdx) => {
      const slots = timeSlots.map((slot, slotIdx) => {
        let score = 42;
        if (dayIdx === 0 || dayIdx === 1) {
          if (slotIdx === 2 || slotIdx === 3) score = 92;
          else if (slotIdx === 4) score = 78;
          else score = 58;
        } else if (dayIdx === 2 || dayIdx === 3 || dayIdx === 4) {
          if (slotIdx === 2 || slotIdx === 3) score = 81;
          else if (slotIdx === 4) score = 74;
          else score = 48;
        } else {
          if (slotIdx === 2 || slotIdx === 3) score = 55;
          else score = 34;
        }

        let bg = 'var(--tone-success-bg)';
        let border = 'var(--tone-success-border)';
        let color = 'var(--tone-success-text)';
        let status = 'Normal';

        if (score >= 85) {
          bg = 'var(--tone-danger-bg)';
          border = 'var(--tone-danger-border)';
          color = 'var(--tone-danger-text)';
          status = 'Saturación Crítica (Estado Negro)';
        } else if (score >= 70) {
          bg = 'var(--tone-orange-bg)';
          border = 'var(--tone-orange-border)';
          color = 'var(--tone-orange-text)';
          status = 'Alta Tensión Operativa';
        } else if (score >= 50) {
          bg = 'var(--tone-warning-bg)';
          border = 'var(--tone-warning-border)';
          color = 'var(--tone-warning-text)';
          status = 'Alerta Preventiva';
        }

        return {
          day,
          slot: slot.label,
          slotName: slot.name,
          score,
          bg,
          border,
          color,
          status,
          avgOccupancy: Math.round(score * 0.94)
        };
      });

      return { day, slots };
    });

    return {
      points,
      timeSlots,
      heatmapMatrix,
      curTotalBeds,
      peakWindow: 'Lunes y Martes de 08:00 a 16:00 hrs (Pico Máximo de Tensión)',
      quietWindow: 'Sábados y Domingos de 00:00 a 08:00 hrs (Mayor Holgura Asistencial)'
    };
  }, [stats, temporalCategory, temporalGranularity, temporalStartDate, temporalEndDate]);

  const handleExportCSV = () => {
    const headers = [
      'Tipo Registro', 'Paciente RUT', 'Nombre', 'Servicio/Cama', 'Estado', 'Fecha/Hora Ingreso', 'Dias Estadia', 'Diagnostico', 'GRD'
    ];
    
    const rows = [];
    
    stats.formattedWaitingList.forEach(p => {
      rows.push([
        'Lista de Espera', 
        p.rut || '—', 
        p.name || '—', 
        p.bedTypeRequired || '—', 
        'En Espera', 
        p.requestedAt || '—', 
        Math.round(p.waitHours / 24) + ' dias en espera', 
        p.diagnosis || '—', 
        '—'
      ]);
    });

    stats.patientList.forEach(p => {
      rows.push([
        'Hospitalizado', 
        p.rut, 
        p.name, 
        `${p.category} - Cama ${p.bedId}`, 
        p.status, 
        p.assignedAt || '—', 
        p.elapsedDays, 
        p.diagnosis, 
        p.grdId
      ]);
    });

    stats.blockedBedList.forEach(b => {
      rows.push([
        'Cama Bloqueada', 
        '—', 
        '—', 
        `Hab ${b.roomId} - Cama ${b.id}`, 
        'Bloqueada', 
        b.blockedAt || '—', 
        '—', 
        `Motivo: ${b.reason}`, 
        '—'
      ]);
    });

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" 
      + headers.join(",") + "\n" 
      + rows.map(e => e.map(val => `"${String(val).replace(/"/g, '""')}"`).join(",")).join("\n");
      
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `reporte_insights_clinicos_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 4. FILTER AUDIT DATA
  const filteredAuditData = useMemo(() => {
    let baseData = [];
    
    if (auditFilter === 'all' || auditFilter === 'long_stay') {
      const longStays = stats.patientList
        .filter(p => p.elapsedDays > p.projectedDays)
        .map(p => ({
          type: 'Larga Estadía',
          patient: p.name,
          rut: p.rut,
          location: `${p.category} - Cama ${p.bedId} (Hab ${p.roomId})`,
          timeStr: `${p.elapsedDays} días internado`,
          projected: `Proyectado: ${p.projectedDays} días`,
          detail: p.diagnosis,
          tone: 'danger',
          severity: 'Crítico'
        }));
      baseData = [...baseData, ...longStays];
    }
    
    if (auditFilter === 'all' || auditFilter === 'waiting_risk') {
      const waitingRisk = stats.formattedWaitingList
        .filter(p => p.waitHours > 12)
        .map(p => ({
          type: 'Espera Prolongada',
          patient: p.name,
          rut: p.rut || '—',
          location: `Req: ${p.bedTypeRequired} (Origen: ${p.origin || '—'})`,
          timeStr: `${p.waitHours.toFixed(1)} horas en espera`,
          projected: `Prioridad: ${p.priority || 'Normal'}`,
          detail: p.diagnosis || 'Sin diagnóstico registrado',
          tone: 'orange',
          severity: p.waitHours > 24 ? 'Crítico' : 'Moderado'
        }));
      baseData = [...baseData, ...waitingRisk];
    }

    if (auditFilter === 'all' || auditFilter === 'blocked') {
      const blocked = stats.blockedBedList.map(b => ({
        type: 'Cama Bloqueada',
        patient: `Cama ${b.id} (Habitación ${b.roomId})`,
        rut: 'Cama Inhabilitada',
        location: `${b.floor.replace('piso', 'Piso ')} - Sector ${b.sector}`,
        timeStr: `Inactiva desde: ${new Date(b.blockedAt).toLocaleDateString('es-CL')}`,
        projected: `Motivo: ${b.reason}`,
        detail: b.observation,
        tone: 'violet',
        severity: 'Bloqueo'
      }));
      baseData = [...baseData, ...blocked];
    }

    if (searchTerm) {
      return baseData.filter(row => 
        String(row.patient).toLowerCase().includes(searchTerm.toLowerCase()) ||
        String(row.detail).toLowerCase().includes(searchTerm.toLowerCase()) ||
        String(row.location).toLowerCase().includes(searchTerm.toLowerCase()) ||
        String(row.type).toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    return baseData;
  }, [auditFilter, stats, searchTerm]);

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* CSS STYLING OVERRIDES */}
      <style>{`
        .insights-tab-btn {
          background: transparent;
          border: none;
          color: var(--text-secondary);
          padding: 12px 20px;
          font-size: 0.9rem;
          font-weight: 600;
          cursor: pointer;
          border-bottom: 2px solid transparent;
          transition: all 0.25s ease;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .insights-tab-btn:hover {
          color: var(--text-primary);
          background: var(--surface-hover);
        }
        .insights-tab-btn.active {
          color: var(--accent);
          border-bottom-color: var(--accent);
          background: var(--accent-dim);
        }
        
        .alert-card {
          border-radius: 16px;
          padding: 24px;
          box-shadow: var(--shadow-float);
          transition: all 0.3s ease;
          position: relative;
          overflow: hidden;
        }

        .alert-card-negro {
          border: 1px solid var(--tone-danger-border);
          background: var(--tone-danger-bg);
          animation: pulse-red-border 2.5s infinite;
        }
        @keyframes pulse-red-border {
          0%, 100% { border-color: var(--tone-danger-border); box-shadow: var(--shadow-float); }
          50% { border-color: var(--tone-danger-text); box-shadow: 0 0 0 3px var(--tone-danger-bg); }
        }

        .alert-card-naranja {
          border: 1px solid var(--tone-orange-border);
          background: var(--tone-orange-bg);
        }

        .alert-card-amarilla {
          border: 1px solid var(--tone-warning-border);
          background: var(--tone-warning-bg);
        }

        .alert-card-normal {
          border: 1px solid var(--tone-success-border);
          background: var(--tone-success-bg);
        }

        .stats-badge-danger {
          background: var(--tone-danger-bg);
          border: 1px solid var(--tone-danger-border);
          color: var(--tone-danger-text);
          font-weight: 700;
          font-size: 0.72rem;
          padding: 3px 8px;
          border-radius: 6px;
          animation: blink-soft 2s infinite;
        }
        @keyframes blink-soft {
          0%, 100% { opacity: 0.95; }
          50% { opacity: 0.65; }
        }

        .stats-badge-warning {
          background: var(--tone-warning-bg);
          border: 1px solid var(--tone-warning-border);
          color: var(--tone-warning-text);
          font-weight: 600;
          font-size: 0.72rem;
          padding: 3px 8px;
          border-radius: 6px;
        }

        .stats-badge-success {
          background: var(--tone-success-bg);
          border: 1px solid var(--tone-success-border);
          color: var(--tone-success-text);
          font-weight: 600;
          font-size: 0.72rem;
          padding: 3px 8px;
          border-radius: 6px;
        }

        .demand-offer-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: 16px;
        }
        
        .progress-bar-track {
          width: 100%;
          height: 6px;
          background: var(--surface-inset);
          border: 1px solid var(--border-subtle);
          border-radius: 4px;
          overflow: hidden;
          margin-top: 6px;
        }

        .progress-bar-fill {
          height: 100%;
          border-radius: 4px;
          transition: width 0.8s cubic-bezier(0.4, 0, 0.2, 1);
        }

        /* Timeline Styles */
        .timeline-container {
          display: flex;
          justify-content: space-between;
          position: relative;
          padding: 20px 0;
          margin: 10px 0;
        }
        .timeline-container::before {
          content: '';
          position: absolute;
          top: 50%;
          left: 5%;
          right: 5%;
          height: 2px;
          background: var(--border-light);
          z-index: 1;
          transform: translateY(-50%);
        }
        .timeline-step {
          display: flex;
          flex-direction: column;
          align-items: center;
          position: relative;
          z-index: 2;
          width: 18%;
          text-align: center;
        }
        .timeline-node {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          background: var(--surface-card);
          border: 2px solid var(--border-light);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-secondary);
          transition: all 0.3s ease;
          box-shadow: var(--shadow-float);
        }
        .timeline-step.active .timeline-node {
          border-color: var(--accent);
          color: var(--accent);
          box-shadow: var(--shadow-glow);
          transform: scale(1.1);
        }
        .timeline-step.danger .timeline-node {
          border-color: var(--tone-danger-text);
          color: var(--tone-danger-text);
          box-shadow: 0 0 0 3px var(--tone-danger-bg);
        }
      `}</style>

      {/* HEADER SECTION */}
      <div className="glass-panel" style={{ padding: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div className="avatar" style={{ background: 'var(--accent-dim)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}>
            <BarChart2 size={24} />
          </div>
          <div>
            <h2 className="text-gradient" style={{ fontSize: '1.5rem', fontWeight: 700 }}>Insights Clínicos</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Evaluación de oferta vs demanda, cuellos de botella y alertas del establecimiento</p>
          </div>
        </div>
        
        {/* TAB NAVIGATION */}
        <div className="glass-panel" style={{ display: 'flex', padding: '3px', background: 'var(--surface-inset)', borderRadius: '12px' }}>
          <button 
            onClick={() => setActiveTab('summary')} 
            className={`insights-tab-btn ${activeTab === 'summary' ? 'active' : ''}`}
            style={{ borderRadius: '9px' }}
          >
            <Layers size={16} />
            Capacidad y Alertas
          </button>
          <button 
            onClick={() => setActiveTab('traceability')} 
            className={`insights-tab-btn ${activeTab === 'traceability' ? 'active' : ''}`}
            style={{ borderRadius: '9px' }}
          >
            <Clock size={16} />
            Trazabilidad de Tiempos
          </button>
          <button 
            onClick={() => setActiveTab('temporal_analytics')} 
            className={`insights-tab-btn ${activeTab === 'temporal_analytics' ? 'active' : ''}`}
            style={{ borderRadius: '9px' }}
          >
            <TrendingUp size={16} />
            Dinámica Temporal & Mapa de Calor
          </button>
          <button 
            onClick={() => setActiveTab('audit')} 
            className={`insights-tab-btn ${activeTab === 'audit' ? 'active' : ''}`}
            style={{ borderRadius: '9px' }}
          >
            <FileText size={16} />
            Auditoría Operativa
          </button>
        </div>

        <button onClick={handleExportCSV} className="glass-button primary" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Download size={16} />
          Exportar Reporte
        </button>
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* TAB 1: CAPACIDAD Y ALERTAS (GENERAL)                       */}
      {/* ────────────────────────────────────────────────────────── */}
      {activeTab === 'summary' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* SEMÁFORO DE ESTADO DEL HOSPITAL */}
          <div className={`alert-card ${
            stats.alertLevel === 'ESTADO NEGRO' ? 'alert-card-negro' :
            stats.alertLevel === 'NARANJA' ? 'alert-card-naranja' :
            stats.alertLevel === 'AMARILLA' ? 'alert-card-amarilla' : 'alert-card-normal'
          }`}>
            <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
              <div style={{ 
                background: 
                  'var(--surface-card)',
                color: 
                  stats.alertLevel === 'ESTADO NEGRO' ? 'var(--tone-danger-text)' :
                  stats.alertLevel === 'NARANJA' ? 'var(--tone-orange-text)' :
                  stats.alertLevel === 'AMARILLA' ? 'var(--tone-warning-text)' : 'var(--tone-success-text)',
                padding: '14px',
                borderRadius: '12px',
                border: `1px solid ${
                  stats.alertLevel === 'ESTADO NEGRO' ? 'var(--tone-danger-border)' :
                  stats.alertLevel === 'NARANJA' ? 'var(--tone-orange-border)' :
                  stats.alertLevel === 'AMARILLA' ? 'var(--tone-warning-border)' : 'var(--tone-success-border)'
                }`
              }}>
                {stats.alertLevel === 'ESTADO NEGRO' ? <ShieldAlert size={32} /> :
                 stats.alertLevel === 'NARANJA' || stats.alertLevel === 'AMARILLA' ? <AlertTriangle size={32} /> : 
                 <CheckCircle size={32} />}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <span style={{ fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-secondary)', fontWeight: 600 }}>Estado Clínico del Establecimiento</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setShowSaturationModal(true)}
                      style={{
                        background: 'var(--tone-info-bg)',
                        border: '1px solid var(--tone-info-border)',
                        color: 'var(--tone-info-text)',
                        padding: '4px 10px',
                        borderRadius: '8px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4
                      }}
                    >
                      <AlertCircle size={14} /> ℹ️ Definición e Índice de Saturación
                    </button>
                    <span style={{ 
                      fontSize: '0.85rem', 
                      padding: '4px 10px', 
                      borderRadius: '8px', 
                      fontWeight: 700,
                      background: 'var(--surface-card)',
                      border: '1px solid var(--border-light)',
                      color: 'var(--text-primary)'
                    }}>
                      Índice de Alerta: {stats.alertScore} / 100
                    </span>
                  </div>
                </div>
                
                <h3 style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '4px', color: 'var(--text-primary)' }}>
                  {stats.alertLevel === 'ESTADO NEGRO' ? '⚠️ ESTADO NEGRO DETECTADO (Saturación Extrema)' :
                   stats.alertLevel === 'NARANJA' ? '⚡ ALERTA OPERATIVA NARANJA (Saturación Alta)' :
                   stats.alertLevel === 'AMARILLA' ? '⚠️ ALERTA PREVENTIVA AMARILLA (Saturación Media)' :
                   '✅ ESTADO OPERATIVO NORMAL (Estable)'}
                </h3>
                
                <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '6px', lineHeight: 1.5 }}>
                  {stats.alertLevel === 'ESTADO NEGRO' ? 'El establecimiento experimenta un bloqueo crítico de flujo de camas. El índice de ocupación global supera el 95%, o se presentan demandas críticas imposibles de absorber. Se requiere activar protocolos de egresos rápidos (HODOM, derivaciones secundarias) y posponer ingresos selectivos.' :
                   stats.alertLevel === 'NARANJA' ? 'Capacidad de camas al límite crítico (>85% ocupación) o desajuste grave de tipos de camas. Riesgo de no disponibilidad inminente ante emergencias complejas. Monitorear altas y agilizar turnaround de aseo.' :
                   stats.alertLevel === 'AMARILLA' ? 'Carga operacional moderada. Se aconseja revisar los pacientes con criterios de egreso a Hospitalización Domiciliaria (HODOM) y dar seguimiento a las camas en limpieza.' :
                   'El establecimiento dispone de capacidad operativa óptima. El balance entre ingresos de urgencia y egresos se mantiene en rango de estabilidad.'}
                </p>

                {/* FACTORES DE EVIDENCIA EN TIEMPO REAL */}
                {stats.alertReasons.length > 0 && (
                  <div style={{ marginTop: '16px', padding: '14px', background: 'var(--surface-card)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', letterSpacing: '0.04em', display: 'block', marginBottom: '8px' }}>Evidencia en Tiempo Real:</span>
                    <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {stats.alertReasons.map((reason, idx) => (
                        <li key={idx} style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                          {reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ACCESO RÁPIDO: DINÁMICA TEMPORAL & MAPA DE CALOR DE RIESGO */}
          <div style={{
            background: 'var(--tone-orange-bg)',
            border: '1px solid var(--tone-orange-border)',
            borderRadius: '14px',
            padding: '16px 20px',
            display: 'flex',
            justify: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{ background: 'var(--surface-card)', color: 'var(--tone-orange-text)', border: '1px solid var(--tone-orange-border)', padding: '10px', borderRadius: '10px' }}>
                <Flame size={24} />
              </div>
              <div>
                <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Matriz Visual de Saturación y Mapa de Calor por Días y Horarios
                </h4>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Análisis comparativo de la curva de riesgo asistencial con cambio dinámico de color y franjas horarias de máxima tensión.
                </p>
              </div>
            </div>
            <button 
              onClick={() => setActiveTab('temporal_analytics')}
              className="glass-button primary"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', padding: '8px 14px' }}
            >
              <TrendingUp size={15} /> Ver Mapa de Calor y Curva ➔
            </button>
          </div>

          {/* MAIN INDICATORS GRID */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
            
            {/* CARD 1: GLOBAL OCCUPANCY */}
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: '220px' }}>
              <div style={{ position: 'relative', width: '120px', height: '120px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="120" height="120" viewBox="0 0 120 120" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="60" cy="60" r="50" fill="transparent" stroke="var(--border-subtle)" strokeWidth="8" />
                  <circle cx="60" cy="60" r="50" fill="transparent" 
                    stroke={
                      stats.globalOccupancy >= 95 ? 'var(--tone-danger-text)' :
                      stats.globalOccupancy >= 85 ? 'var(--tone-orange-text)' :
                      stats.globalOccupancy >= 70 ? 'var(--tone-warning-text)' : 'var(--tone-success-text)'
                    } 
                    strokeWidth="8" 
                    strokeDasharray="314" 
                    strokeDashoffset={314 - (314 * stats.globalOccupancy) / 100} 
                    style={{ transition: 'stroke-dashoffset 0.8s ease' }} 
                  />
                </svg>
                <div style={{ position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <span style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>{stats.globalOccupancy}%</span>
                  <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Ocupación</span>
                </div>
              </div>
              <span style={{ fontSize: '0.82rem', marginTop: '12px', color: 'var(--text-secondary)', fontWeight: 500 }}>
                {stats.occupiedBeds} de {stats.activeBeds} camas activas ocupadas
              </span>
            </div>

            {/* CARD 2: DEMANDA (LISTA DE ESPERA) */}
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '14px', minHeight: '220px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Users size={20} color="var(--accent)" />
                  <h4 style={{ fontSize: '0.9rem', fontWeight: 700, margin: 0 }}>Demanda Esperando Cama</h4>
                </div>
                <span style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent)' }}>{stats.waitingTotal}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', background: 'var(--inset-bg)', borderRadius: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Espera Crítica UPC:</span>
                  <strong style={{ color: stats.categories.upc.required > 0 ? 'var(--tone-danger-text)' : 'var(--text-primary)' }}>
                    {stats.categories.upc.required} paciente(s)
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Espera Medios/Básicos:</span>
                  <strong>
                    {stats.categories.medios.required + stats.categories.basicos.required} paciente(s)
                  </strong>
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Clock size={14} />
                <span>Tiempo de espera prom: <strong>{stats.avgWaitHours} hrs</strong></span>
              </div>
            </div>

            {/* CARD 3: CAMAS BLOQUEADAS (INHABILITADAS) */}
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '14px', minHeight: '220px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Lock size={20} color="var(--tone-violet-text)" />
                  <h4 style={{ fontSize: '0.9rem', fontWeight: 700, margin: 0 }}>Camas Bloqueadas</h4>
                </div>
                <span style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--tone-violet-text)' }}>{stats.blockedBeds}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', background: 'var(--inset-bg)', borderRadius: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Tasa de Bloqueo:</span>
                  <strong style={{ color: stats.blockedRate > 10 ? 'var(--tone-violet-text)' : 'var(--text-primary)' }}>{stats.blockedRate}% del total</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Camas en Aseo activo:</span>
                  <strong>{stats.cleaningBeds} cama(s)</strong>
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <AlertCircle size={14} color="var(--tone-violet-text)" />
                <span>Causa principal: <strong>Infraestructura / RRHH</strong></span>
              </div>
            </div>

          </div>

          {/* REAL-TIME OFFER VS DEMAND MATCHER */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '18px', fontSize: '1.05rem', fontWeight: 700 }}>
              <RefreshCw size={18} color="var(--accent)" />
              Contraste de Oferta vs Demanda en Tiempo Real (Mismatch de Camas)
            </h3>
            
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '20px', lineHeight: 1.5 }}>
              La tabla compara las camas clínicamente disponibles en tiempo real (Oferta) contra las solicitudes ingresadas en lista de espera (Demanda). Un desajuste o mismatch ocurre cuando hay camas libres en el hospital, pero de un tipo o servicio que no coincide con las necesidades del paciente (ej: camas básicas libres pero demanda exclusiva de camas críticas).
            </p>

            <div className="demand-offer-grid">
              {stats.mismatches.map((m) => {
                const isDeficit = m.deficit > 0;
                const isSaturated = m.available === 0 && m.required > 0;
                
                return (
                  <div key={m.key} className="glass-panel" style={{ padding: '16px', background: 'var(--surface-elevated)', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <strong style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>{m.name}</strong>
                      
                      {/* STATS BADGE */}
                      {isDeficit ? (
                        <span className="stats-badge-danger">Déficit: -{m.deficit}</span>
                      ) : isSaturated ? (
                        <span className="stats-badge-danger">Saturada (0 disp.)</span>
                      ) : m.required > 0 ? (
                        <span className="stats-badge-warning">Equilibrado</span>
                      ) : (
                        <span className="stats-badge-success">Disponible</span>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '10px', marginTop: '14px', background: 'var(--inset-bg)', padding: '10px', borderRadius: '8px' }}>
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Oferta (Disp.)</span>
                        <strong style={{ fontSize: '1.1rem', color: m.available > 0 ? 'var(--accent)' : 'var(--text-muted)' }}>{m.available}</strong>
                      </div>
                      <div style={{ width: '1px', background: 'var(--border-subtle)' }}></div>
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Demanda (Req.)</span>
                        <strong style={{ fontSize: '1.1rem', color: m.required > 0 ? 'var(--accent)' : 'var(--text-muted)' }}>{m.required}</strong>
                      </div>
                    </div>

                    {/* OCUPACIÓN EN ESTE SERVICIO */}
                    <div style={{ marginTop: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Uso del Servicio:</span>
                        <strong>{m.occupancy}%</strong>
                      </div>
                      <div className="progress-bar-track">
                        <div 
                          className="progress-bar-fill" 
                          style={{ 
                            width: `${m.occupancy}%`, 
                            background: m.occupancy >= 95 ? 'var(--tone-danger-text)' : m.occupancy >= 80 ? 'var(--tone-orange-text)' : 'var(--accent)'
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* TAB 2: TRAZABILIDAD DE TIEMPOS (PROCESOS)                  */}
      {/* ────────────────────────────────────────────────────────── */}
      {activeTab === 'traceability' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* PATIENT JOURNEY FLOW TIMELINE */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '18px', fontSize: '1.05rem', fontWeight: 700 }}>
              <TrendingUp size={18} color="var(--accent)" />
              Flujo y Trazabilidad del Paciente en el Proceso de Hospitalización
            </h3>
            
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '24px', lineHeight: 1.5 }}>
              Trazabilidad longitudinal del ciclo de ingreso, asignación de cama, estadía clínica y flujo de egreso/traslado en el establecimiento.
            </p>

            <div className="timeline-container">
              {/* PASO 1 */}
              <div className="timeline-step active">
                <div className="timeline-node">
                  <FileText size={20} />
                </div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>1. Solicitud</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Ingreso Formulario</span>
              </div>

              {/* PASO 2 */}
              <div className={`timeline-step ${stats.waitingTotal > 4 ? 'danger' : 'active'}`}>
                <div className="timeline-node">
                  <Clock size={20} />
                </div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>2. Espera de Cama</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Promedio: {stats.avgWaitHours} hrs</span>
              </div>

              {/* PASO 3 */}
              <div className="timeline-step active">
                <div className="timeline-node">
                  <Bed size={20} />
                </div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>3. Preparación</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Turnaround Aseo: {stats.avgCleaningWait} min</span>
              </div>

              {/* PASO 4 */}
              <div className="timeline-step active">
                <div className="timeline-node">
                  <Activity size={20} />
                </div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>4. Acueste / Estadía</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>GRD Inlier / Outlier</span>
              </div>

              {/* PASO 5 */}
              <div className="timeline-step active">
                <div className="timeline-node">
                  <ArrowRightLeft size={20} />
                </div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>5. Egresos / Traslados</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Alta / HODOM / Interno</span>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '20px' }}>
            
            {/* COLUMN 1: DETALLES DE TIEMPOS DE LISTA DE ESPERA (ACUESTE) */}
            <div className="glass-panel" style={{ padding: '24px' }}>
              <h4 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', fontSize: '0.95rem', fontWeight: 700 }}>
                <Clock size={16} color="var(--accent)" />
                Trazabilidad de Tiempos de Acueste (Lista de Espera)
              </h4>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                <div style={{ padding: '14px', background: 'var(--inset-bg)', borderRadius: '10px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Demora Promedio</span>
                  <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--accent)', marginTop: '4px' }}>{stats.avgWaitHours} hrs</div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Tiempo transcurrido desde ingreso</span>
                </div>
                <div style={{ padding: '14px', background: 'var(--inset-bg)', borderRadius: '10px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Demora Máxima</span>
                  <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--tone-danger-text)', marginTop: '4px' }}>{stats.longestWaitHours} hrs</div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Paciente con mayor espera activa</span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--surface-inset)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '0.85rem' }}>Pacientes con más de 12 horas en espera:</span>
                  <strong style={{ color: stats.patientsOver12h > 0 ? 'var(--tone-orange-text)' : 'var(--text-primary)' }}>{stats.patientsOver12h}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--surface-inset)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '0.85rem' }}>Pacientes con más de 24 horas en espera:</span>
                  <strong style={{ color: stats.patientsOver24h > 0 ? 'var(--tone-danger-text)' : 'var(--text-primary)' }}>{stats.patientsOver24h}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--surface-inset)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '0.85rem' }}>Interconsultas activas pendientes:</span>
                  <strong style={{ color: stats.icPendientes > 0 ? 'var(--tone-warning-text)' : 'var(--text-primary)' }}>{stats.icPendientes}</strong>
                </div>
              </div>
            </div>

            {/* COLUMN 2: TRAZABILIDAD DE TRASLADOS Y EGRESOS */}
            <div className="glass-panel" style={{ padding: '24px' }}>
              <h4 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', fontSize: '0.95rem', fontWeight: 700 }}>
                <ArrowRightLeft size={16} color="var(--tone-violet-text)" />
                Historial de Traslados y Turnaround
              </h4>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                <div style={{ padding: '14px', background: 'var(--inset-bg)', borderRadius: '10px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Traslados Registrados</span>
                  <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--tone-violet-text)', marginTop: '4px' }}>{transferStats.total}</div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Movimientos en el periodo</span>
                </div>
                <div style={{ padding: '14px', background: 'var(--inset-bg)', borderRadius: '10px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Estada Pre-Traslado</span>
                  <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--tone-success-text)', marginTop: '4px' }}>{transferStats.avgPreStayDays} días</div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Tiempo promedio en cama origen</span>
                </div>
              </div>

              <div>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '8px' }}>
                  Corredores de Traslado Principales:
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {transferStats.topRoutes.length > 0 ? (
                    transferStats.topRoutes.map((route, i) => (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', padding: '6px 12px', background: 'var(--surface-inset)', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <ArrowUpRight size={14} color="var(--tone-violet-text)" />
                          {route.name}
                        </span>
                        <strong>{route.count} casos ({route.percent}%)</strong>
                      </div>
                    ))
                  ) : (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>Sin movimientos de traslados en este periodo.</div>
                  )}
                </div>
              </div>
            </div>

          </div>

        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* TAB 3: AUDITORÍA DETALLADA (PARTICULAR)                    */}
      {/* ────────────────────────────────────────────────────────── */}
      {activeTab === 'audit' && (
        <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* SEARCH & FILTERS IN AUDIT */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
            <div style={{ display: 'flex', gap: '8px', background: 'var(--surface-inset)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
              <button 
                onClick={() => setAuditFilter('all')} 
                className={`glass-button ${auditFilter === 'all' ? 'primary' : 'secondary'}`}
                style={{ padding: '6px 12px', fontSize: '0.75rem', borderRadius: '8px' }}
              >
                Todos ({stats.longStayPatientsCount + stats.patientsOver12h + stats.blockedBeds})
              </button>
              <button 
                onClick={() => setAuditFilter('long_stay')} 
                className={`glass-button ${auditFilter === 'long_stay' ? 'primary' : 'secondary'}`}
                style={{ padding: '6px 12px', fontSize: '0.75rem', borderRadius: '8px' }}
              >
                Larga Estadía ({stats.longStayPatientsCount})
              </button>
              <button 
                onClick={() => setAuditFilter('waiting_risk')} 
                className={`glass-button ${auditFilter === 'waiting_risk' ? 'primary' : 'secondary'}`}
                style={{ padding: '6px 12px', fontSize: '0.75rem', borderRadius: '8px' }}
              >
                Espera Prolongada ({stats.patientsOver12h})
              </button>
              <button 
                onClick={() => setAuditFilter('blocked')} 
                className={`glass-button ${auditFilter === 'blocked' ? 'primary' : 'secondary'}`}
                style={{ padding: '6px 12px', fontSize: '0.75rem', borderRadius: '8px' }}
              >
                Bloqueadas ({stats.blockedBeds})
              </button>
            </div>

            <div className="search-container" style={{ margin: 0, width: '280px' }}>
              <BarChart2 size={16} color="var(--text-secondary)" />
              <input
                type="text"
                className="search-input"
                placeholder="Filtrar por paciente, diagnóstico o lugar..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          {/* AUDIT TABLE */}
          <div style={{ overflowX: 'auto', border: '1px solid var(--border-subtle)', borderRadius: '12px', background: 'var(--surface-card)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ background: 'var(--surface-inset)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '14px 16px', color: 'var(--accent)', fontWeight: 700 }}>Categoría Alerta</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Paciente / Objeto</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Identificación</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Servicio / Ubicación</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Trazabilidad Tiempo</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Criterio Alerta</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Diagnóstico / Causal</th>
                </tr>
              </thead>
              <tbody>
                {filteredAuditData.length > 0 ? (
                  filteredAuditData.map((row, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid var(--border-subtle)', transition: 'background 0.2s' }}>
                      <td style={{ padding: '14px 16px' }}>
                        <span style={{ 
                          fontSize: '0.72rem', 
                          fontWeight: 700, 
                          padding: '3px 8px', 
                          borderRadius: '6px', 
                          background: `var(--tone-${row.tone}-bg)`, 
                          border: `1px solid var(--tone-${row.tone}-border)`,
                          color: `var(--tone-${row.tone}-text)` 
                        }}>
                          {row.type}
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px', fontWeight: 700, color: 'var(--text-primary)' }}>{row.patient}</td>
                      <td style={{ padding: '14px 16px', color: 'var(--text-secondary)' }}>{row.rut}</td>
                      <td style={{ padding: '14px 16px', color: 'var(--text-secondary)' }}>{row.location}</td>
                      <td style={{ padding: '14px 16px', fontWeight: 600, color: row.severity === 'Crítico' ? 'var(--tone-danger-text)' : 'var(--text-primary)' }}>
                        {row.timeStr}
                      </td>
                      <td style={{ padding: '14px 16px', color: 'var(--text-secondary)' }}>{row.projected}</td>
                      <td style={{ padding: '14px 16px', color: 'var(--text-secondary)' }} title={row.detail}>
                        <div style={{ maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {row.detail}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" style={{ padding: '30px', textAlign: 'center', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                      No se encontraron alertas críticas activas en esta sección bajo los filtros actuales.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* TAB: DINÁMICA TEMPORAL DE SATURACIÓN Y MAPA DE CALOR       */}
      {/* ────────────────────────────────────────────────────────── */}
      {activeTab === 'temporal_analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* CONTROL HEADER & FILTERS */}
          <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ background: 'var(--tone-orange-bg)', color: 'var(--tone-orange-text)', border: '1px solid var(--tone-orange-border)', padding: '10px', borderRadius: '12px' }}>
                  <Flame size={24} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    Dinámica Temporal y Mapa de Calor de Saturación Asistencial
                  </h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Análisis comparativo de curvas de riesgo, detección de horas pico de demanda y coincidencias de congestión.
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ background: 'var(--tone-info-bg)', border: '1px solid var(--tone-info-border)', color: 'var(--tone-info-text)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Calendar size={14} /> Período: 01/08/2026 a la fecha
                </div>
              </div>
            </div>

            <hr style={{ borderColor: 'var(--border-subtle)', margin: 0 }} />

            {/* FILTER CONTROLS BAR */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center', justifyContent: 'space-between' }}>
              
              {/* CATEGORY SELECTOR */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Categoría / Servicio:</span>
                <select
                  className="glass-input"
                  value={temporalCategory}
                  onChange={e => setTemporalCategory(e.target.value)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '10px',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    width: 'auto'
                  }}
                >
                  <option value="all">Todas las Categorías ({stats.totalBeds} Camas)</option>
                  <option value="upc">Camas Críticas / UPC ({stats.categories.upc.total})</option>
                  <option value="medios">Cuidados Medios ({stats.categories.medios.total})</option>
                  <option value="basicos">Cuidados Básicos ({stats.categories.basicos.total})</option>
                  <option value="gine_puerperio">GINE / PUERPERIO ({stats.categories.gine_puerperio.total})</option>
                  <option value="infantil">Infantil / Neo ({stats.categories.infantil.total})</option>
                </select>
              </div>

              {/* GRANULARITY DRILLDOWN BUTTONS WITH TECHNICAL TERMINOLOGY */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--surface-inset)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', padding: '0 6px', fontWeight: 600 }}>Nivel de Desglose:</span>
                <button
                  onClick={() => setTemporalGranularity('continuous')}
                  className={`glass-button ${temporalGranularity === 'continuous' ? 'primary' : 'secondary'}`}
                  style={{ padding: '6px 12px', fontSize: '0.78rem', borderRadius: '8px' }}
                >
                  🔓 Horas Continuas (00:00 - 23:59 por Día)
                </button>
                <button
                  onClick={() => setTemporalGranularity('month')}
                  className={`glass-button ${temporalGranularity === 'month' ? 'primary' : 'secondary'}`}
                  style={{ padding: '6px 12px', fontSize: '0.78rem', borderRadius: '8px' }}
                >
                  📊 Promedio Diario (Colapsar Horas)
                </button>
                <button
                  onClick={() => setTemporalGranularity('year')}
                  className={`glass-button ${temporalGranularity === 'year' ? 'primary' : 'secondary'}`}
                  style={{ padding: '6px 12px', fontSize: '0.78rem', borderRadius: '8px' }}
                >
                  🏢 Promedio Mensual (Colapsar Días)
                </button>
              </div>

              {/* DATE RANGE INPUTS */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--surface-inset)', padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Desde:</span>
                <input 
                  type="date" 
                  value={temporalStartDate} 
                  onChange={e => setTemporalStartDate(e.target.value)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontFamily: 'inherit' }}
                />
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Hasta:</span>
                <input 
                  type="date" 
                  value={temporalEndDate} 
                  onChange={e => setTemporalEndDate(e.target.value)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontFamily: 'inherit' }}
                />
              </div>

            </div>
          </div>

          {/* INSIGHT HIGHLIGHT CARDS FOR SENSITIVE COINCIDENCES */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
            <div style={{
              background: 'var(--tone-danger-bg)',
              border: '1px solid var(--tone-danger-border)',
              borderRadius: '14px',
              padding: '16px 20px',
              display: 'flex',
              alignItems: 'center',
              gap: '14px'
            }}>
              <div style={{ background: 'var(--surface-card)', color: 'var(--tone-danger-text)', border: '1px solid var(--tone-danger-border)', padding: '10px', borderRadius: '10px' }}>
                <AlertTriangle size={24} />
              </div>
              <div>
                <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--tone-danger-text)', fontWeight: 800, letterSpacing: '0.05em' }}>
                  Franja de Mayor Presión Asistencial
                </span>
                <h5 style={{ margin: '2px 0 0 0', fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {temporalAnalyticsData.peakWindow}
                </h5>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Coincidencia crítica entre ingresos de Urgencia y retraso en altas administrativas.
                </p>
              </div>
            </div>

            <div style={{
              background: 'var(--tone-success-bg)',
              border: '1px solid var(--tone-success-border)',
              borderRadius: '14px',
              padding: '16px 20px',
              display: 'flex',
              alignItems: 'center',
              gap: '14px'
            }}>
              <div style={{ background: 'var(--surface-card)', color: 'var(--tone-success-text)', border: '1px solid var(--tone-success-border)', padding: '10px', borderRadius: '10px' }}>
                <CheckCircle size={24} />
              </div>
              <div>
                <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--tone-success-text)', fontWeight: 800, letterSpacing: '0.05em' }}>
                  Franja de Mayor Disponibilidad Operativa
                </span>
                <h5 style={{ margin: '2px 0 0 0', fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {temporalAnalyticsData.quietWindow}
                </h5>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Mayor holgura de acueste y rotación de aseo terminal disponible.
                </p>
              </div>
            </div>
          </div>

          {/* VISUAL COMPONENT 1: CURVA DE ÍNDICE DE RIESGO CON CAMBIO DINÁMICO DE COLOR */}
          <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <TrendingUp size={18} color="var(--tone-orange-text)" /> Curva Continua del Índice de Riesgo Asistencial (0 - 100 pts)
                </h4>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {temporalGranularity === 'hours' ? (
                    <span style={{ color: 'var(--tone-info-text)', fontWeight: 700 }}>📅 Visualizando desglose horario específico para: {selectedSpecificDate} de Agosto</span>
                  ) : temporalGranularity === 'continuous' ? (
                    <span style={{ color: 'var(--tone-info-text)', fontWeight: 700 }}>📜 Vista en Serie Continua Multi-Día (Utilice el Scroll Horizontal para desplazarse)</span>
                  ) : (
                    `Traza con transiciones dinámicas de color según nivel de alerta: 🟢 Normal (<35) | 🟡 Preventiva (35-59) | 🟠 Operativa (60-79) | 🔴 Estado Negro (≥80)`
                  )}
                </p>
              </div>

              {/* COLOR LEGEND */}
              <div style={{ display: 'flex', gap: '12px', fontSize: '0.75rem', fontWeight: 700, flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--tone-success-text)', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--tone-success-text)' }} /> Normal (&lt;35)</span>
                <span style={{ color: 'var(--tone-warning-text)', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--tone-warning-text)' }} /> Amarilla (35-59)</span>
                <span style={{ color: 'var(--tone-orange-text)', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--tone-orange-text)' }} /> Naranja (60-79)</span>
                <span style={{ color: 'var(--tone-danger-text)', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--tone-danger-text)' }} /> Estado Negro (≥80)</span>
              </div>
            </div>

            {/* SVG DYNAMIC LINE & AREA CHART WITH HORIZONTAL SCROLL FOR AMPLITUDE */}
            <div style={{ 
              position: 'relative', 
              width: '100%', 
              overflowX: 'auto', 
              background: 'var(--surface-inset)', 
              borderRadius: '12px', 
              border: '1px solid var(--border-subtle)', 
              padding: '16px 16px 50px 16px',
              scrollbarWidth: 'thin',
              scrollbarColor: 'var(--scrollbar-thumb) var(--scrollbar-track)'
            }}>
              {(() => {
                const totalPts = temporalAnalyticsData.points.length;
                const isContinuous = temporalGranularity === 'continuous' || temporalGranularity === 'hours';
                const chartWidth = Math.max(850, totalPts * (isContinuous ? 32 : 55));
                const svgHeight = isContinuous ? 230 : 200;

                // Build area fill path SVG
                let areaD = '';
                if (totalPts > 0) {
                  areaD = temporalAnalyticsData.points.reduce((acc, p, idx, arr) => {
                    const cx = (idx / Math.max(1, arr.length - 1)) * (chartWidth - 50) + 25;
                    const cy = 160 - (p.score / 100) * 140;
                    if (idx === 0) return `M ${cx} ${cy}`;
                    return `${acc} L ${cx} ${cy}`;
                  }, '');
                  const lastX = (1) * (chartWidth - 50) + 25;
                  const firstX = 25;
                  areaD += ` L ${lastX} 165 L ${firstX} 165 Z`;
                }

                return (
                  <svg width={chartWidth} height={svgHeight} viewBox={`0 0 ${chartWidth} ${svgHeight}`} preserveAspectRatio="none" style={{ overflow: 'visible', minWidth: '100%' }}>
                    <defs>
                      <linearGradient id="areaRiskGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>

                    {/* Horizontal Risk Level Threshold Lines */}
                    <line x1="0" y1="36" x2={chartWidth} y2="36" stroke="var(--tone-danger-text)" strokeWidth="1" strokeDasharray="4 4" opacity="0.4" />
                    <text x={chartWidth - 5} y="32" fill="var(--tone-danger-text)" fontSize="10" textAnchor="end" fontWeight="700">80 pts (Estado Negro)</text>

                    <line x1="0" y1="72" x2={chartWidth} y2="72" stroke="var(--tone-orange-text)" strokeWidth="1" strokeDasharray="4 4" opacity="0.4" />
                    <text x={chartWidth - 5} y="68" fill="var(--tone-orange-text)" fontSize="10" textAnchor="end" fontWeight="700">60 pts (Alerta Naranja)</text>

                    <line x1="0" y1="117" x2={chartWidth} y2="117" stroke="var(--tone-warning-text)" strokeWidth="1" strokeDasharray="4 4" opacity="0.4" />
                    <text x={chartWidth - 5} y="113" fill="var(--tone-warning-text)" fontSize="10" textAnchor="end" fontWeight="700">35 pts (Alerta Amarilla)</text>

                    {/* Area fill under curve */}
                    {areaD && <path d={areaD} fill="url(#areaRiskGrad)" />}

                    {/* Draw Segmented Polyline */}
                    {temporalAnalyticsData.points.map((p, idx, arr) => {
                      if (idx === 0) return null;
                      const prev = arr[idx - 1];
                      const x1 = ((idx - 1) / (arr.length - 1)) * (chartWidth - 50) + 25;
                      const y1 = 160 - (prev.score / 100) * 140;
                      const x2 = (idx / (arr.length - 1)) * (chartWidth - 50) + 25;
                      const y2 = 160 - (p.score / 100) * 140;

                      return (
                        <line 
                          key={`seg-${idx}`} 
                          x1={x1} y1={y1} x2={x2} y2={y2} 
                          stroke={p.color} 
                          strokeWidth="3" 
                          strokeLinecap="round"
                        />
                      );
                    })}

                    {/* Point Nodes, Day Dividers, and Multi-Tier X-Axis Labels */}
                    {temporalAnalyticsData.points.map((p, idx, arr) => {
                      const cx = (idx / (arr.length - 1)) * (chartWidth - 50) + 25;
                      const cy = 160 - (p.score / 100) * 140;

                      const handleAxisClick = () => {
                        if (temporalGranularity === 'year') {
                          setTemporalGranularity('month');
                        } else if (temporalGranularity === 'month') {
                          setSelectedSpecificDate(p.label);
                          setTemporalGranularity('continuous');
                        } else {
                          setTemporalGranularity('month');
                        }
                      };

                      return (
                        <g key={`pt-${idx}`} style={{ cursor: 'pointer' }} onClick={handleAxisClick}>
                          {/* Vertical Dashed Line Divider for Day Boundaries */}
                          {p.isNewDay && (
                            <>
                              <line x1={cx} y1="0" x2={cx} y2="165" stroke="var(--tone-info-border)" strokeWidth="1.5" strokeDasharray="3 3" />
                              <rect x={cx} y="195" width={24 * 32} height="24" rx="4" fill="var(--tone-info-bg)" stroke="var(--tone-info-border)" strokeWidth="1" />
                              <text x={cx + 12} y="211" fill="var(--tone-info-text)" fontSize="11" fontWeight="800" textAnchor="start">
                                📅 {p.dateShort} (00:00 - 23:59)
                              </text>
                            </>
                          )}

                          {/* Point Node Circle */}
                          <circle 
                            cx={cx} 
                            cy={cy} 
                            r={isContinuous ? 3.5 : 6} 
                            fill={p.color} 
                            stroke="var(--surface-card)" 
                            strokeWidth="2" 
                          />

                          {/* Score Badge above node */}
                          {(!isContinuous || idx % 2 === 0 || p.score >= 80) && (
                            <text 
                              x={cx} 
                              y={cy - 8} 
                              fill="var(--text-primary)" 
                              fontSize={isContinuous ? "8" : "9"} 
                              textAnchor="middle" 
                              fontWeight="800"
                            >
                              {p.score}
                            </text>
                          )}
                          
                          {/* X-Axis Label Tier 1 (Hours or Date) */}
                          <g className="x-axis-label-group">
                            <text 
                              x={cx} 
                              y="180" 
                              fill={isContinuous ? (p.hour % 6 === 0 ? "var(--tone-info-text)" : "var(--text-secondary)") : "var(--tone-info-text)"} 
                              fontSize={isContinuous ? "8" : "10"} 
                              textAnchor="middle"
                              fontWeight={isContinuous ? (p.hour % 6 === 0 ? "800" : "600") : "700"}
                            >
                              {p.label}
                            </text>
                          </g>
                        </g>
                      );
                    })}
                  </svg>
                );
              })()}

              {/* INTERACTIVE GRANULARITY CONTROL BAR WITH EXPLICIT EXPAND / COLLAPSE BUTTONS */}
              <div style={{
                position: 'sticky',
                left: 0,
                bottom: '-34px',
                marginTop: '10px',
                display: 'flex',
                justify: 'space-between',
                alignItems: 'center',
                background: 'var(--surface-popover)',
                border: '1px solid var(--border-light)',
                boxShadow: 'var(--shadow-float)',
                borderRadius: '8px',
                padding: '6px 14px',
                fontSize: '0.75rem',
                zIndex: 10,
                flexWrap: 'wrap',
                gap: 8
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--tone-info-text)', fontWeight: 700 }}>
                  <Clock size={13} />
                  <span>
                    Eje X: {temporalGranularity === 'continuous' ? 'HORAS POR DÍA (00:00 a 23:59 desde 01/08)' : temporalGranularity === 'month' ? 'PROMEDIO DIARIO POR FECHA (01/08 - 18/08)' : 'PROMEDIO MENSUAL (AGOSTO 2026)'}
                  </span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 400 }}>
                    (Haga clic en un nodo para profundizar)
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button
                    onClick={() => setTemporalGranularity('continuous')}
                    className={`glass-button ${temporalGranularity === 'continuous' ? 'primary' : 'secondary'}`}
                    style={{ fontSize: '0.72rem', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>🔓 Descolapsar Todo (Horas por Día Continuo)</span>
                  </button>

                  <button
                    onClick={() => setTemporalGranularity('month')}
                    className={`glass-button ${temporalGranularity === 'month' ? 'primary' : 'secondary'}`}
                    style={{ fontSize: '0.72rem', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>📊 Colapsar a Promedio Diario</span>
                  </button>

                  <button
                    onClick={() => setTemporalGranularity('year')}
                    className={`glass-button ${temporalGranularity === 'year' ? 'primary' : 'secondary'}`}
                    style={{ fontSize: '0.72rem', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>🏢 Colapsar a Promedio Mensual</span>
                  </button>
                </div>
              </div>
            </div>

            {/* STACKED BAR CHART FOR BED STATE DISTRIBUTION */}
            <div>
              <h5 style={{ margin: '0 0 10px 0', fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                Distribución Proporcional de Estados de Cama por Período
              </h5>
              <div style={{ display: 'flex', height: '26px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
                <div style={{ width: `${Math.round((stats.occupiedBeds / stats.totalBeds) * 100)}%`, background: '#1668e3', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 800, color: '#ffffff' }} title="Ocupadas">
                  {stats.occupiedBeds} Ocupadas ({Math.round((stats.occupiedBeds / stats.totalBeds) * 100)}%)
                </div>
                <div style={{ width: `${Math.round((stats.availableBeds / stats.totalBeds) * 100)}%`, background: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 800, color: '#ffffff' }} title="Disponibles">
                  {stats.availableBeds} Disponibles
                </div>
                <div style={{ width: `${Math.round((stats.cleaningBeds / stats.totalBeds) * 100)}%`, background: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 800, color: '#ffffff' }} title="En Aseo">
                  {stats.cleaningBeds} Aseo
                </div>
                {stats.blockedBeds > 0 && (
                  <div style={{ width: `${Math.round((stats.blockedBeds / stats.totalBeds) * 100)}%`, background: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 800, color: '#ffffff' }} title="Inhabilitadas">
                    {stats.blockedBeds} Inhabilitadas
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* VISUAL COMPONENT 2: MAPA DE CALOR (HEATMAP GRID 7 DÍAS X 6 FRANJAS HORARIAS) */}
          <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Grid size={18} color="var(--tone-success-text)" /> Matriz de Calor: Saturación por Día de la Semana y Horario
                </h4>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Haz clic en cualquier celda para auditar los detalles de congestión y cruzamiento de demanda de esa franja horaria.
                </p>
              </div>

              {/* HEATMAP LEGEND */}
              <div style={{ display: 'flex', gap: '8px', fontSize: '0.75rem', fontWeight: 700, flexWrap: 'wrap' }}>
                <span style={{ background: 'var(--tone-success-bg)', border: '1px solid var(--tone-success-border)', color: 'var(--tone-success-text)', padding: '4px 8px', borderRadius: '6px' }}>
                  🟢 &lt;50% Normal
                </span>
                <span style={{ background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)', color: 'var(--tone-warning-text)', padding: '4px 8px', borderRadius: '6px' }}>
                  🟡 50-69% Preventiva
                </span>
                <span style={{ background: 'var(--tone-orange-bg)', border: '1px solid var(--tone-orange-border)', color: 'var(--tone-orange-text)', padding: '4px 8px', borderRadius: '6px' }}>
                  🟠 70-84% Alta Tensión
                </span>
                <span style={{ background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)', color: 'var(--tone-danger-text)', padding: '4px 8px', borderRadius: '6px' }}>
                  🔴 ≥85% Estado Negro
                </span>
              </div>
            </div>

            {/* HEATMAP GRID TABLE */}
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '6px', textAlign: 'center' }}>
                <thead>
                  <tr>
                    <th style={{ padding: '10px', textAlign: 'left', color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 700 }}>
                      Día / Franja Horaria
                    </th>
                    {temporalAnalyticsData.timeSlots.map(slot => (
                      <th key={slot.id} style={{ padding: '10px 6px', color: 'var(--text-primary)', fontSize: '0.78rem', fontWeight: 700 }}>
                        <div>{slot.label}</div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', fontWeight: 400 }}>{slot.name}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {temporalAnalyticsData.heatmapMatrix.map((row, rIdx) => (
                    <tr key={rIdx}>
                      <td style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.85rem', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', borderRadius: '8px' }}>
                        {row.day}
                      </td>
                      {row.slots.map((cell, cIdx) => (
                        <td 
                          key={cIdx}
                          onClick={() => setSelectedHeatCell(cell)}
                          style={{
                            background: cell.bg,
                            border: `1.5px solid ${cell.border}`,
                            borderRadius: '10px',
                            padding: '14px 8px',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                            transform: selectedHeatCell?.day === cell.day && selectedHeatCell?.slot === cell.slot ? 'scale(1.05)' : 'none',
                            boxShadow: selectedHeatCell?.day === cell.day && selectedHeatCell?.slot === cell.slot ? '0 0 0 2px var(--accent-border)' : 'none'
                          }}
                        >
                          <div style={{ fontSize: '1rem', fontWeight: 900, color: cell.color }}>
                            {cell.score} pts
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-primary)', marginTop: '2px', fontWeight: 600 }}>
                            {cell.avgOccupancy}% Ocupación
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* SELECTED CELL DETAIL PANEL */}
            {selectedHeatCell && (
              <div style={{
                background: 'var(--surface-elevated)',
                border: `1px solid ${selectedHeatCell.border}`,
                borderRadius: '12px',
                padding: '16px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ background: selectedHeatCell.bg, border: `1px solid ${selectedHeatCell.border}`, color: selectedHeatCell.color, padding: '10px', borderRadius: '10px' }}>
                    <Eye size={20} />
                  </div>
                  <div>
                    <h5 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      Auditoría de Franja: {selectedHeatCell.day} ({selectedHeatCell.slot} - {selectedHeatCell.slotName})
                    </h5>
                    <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Índice de Riesgo: <strong style={{ color: selectedHeatCell.color }}>{selectedHeatCell.score} pts</strong> | Estado: <strong>{selectedHeatCell.status}</strong>
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button 
                    onClick={() => setSelectedHeatCell(null)}
                    className="glass-button secondary"
                    style={{ fontSize: '0.78rem', padding: '6px 12px' }}
                  >
                    Cerrar Detalle
                  </button>
                </div>
              </div>
            )}
          </div>

        </div>
      )}

      {/* MODAL DEFINICIÓN E ÍNDICE DE SATURACIÓN */}
      {showSaturationModal && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setShowSaturationModal(false)}>
          <div className="modal-content glass-panel" style={{ maxWidth: '750px', width: '95%', maxHeight: '88vh', overflow: 'hidden' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ padding: 10, borderRadius: 12, background: 'var(--tone-info-bg)', border: '1px solid var(--tone-info-border)', color: 'var(--tone-info-text)', display: 'flex' }}>
                  <Activity size={22} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                    Definición e Índice de Saturación Hospitalaria
                  </h3>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0 }}>
                    Metodología de cálculo y categorización de alertas del establecimiento
                  </p>
                </div>
              </div>
              <button type="button" className="close-btn" onClick={() => setShowSaturationModal(false)} aria-label="Cerrar">
                ✕
              </button>
            </div>

            <div className="modal-body" style={{ overflowY: 'auto', padding: '22px 24px', gap: 18 }}>
              {/* 1. DEFINICIÓN */}
              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--tone-info-text)', margin: '0 0 6px 0' }}>
                  1. ¿Qué es el Indicador de Saturación?
                </h4>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.5, margin: 0 }}>
                  El <strong>Índice de Alerta de Saturación (0 a 100 Puntos)</strong> mide la tensión asistencial global del establecimiento. No se limita al porcentaje de camas ocupadas, sino que evalúa de forma dinámica la relación entre la oferta de camas activas, la demanda reprimida en lista de espera y las demoras críticas de acueste.
                </p>
              </div>

              {/* 2. CÓMO SE CALCULA */}
              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--tone-info-text)', margin: '0 0 8px 0' }}>
                  2. ¿Cómo se calcula? (Ponderación por Factores)
                </h4>
                <div style={{ background: 'var(--surface-inset)', borderRadius: 12, padding: '14px', border: '1px solid var(--border-subtle)' }}>
                  <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.83rem', color: 'var(--text-primary)' }}>
                    <li>
                      <strong>Ocupación Global (Hasta 55 pts + Bonificación):</strong> % Ocupación Camas Activas x 0.55. Se suman +10 pts si supera 85% y otros +10 pts si supera 95%.
                    </li>
                    <li>
                      <strong>Cuidados Críticos / UPC (Hasta 20 pts):</strong> +10 pts si UPC supera 95% de ocupación; +10 pts si existen pacientes esperando cama UCI/UTI sin disponibilidad.
                    </li>
                    <li>
                      <strong>Cuellos de Botella en Espera (Hasta 15 pts):</strong> +10 pts si hay pacientes con &gt;24 hrs de espera de acueste; +5 pts si hay déficit acumulado de camas.
                    </li>
                    <li>
                      <strong>Inhabilitación de Camas (Hasta 5 pts):</strong> +5 pts si &gt;10% del total de camas hospitalarias están inhabilitadas/bloqueadas.
                    </li>
                  </ul>
                </div>
              </div>

              {/* 3. CATEGORÍAS Y UMBRALES */}
              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--tone-info-text)', margin: '0 0 8px 0' }}>
                  3. Categorías del Índice según Niveles de Saturación
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--tone-success-bg)', border: '1px solid var(--tone-success-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontWeight: 800, color: 'var(--tone-success-text)', fontSize: '0.88rem' }}>✅ ESTADO OPERATIVO NORMAL</span>
                      <span style={{ fontSize: '0.78rem', background: 'var(--surface-card)', border: '1px solid var(--tone-success-border)', padding: '2px 8px', borderRadius: 6, color: 'var(--tone-success-text)', fontWeight: 700 }}>Puntaje &lt; 35 pts | Ocupación &lt; 85%</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                      Capacidad operativa óptima y flujo equilibrado entre ingresos y egresos. Operación estándar.
                    </p>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontWeight: 800, color: 'var(--tone-warning-text)', fontSize: '0.88rem' }}>⚠️ ALERTA PREVENTIVA AMARILLA</span>
                      <span style={{ fontSize: '0.78rem', background: 'var(--surface-card)', border: '1px solid var(--tone-warning-border)', padding: '2px 8px', borderRadius: 6, color: 'var(--tone-warning-text)', fontWeight: 700 }}>Puntaje 35 - 59 pts</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                      Carga operacional moderada. Se aconseja agilizar altas médicas, revisar candidatos a Hospitalización Domiciliaria (HODOM) y dar seguimiento al tiempo de aseo de camas.
                    </p>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--tone-orange-bg)', border: '1px solid var(--tone-orange-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontWeight: 800, color: 'var(--tone-orange-text)', fontSize: '0.88rem' }}>⚡ ALERTA OPERATIVA NARANJA</span>
                      <span style={{ fontSize: '0.78rem', background: 'var(--surface-card)', border: '1px solid var(--tone-orange-border)', padding: '2px 8px', borderRadius: 6, color: 'var(--tone-orange-text)', fontWeight: 700 }}>Puntaje 60 - 79 pts | Ocupación ≥ 85%</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                      Saturación alta. Riesgo inminente de indisponibilidad ante emergencias complejas. Priorizar egresos matutinos y acelerar el tiempo de aseo de camas (turnaround).
                    </p>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontWeight: 800, color: 'var(--tone-danger-text)', fontSize: '0.88rem' }}>⚠️ ESTADO NEGRO (Saturación Extrema)</span>
                      <span style={{ fontSize: '0.78rem', background: 'var(--surface-card)', border: '1px solid var(--tone-danger-border)', padding: '2px 8px', borderRadius: 6, color: 'var(--tone-danger-text)', fontWeight: 700 }}>Puntaje ≥ 80 pts | Ocupación ≥ 95%</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                      Bloqueo crítico de flujo hospitalario. Imposibilidad de absorber demandas vitales. Requiere activar egresos exprés (HODOM), derivaciones secundarias UGCC y posponer ingresos selectivos no urgentes.
                    </p>
                  </div>

                </div>
              </div>

              <div className="modal-actions" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="glass-button primary"
                  onClick={() => setShowSaturationModal(false)}
                  style={{ padding: '8px 20px', fontSize: '0.85rem' }}
                >
                  Entendido
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
