import { useState, useEffect, useRef } from 'react';
import { Send, FileText, CheckCircle, User, Stethoscope, ArrowRightLeft, Activity, Search, X } from 'lucide-react';
import cie10Data from '../data/cie10.json';
import { SERVICIOS_SOLICITANTES, PREVISIONES, ESPECIALIDADES, ESPECIALIDADES_TRATANTES, COMUNAS_CHILE } from '../data/formData';
import { MEDICOS } from '../data/medicos';
import MultiSearchableSelect from './MultiSearchableSelect';
import { matchesSearch } from '../utils/search';
import { calculateAgeDetailed } from '../utils/age';
import { getPermissions } from '../utils/permissions';
import { toast } from 'sonner';

const DESTINOS = ['UCI', 'UTI', 'Cuidados Medios', 'Cuidados Básicos', 'GINE/PUERPERIO', 'Neonatología', 'Infantil'];
const SEXOS = ['—', 'Masculino', 'Femenino', 'Otro'];

const formatRut = (val) => {
  if (!val) return '';
  const clean = val.replace(/[^0-9kK]/g, '');
  if (clean.length <= 1) return clean;
  return `${clean.slice(0, -1)}-${clean.slice(-1).toUpperCase()}`;
};

/* ── SearchableSelect ─────────────────────────────── */
function SearchableSelect({ name, value, onChange, options, placeholder, allowFreeText }) {
  const [query, setQuery] = useState(value || '');
  const [prevValue, setPrevValue] = useState(value);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // Sync state during render when value prop changes externally
  if (value !== prevValue) {
    setPrevValue(value);
    setQuery(value || '');
  }

  useEffect(() => {
    const fn = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, []);

  const filtered = query.trim() === ''
    ? options
    : options.filter(o => matchesSearch(o, query));

  const handleInput = e => {
    setQuery(e.target.value);
    setOpen(true);
    if (allowFreeText) {
      onChange({ target: { name, value: e.target.value } });
    } else if (!e.target.value) {
      onChange({ target: { name, value: '' } });
    }
  };

  const handleSelect = opt => {
    setQuery(opt);
    onChange({ target: { name, value: opt } });
    setOpen(false);
  };

  const handleClear = () => {
    setQuery('');
    onChange({ target: { name, value: '' } });
  };

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <Search size={13} style={{ position: 'absolute', left: 11, color: 'var(--text-muted)', pointerEvents: 'none', flexShrink: 0 }} />
        <input
          value={query}
          onChange={handleInput}
          onFocus={() => setOpen(true)}
          placeholder={placeholder || 'Buscar...'}
          autoComplete="off"
          style={{
            width: '100%', background: 'var(--surface-input)', border: '1px solid var(--border-light)',
            borderRadius: 10, padding: '9px 32px 9px 32px', color: 'var(--text-primary)',
            fontFamily: 'var(--font)', fontSize: '0.86rem', outline: 'none', boxSizing: 'border-box',
            borderColor: open ? 'var(--accent)' : 'var(--border-light)',
            transition: 'border-color 0.16s ease',
          }}
        />
        {query && (
          <button type="button" onClick={handleClear} aria-label="Limpiar campo" style={{
            position: 'absolute', right: 10, background: 'none', border: 'none',
            color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: 2,
          }}><X size={13} /></button>
        )}
      </div>
      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 99999,
          background: 'var(--surface-popover)', border: '1px solid var(--border-light)',
          borderRadius: 10, maxHeight: 220, overflowY: 'auto', boxShadow: 'var(--shadow-high)',
        }}>
          {filtered.length === 0 ? (
            <div style={{ padding: '12px 14px', fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Sin resultados</div>
          ) : filtered.slice(0, 60).map((opt, i) => (
            <div key={i} onClick={() => handleSelect(opt)}
              style={{
                padding: '9px 14px', cursor: 'pointer', fontSize: '0.84rem',
                borderBottom: i < Math.min(filtered.length, 60) - 1 ? '1px solid var(--border-subtle)' : 'none',
                color: opt === value ? 'var(--accent)' : 'var(--text-primary)',
                fontWeight: opt === value ? 600 : 400,
                background: opt === value ? 'var(--accent-dim)' : 'transparent',
                transition: 'background-color 0.14s ease',
              }}
              onMouseOver={e => e.currentTarget.style.background = 'var(--surface-hover)'}
              onMouseOut={e => e.currentTarget.style.background = opt === value ? 'var(--accent-dim)' : 'transparent'}
            >
              {opt}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const SECTION_TONES = {
  info:    { text: 'var(--tone-info-text)',    bg: 'var(--tone-info-bg)',    border: 'var(--tone-info-border)' },
  warning: { text: 'var(--tone-warning-text)', bg: 'var(--tone-warning-bg)', border: 'var(--tone-warning-border)' },
  success: { text: 'var(--tone-success-text)', bg: 'var(--tone-success-bg)', border: 'var(--tone-success-border)' },
  violet:  { text: 'var(--tone-violet-text)',  bg: 'var(--tone-violet-bg)',  border: 'var(--tone-violet-border)' },
  primary: { text: 'var(--accent)',            bg: 'var(--accent-dim)',      border: 'var(--accent-border)' },
};

function SectionCard({ icon: Icon, title, children, tone = 'info', zIndex }) {
  const palette = SECTION_TONES[tone] || SECTION_TONES.info;
  return (
    <div style={{
      background: 'var(--surface-card)',
      border: '1px solid var(--border-subtle)',
      boxShadow: 'var(--shadow-float)',
      borderRadius: 12,
      overflow: 'visible',
      marginBottom: 10,
      position: zIndex !== undefined ? 'relative' : undefined,
      zIndex: zIndex,
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '10px 14px',
        borderBottom: '1px solid var(--border-subtle)',
        background: 'var(--surface-inset)',
        borderRadius: '12px 12px 0 0',
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          width: 24, height: 24, borderRadius: 7,
          background: palette.bg, border: `1px solid ${palette.border}`,
          color: palette.text, flexShrink: 0
        }}>
          <Icon size={13} />
        </div>
        <span style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-primary)' }}>{title}</span>
      </div>
      <div style={{ padding: '14px' }}>{children}</div>
    </div>
  );
}

function FieldLabel({ children }) {
  return <div style={{ fontSize: '0.64rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)', marginBottom: 4 }}>{children}</div>;
}

function GInput({ placeholder, value, onChange, name, type = 'text', readOnly, style, required, autoComplete }) {
  return (
    <input
      type={type} name={name} value={value} onChange={onChange} readOnly={readOnly}
      placeholder={placeholder} required={required}
      autoComplete={autoComplete}
      style={{
        width: '100%', background: readOnly ? 'var(--surface-inset)' : 'var(--surface-input)', border: '1px solid var(--border-light)',
        borderRadius: 8, padding: '8px 11px', color: 'var(--text-primary)',
        fontFamily: 'var(--font)', fontSize: '0.84rem', outline: 'none',
        opacity: readOnly ? 0.78 : 1, cursor: readOnly ? 'not-allowed' : 'text', boxSizing: 'border-box',
        ...style,
      }}
    />
  );
}

function GTextarea({ placeholder, value, onChange, name, rows = 2 }) {
  return (
    <textarea
      name={name} value={value} onChange={onChange} rows={rows} placeholder={placeholder}
      style={{
        width: '100%', background: 'var(--surface-input)', border: '1px solid var(--border-light)',
        borderRadius: 8, padding: '8px 11px', color: 'var(--text-primary)',
        fontFamily: 'var(--font)', fontSize: '0.84rem', outline: 'none', resize: 'vertical', boxSizing: 'border-box',
      }}
    />
  );
}

function GSelect({ name, value, onChange, options, placeholder }) {
  return (
    <select name={name} value={value} onChange={onChange} className="glass-input"
      style={{
        width: '100%', borderRadius: 8, padding: '8px 11px',
        color: value ? 'var(--text-primary)' : 'var(--text-muted)',
        fontFamily: 'var(--font)', fontSize: '0.84rem', boxSizing: 'border-box',
      }}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer', padding: '9px 12px', background: 'var(--surface-inset)', borderRadius: 10, border: '1px solid var(--border-subtle)' }}>
      <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-primary)' }}>{label}</span>
      <div onClick={onChange} style={{
        width: 40, height: 22, borderRadius: 11, position: 'relative', cursor: 'pointer', flexShrink: 0,
        background: checked ? 'var(--accent-solid)' : 'var(--border-strong)',
        transition: 'background-color 0.18s ease',
      }}>
        <div style={{
          position: 'absolute', top: 2, left: checked ? 20 : 2,
          width: 18, height: 18, borderRadius: '50%', background: '#ffffff',
          transition: 'left 0.18s ease', boxShadow: '0 1px 3px rgba(15,23,42,0.28)',
        }} />
      </div>
    </label>
  );
}

/* ── ReadOnly display field ─── */
function ReadOnlyField({ label, value }) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div style={{
        background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)',
        borderRadius: 8, padding: '8px 11px', color: value ? 'var(--text-primary)' : 'var(--text-muted)',
        fontSize: '0.84rem', fontStyle: value ? 'normal' : 'italic', minHeight: 20,
      }}>{value || 'Sin datos'}</div>
    </div>
  );
}

export default function SolicitudForm({ onSubmit, editingPatient, viewingPatient, currentUser, onUpdatePatient, onClose, onSwitchToEdit, onRequestIC }) {
  const isPublicUser = currentUser?.role === 'public';
  const perms = getPermissions(currentUser);
  const canEditWaiting = !isPublicUser && perms.edit_waiting_patient;
  const canRequestIC = !isPublicUser && perms.request_ic_waiting;
  const canEditDateTime = !isPublicUser && (perms.edit_waiting_patient || perms.create_solicitud);
  const patientData = editingPatient || viewingPatient;
  const isViewMode = !!viewingPatient && !editingPatient;
  const isEditMode = !!editingPatient;
  const [submitted, setSubmitted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // Superadmin: campos editables de fecha/hora para ingresos retroactivos
  const getInitialDateTime = () => {
    let d = new Date();
    if (patientData?.requestedAt) {
      const parsed = new Date(patientData.requestedAt);
      if (!isNaN(parsed.getTime())) {
        d = parsed;
      }
    }
    const pad = (num) => String(num).padStart(2, '0');
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`
    };
  };

  const initialDT = getInitialDateTime();
  const [customDate, setCustomDate] = useState(initialDT.date);
  const [customTime, setCustomTime] = useState(initialDT.time);

  const [ticketNumber, setTicketNumber] = useState('');
  const [aislamiento, setAislamiento] = useState(() => {
    if (patientData && patientData.aislamiento !== undefined) {
      if (typeof patientData.aislamiento === 'boolean') {
        return patientData.aislamiento ? ['Precaución de contacto'] : [];
      }
      if (Array.isArray(patientData.aislamiento)) {
        return patientData.aislamiento.filter(a => a && a !== 'Sin Precauciones' && a !== 'Requiere Aislamiento');
      }
      return [];
    }
    return [];
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const autocompleteRef = useRef(null);

  const [formData, setFormData] = useState(() => patientData ? {
    nombre: patientData.name || patientData.nombre || '',
    nombreSocial: patientData.nombreSocial || '',
    rut: formatRut(patientData.rut || ''),
    edad: patientData.age || '', sexo: patientData.sexo || '',
    fechaNacimiento: patientData.fechaNacimiento || '',
    prevision: patientData.prevision || '', comuna: patientData.comuna || '',
    dxPrincipal: patientData.dxPrincipal || '',
    dxCie10: patientData.dxCie10 || '', dxGrupo: patientData.dxGrupo || '',
    servicioSol: patientData.origin || '', medicoSol: patientData.medicoSol || '',
    especialidadMedico: patientData.especialidadMedico || '',
    especialidadTratante: Array.isArray(patientData.especialidadTratante) ? patientData.especialidadTratante : (patientData.especialidadTratante ? [patientData.especialidadTratante] : []),
    destino: patientData.bedTypeRequired || 'Cuidados Medios',
    requisitosUGP: patientData.requisitosUGP || '',
    reqEnfermeria: patientData.reqEnfermeria || '',
    procedimientosPendientes: patientData.procedimientosPendientes || '',
    hodom: patientData.hodom || false, trr: patientData.trr || false,
    hfc: patientData.hfc || false, ugcc: patientData.ugcc || false,
    paSist: patientData.paSist || '', paDiast: patientData.paDiast || '',
    frecCard: patientData.frecCard || '', frecResp: patientData.frecResp || '',
    temp: patientData.temp || '', satO2: patientData.satO2 || '',
    glicemia: patientData.glicemia || '', evaDolor: patientData.evaDolor || '',
  } : {
    nombre: '', nombreSocial: '', rut: '', edad: '', sexo: '', fechaNacimiento: '', prevision: '', comuna: '',
    dxPrincipal: '', dxCie10: '', dxGrupo: '',
    servicioSol: '', medicoSol: '', especialidadMedico: '', especialidadTratante: [], destino: 'Cuidados Medios',
    requisitosUGP: '', reqEnfermeria: '', procedimientosPendientes: '',
    hodom: false, trr: false, hfc: false, ugcc: false,
    paSist: '', paDiast: '', frecCard: '', frecResp: '', temp: '', satO2: '', glicemia: '', evaDolor: '',
  });

  const [secondaryCodes, setSecondaryCodes] = useState(
    patientData?.secondaryCodes || []
  );
  const [evolutions, setEvolutions] = useState(patientData?.evolutions || []);
  const [evolNote, setEvolNote] = useState('');

  const [prevPatientData, setPrevPatientData] = useState(patientData);

  if (patientData !== prevPatientData) {
    setPrevPatientData(patientData);

    let d = new Date();
    if (patientData?.requestedAt) {
      const parsed = new Date(patientData.requestedAt);
      if (!isNaN(parsed.getTime())) {
        d = parsed;
      }
    }
    const pad = (num) => String(num).padStart(2, '0');
    setCustomDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
    setCustomTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`);

    if (patientData) {
      setAislamiento(patientData.aislamiento !== undefined ? (typeof patientData.aislamiento === 'boolean' ? (patientData.aislamiento ? ['Precaución de contacto'] : []) : (Array.isArray(patientData.aislamiento) ? patientData.aislamiento.filter(a => a && a !== 'Sin Precauciones' && a !== 'Requiere Aislamiento') : [])) : []);
      setSecondaryCodes(patientData.secondaryCodes || []);
      setEvolutions(patientData.evolutions || []);
      setFormData({
        nombre: patientData.name || patientData.nombre || '',
        nombreSocial: patientData.nombreSocial || '',
        rut: formatRut(patientData.rut || ''),
        edad: patientData.age || '', sexo: patientData.sexo || '',
        fechaNacimiento: patientData.fechaNacimiento || '',
        prevision: patientData.prevision || '', comuna: patientData.comuna || '',
        dxPrincipal: patientData.dxPrincipal || '',
        dxCie10: patientData.dxCie10 || '', dxGrupo: patientData.dxGrupo || '',
        servicioSol: patientData.origin || '', medicoSol: patientData.medicoSol || '',
        especialidadMedico: patientData.especialidadMedico || '',
        especialidadTratante: Array.isArray(patientData.especialidadTratante) ? patientData.especialidadTratante : (patientData.especialidadTratante ? [patientData.especialidadTratante] : []),
        destino: patientData.bedTypeRequired || 'Cuidados Medios',
        requisitosUGP: patientData.requisitosUGP || '',
        reqEnfermeria: patientData.reqEnfermeria || '',
        procedimientosPendientes: patientData.procedimientosPendientes || '',
        hodom: patientData.hodom || false, trr: patientData.trr || false,
        hfc: patientData.hfc || false, ugcc: patientData.ugcc || false,
        paSist: patientData.paSist || '', paDiast: patientData.paDiast || '',
        frecCard: patientData.frecCard || '', frecResp: patientData.frecResp || '',
        temp: patientData.temp || '', satO2: patientData.satO2 || '',
        glicemia: patientData.glicemia || '', evaDolor: patientData.evaDolor || '',
      });
    } else {
      setAislamiento([]);
      setSecondaryCodes([]);
      setEvolutions([]);
      setFormData({
        nombre: '', nombreSocial: '', rut: '', edad: '', sexo: '', fechaNacimiento: '', prevision: '', comuna: '',
        dxPrincipal: '', dxCie10: '', dxGrupo: '',
        servicioSol: '', medicoSol: '', especialidadMedico: '', especialidadTratante: [], destino: 'Cuidados Medios',
        requisitosUGP: '', reqEnfermeria: '', procedimientosPendientes: '',
        hodom: false, trr: false, hfc: false, ugcc: false,
        paSist: '', paDiast: '', frecCard: '', frecResp: '', temp: '', satO2: '', glicemia: '', evaDolor: '',
      });
    }
  }

  useEffect(() => {
    const fn = e => { if (autocompleteRef.current && !autocompleteRef.current.contains(e.target)) setShowSuggestions(false); };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, []);

  const handleChange = e => {
    if (isViewMode) return;
    const { name, value, type, checked } = e.target;
    if (name === 'fechaNacimiento') {
      let calculatedYears = '';
      if (value) {
        const parts = value.split('-');
        if (parts.length === 3) {
          const birthYear = parseInt(parts[0], 10);
          const birthMonth = parseInt(parts[1], 10) - 1;
          const birthDay = parseInt(parts[2], 10);
          const birthDate = new Date(birthYear, birthMonth, birthDay);
          if (!isNaN(birthDate.getTime())) {
            const today = new Date();
            let years = today.getFullYear() - birthDate.getFullYear();
            let months = today.getMonth() - birthDate.getMonth();
            let days = today.getDate() - birthDate.getDate();
            if (days < 0) months -= 1;
            if (months < 0) years -= 1;
            calculatedYears = String(Math.max(0, years));
          }
        }
      }
      setFormData(prev => ({
        ...prev,
        fechaNacimiento: value,
        edad: calculatedYears
      }));
    } else if (name === 'rut') {
      setFormData(prev => ({ ...prev, rut: formatRut(value) }));
    } else {
      setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    }
  };

  const handleToggle = key => setFormData(prev => ({ ...prev, [key]: !prev[key] }));

  const handleSearchCie10 = e => {
    if (isViewMode) return;
    const val = e.target.value;
    setSearchTerm(val);
    if (val.length > 2) {
      const filtered = cie10Data.filter(i => matchesSearch(i.code, val) || matchesSearch(i.desc, val)).slice(0, 10);
      setSuggestions(filtered);
      setShowSuggestions(true);
    } else setShowSuggestions(false);
  };

  const handleSelectCie10 = item => {
    if (!formData.dxCie10) {
      setFormData(prev => ({ ...prev, dxCie10: item.code, dxGrupo: item.group }));
    } else if (secondaryCodes.length < 5 && !secondaryCodes.includes(item.code) && formData.dxCie10 !== item.code) {
      setSecondaryCodes(prev => [...prev, item.code]);
    }
    setSearchTerm('');
    setShowSuggestions(false);
  };

  const removeDiagnosis = code => {
    if (code === formData.dxCie10) {
      if (secondaryCodes.length > 0) {
        const newPrincipal = secondaryCodes[0];
        const newGroup = cie10Data.find(c => c.code === newPrincipal)?.group || '';
        setFormData(prev => ({ ...prev, dxCie10: newPrincipal, dxGrupo: newGroup }));
        setSecondaryCodes(prev => prev.slice(1));
      } else {
        setFormData(prev => ({ ...prev, dxCie10: '', dxGrupo: '' }));
      }
    } else {
      setSecondaryCodes(prev => prev.filter(c => c !== code));
    }
  };

  const addEvolution = () => {
    if (!evolNote.trim()) {
      toast.info("Por favor, escriba el texto de la evolución.");
      return;
    }
    const newEv = {
      id: Date.now().toString(),
      timestamp: new Date().toLocaleString('es-CL'),
      user: currentUser?.name || 'Dr(a). Tratante',
      role: currentUser?.role || 'Médico',
      note: evolNote.trim()
    };
    setEvolutions(prev => [newEv, ...prev]);
    setEvolNote('');
    toast.success("Evolución agregada a la solicitud");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isViewMode || isSaving) return;
    setSaveError(null);

    const missingFields = [];
    const getVal = (val) => String(val ?? '').trim();
    if (!getVal(formData.nombre)) missingFields.push('Nombre Completo');
    if (!getVal(formData.rut)) missingFields.push('RUT');
    if (!getVal(formData.servicioSol)) missingFields.push('Servicio Solicitante');
    if (!getVal(formData.destino)) missingFields.push('Destino (Unidad Requerida)');
    if (!getVal(formData.medicoSol)) missingFields.push('Médico Solicitante / Tratante');
    if (!getVal(formData.especialidadMedico)) missingFields.push('Especialidad del Médico');
    if (!getVal(formData.requisitosUGP)) missingFields.push('Requisitos de UGP');
    if (!formData.especialidadTratante || formData.especialidadTratante.length === 0) missingFields.push('Especialidad Tratante');
    if (!getVal(formData.sexo)) missingFields.push('Sexo');
    if (!getVal(formData.edad)) missingFields.push('Edad');
    if (!getVal(formData.fechaNacimiento)) missingFields.push('Fecha de Nacimiento');
    if (!getVal(formData.prevision)) missingFields.push('Previsión');
    if (!getVal(formData.comuna)) missingFields.push('Comuna');
    if (!getVal(formData.dxPrincipal)) missingFields.push('Descripción clínica del cuadro principal');
    if (!getVal(formData.dxCie10)) missingFields.push('Código CIE-10');
    if (!getVal(formData.dxGrupo)) missingFields.push('Grupo CIE-10');
    if (!getVal(formData.procedimientosPendientes)) missingFields.push('Procedimientos Pendientes');

    if (missingFields.length > 0) {
      toast.error(`Complete los campos obligatorios: ${missingFields.join(', ')}.`);
      return;
    }

    setIsSaving(true);
    try {
      // Helper para parsear la fecha de forma segura y evitar RangeError
      const getParsedEffectiveDate = () => {
        if (!canEditDateTime) {
          return (isEditMode && patientData?.requestedAt) ? new Date(patientData.requestedAt) : new Date();
        }
        if (!customDate || !customTime) {
          const fallback = (isEditMode && patientData?.requestedAt) ? new Date(patientData.requestedAt) : new Date();
          return isNaN(fallback.getTime()) ? new Date() : fallback;
        }
        const parsed = new Date(`${customDate}T${customTime}:00`);
        if (isNaN(parsed.getTime())) {
          const fallback = (isEditMode && patientData?.requestedAt) ? new Date(patientData.requestedAt) : new Date();
          return isNaN(fallback.getTime()) ? new Date() : fallback;
        }
        return parsed;
      };

      const effectiveDate = getParsedEffectiveDate();

      if (isEditMode && onUpdatePatient) {
        const evolWithSave = [{
          id: Date.now().toString(),
          timestamp: new Date().toLocaleString('es-CL'),
          user: currentUser?.name || 'Usuario',
          role: currentUser?.roleName || currentUser?.role || 'Profesional',
          note: '✏️ Datos de solicitud actualizados'
        }, ...evolutions];

        const updatedDiagnosisCodes = (() => {
          const codes = [];
          if (formData.dxCie10) {
            const desc = cie10Data.find(c => c.code === formData.dxCie10)?.desc || '';
            codes.push(`${formData.dxCie10} - ${desc}`);
          }
          secondaryCodes.forEach(code => {
            const desc = cie10Data.find(c => c.code === code)?.desc || '';
            codes.push(`${code} - ${desc}`);
          });
          return codes.length > 0 ? codes : (formData.dxPrincipal ? [formData.dxPrincipal] : patientData.diagnosis || []);
        })();

        const updateRes = await onUpdatePatient({
          ...patientData, ...formData, secondaryCodes, evolutions: evolWithSave,
          name: formData.nombre?.toUpperCase(),
          nombreSocial: formData.nombreSocial ? formData.nombreSocial.trim() : '',
          age: parseInt(formData.edad) || 0, origin: formData.servicioSol,
          bedTypeRequired: formData.destino, updatedAt: new Date().toISOString(),
          updatedBy: currentUser?.name || 'Usuario',
          requestedAt: effectiveDate.toISOString(),
          diagnosis: updatedDiagnosisCodes,
          fechaNacimiento: formData.fechaNacimiento,
          aislamiento: aislamiento
        });

        if (updateRes === false) {
          toast.error('Error al guardar las modificaciones.');
          setSaveError('⚠️ Error de sincronización: No se pudieron guardar las modificaciones en el servidor. Intente nuevamente.');
        } else {
          toast.success('Solicitud actualizada con éxito');
        }
        return;
      }

      // Determine priority based on selected destination and conditions
      let calculatedPriority = 3;
      if (formData.destino === 'UCI') calculatedPriority = 1;
      else if (formData.destino === 'UTI') calculatedPriority = 2;

      const generatedTicket = `REQ-${effectiveDate.toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 900) + 100}`;
      setTicketNumber(generatedTicket);

      const newPatient = {
        id: `W-${Date.now()}`,
        name: formData.nombre?.toUpperCase() || 'PACIENTE SIN NOMBRE',
        nombreSocial: formData.nombreSocial ? formData.nombreSocial.trim() : '',
        age: parseInt(formData.edad) || 0,
        fechaNacimiento: formData.fechaNacimiento,
        requestedAt: effectiveDate.toISOString(),
        diagnosis: (() => {
          const codes = [];
          if (formData.dxCie10) {
            const desc = cie10Data.find(c => c.code === formData.dxCie10)?.desc || '';
            codes.push(`${formData.dxCie10} - ${desc}`);
          }
          secondaryCodes.forEach(code => {
            const desc = cie10Data.find(c => c.code === code)?.desc || '';
            codes.push(`${code} - ${desc}`);
          });
          return codes.length > 0 ? codes : (formData.dxPrincipal ? [formData.dxPrincipal] : ['Sin diagnóstico principal']);
        })(),
        priority: calculatedPriority,
        origin: formData.servicioSol || 'Urgencia',
        bedTypeRequired: formData.destino || 'Cuidados Medios',
        ticket: generatedTicket,
        rut: formData.rut,
        sexo: formData.sexo,
        prevision: formData.prevision,
        comuna: formData.comuna,
        medicoSol: formData.medicoSol,
        especialidadMedico: formData.especialidadMedico,
        especialidadTratante: formData.especialidadTratante,
        requisitosUGP: formData.requisitosUGP,
        reqEnfermeria: formData.reqEnfermeria,
        procedimientosPendientes: formData.procedimientosPendientes,
        hodom: formData.hodom,
        trr: formData.trr,
        hfc: formData.hfc,
        ugcc: formData.ugcc,
        paSist: formData.paSist,
        paDiast: formData.paDiast,
        frecCard: formData.frecCard,
        frecResp: formData.frecResp,
        temp: formData.temp,
        satO2: formData.satO2,
        glicemia: formData.glicemia,
        evaDolor: formData.evaDolor,
        secondaryCodes: secondaryCodes,
        dxCie10: formData.dxCie10,
        dxGrupo: formData.dxGrupo,
        aislamiento: aislamiento,
        evolutions: [
          {
            id: Date.now().toString(),
            timestamp: (canEditDateTime ? effectiveDate : new Date()).toLocaleString('es-CL'),
            user: currentUser?.name || 'Sistema',
            role: currentUser?.role || 'Médico',
            note: canEditDateTime && effectiveDate.toDateString() !== new Date().toDateString()
              ? `🆕 Solicitud de cama ingresada al sistema (ingreso retroactivo: ${effectiveDate.toLocaleString('es-CL')})`
              : '🆕 Solicitud de cama ingresada al sistema.'
          }
        ]
      };

      if (onSubmit) {
        const submitSuccess = await onSubmit(newPatient);
        if (submitSuccess === false) {
          toast.error('Error al guardar la solicitud en el servidor.');
          setSaveError('⚠️ Error de conexión: No se pudo guardar la solicitud en la base de datos del servidor. Por favor verifique su señal e intente nuevamente.');
          return;
        }
      }
      toast.success(`Solicitud ingresada correctamente — Ticket #${generatedTicket}`);
      setSubmitted(true);
    } catch (err) {
      console.error('Error al guardar solicitud:', err);
      toast.error('Error inesperado al guardar la solicitud.');
      setSaveError('⚠️ Error inesperado al guardar la solicitud. Por favor intente nuevamente.');
    } finally {
      setIsSaving(false);
    }
  };

  const now = new Date();
  const getDisplayDT = () => {
    let d = now;
    if (patientData?.requestedAt) {
      const parsed = new Date(patientData.requestedAt);
      if (!isNaN(parsed.getTime())) {
        d = parsed;
      }
    }
    return {
      date: d.toLocaleDateString('es-CL'),
      time: d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })
    };
  };
  const displayDT = getDisplayDT();
  const displayDate = displayDT.date;
  const displayTime = displayDT.time;

  if (submitted) {
    return (
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        <div className="glass-panel" style={{ padding: 40, textAlign: 'center' }}>
          <CheckCircle size={64} style={{ margin: '0 auto 24px', color: 'var(--tone-success-text)' }} />
          <h2 style={{ fontSize: '1.85rem', fontWeight: 800, marginBottom: 14, color: 'var(--text-primary)' }}>¡Solicitud Enviada!</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 28 }}>Derivada a la <strong>Unidad de Gestión de Pacientes (UGP)</strong>.</p>
          <div className="glass-panel" style={{ background: 'var(--tone-info-bg)', borderColor: 'var(--tone-info-border)', padding: 24, marginBottom: 28 }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--tone-info-text)', textTransform: 'uppercase', fontWeight: 700 }}>Número de Solicitud</div>
            <div style={{ fontSize: '2.2rem', fontWeight: 800, fontFamily: 'monospace', letterSpacing: 2, marginTop: 8, color: 'var(--text-primary)' }}>{ticketNumber}</div>
          </div>
          <div style={{ display: 'flex', gap: 14, justifyContent: 'center' }}>
            <button className="glass-button primary" onClick={() => {
              setFormData({
                nombre: '', rut: '', edad: '', sexo: '', fechaNacimiento: '', prevision: '', comuna: '',
                dxPrincipal: '', dxCie10: '', dxGrupo: '',
                servicioSol: '', medicoSol: '', especialidadMedico: '',
                destino: 'Cuidados Medios', requisitosUGP: '', reqEnfermeria: '', procedimientosPendientes: '',
                hodom: false, trr: false, hfc: false, ugcc: false,
                paSist: '', paDiast: '', frecCard: '', frecResp: '', temp: '', satO2: '', glicemia: '', evaDolor: '',
              });
              setSecondaryCodes([]);
              setSearchTerm('');
              setSubmitted(false);
            }}>Registrar Nueva Solicitud</button>
            {onClose && <button className="glass-button" onClick={onClose}>Volver al Dashboard</button>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1350, margin: '0 auto', padding: '0 16px' }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12,
        background: 'var(--surface-card)', border: '1px solid var(--border-subtle)',
        borderRadius: 14, padding: '14px 20px', marginBottom: 16,
        boxShadow: 'var(--shadow-float)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            background: 'var(--tone-info-bg)', border: '1px solid var(--tone-info-border)',
            color: 'var(--tone-info-text)', borderRadius: 10, padding: 9, display: 'flex'
          }}>
            <FileText size={20} />
          </div>
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
              {isViewMode ? 'Detalles de Solicitud' : isEditMode ? 'Editar Solicitud' : 'Formulario de Solicitud de Cama'}
            </h2>
            {patientData && (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                <span style={{ color: 'var(--accent)', fontWeight: 700 }}>Ticket: {patientData.ticket || 'TKT-PENDIENTE'}</span>
                <span> · {formData.servicioSol || patientData.origin || 'Sin origen'}</span>
                {patientData.updatedBy && <span> · Últ. edición: {patientData.updatedBy}</span>}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {isViewMode && onSwitchToEdit && canEditWaiting && (
            <button type="button" className="glass-button primary"
              style={{ padding: '8px 16px', fontSize: '0.82rem' }}
              onClick={onSwitchToEdit}>
              ✏️ Editar
            </button>
          )}
          {!isViewMode && (
            <button
              type="button"
              className="glass-button"
              style={{ padding: '8px 14px', fontSize: '0.82rem', color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
              onClick={() => {
                const link = `${window.location.origin}/#solicitud-publica`;
                navigator.clipboard.writeText(link);
                toast.success('¡Enlace público copiado al portapapeles!');
              }}
              title="Copiar enlace público de solicitud para compartir"
            >
              🔗 Copiar Enlace Público
            </button>
          )}
          {canEditDateTime && !isViewMode ? (
            /* Superadmin/Gestor: campos editables para ingreso retroactivo */
            <>
              <div style={{ background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)', borderRadius: 10, padding: '6px 12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.58rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--tone-warning-text)' }}>📅 Fecha (Editable)</div>
                <input
                  type="date"
                  value={customDate}
                  onChange={e => setCustomDate(e.target.value)}
                  style={{
                    background: 'transparent', border: 'none', color: 'var(--tone-warning-text)',
                    fontFamily: 'var(--font)', fontSize: '0.84rem', fontWeight: 700,
                    outline: 'none', textAlign: 'center', width: '100%', cursor: 'pointer',
                  }}
                />
              </div>
              <div style={{ background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)', borderRadius: 10, padding: '6px 12px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.58rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--tone-warning-text)' }}>🕐 Hora (Editable)</div>
                <input
                  type="time"
                  value={customTime}
                  onChange={e => setCustomTime(e.target.value)}
                  style={{
                    background: 'transparent', border: 'none', color: 'var(--tone-warning-text)',
                    fontFamily: 'var(--font)', fontSize: '0.84rem', fontWeight: 700,
                    outline: 'none', textAlign: 'center', width: '100%', cursor: 'pointer',
                  }}
                />
              </div>
            </>
          ) : (
            /* Otros roles: fecha/hora actual de solo lectura */
            [{ label: 'FECHA', val: displayDate, icon: '📅' }, { label: 'HORA', val: displayTime, icon: '🕐' }].map(({ label, val, icon }) => (
              <div key={label} style={{ background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', borderRadius: 10, padding: '6px 14px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.6rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)' }}>{label}</div>
                <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--accent)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{icon} {val}</div>
              </div>
            ))
          )}
          {onClose && (
            <button type="button" className="close-btn" onClick={onClose} aria-label="Cerrar formulario">
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        {saveError && (
          <div role="alert" style={{
            background: 'var(--tone-danger-bg)',
            border: '1px solid var(--tone-danger-border)',
            borderRadius: 10,
            padding: '12px 16px',
            marginBottom: 16,
            color: 'var(--tone-danger-text)',
            fontSize: '0.84rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <span>{saveError}</span>
            <button type="button" onClick={() => setSaveError(null)} aria-label="Cerrar aviso" style={{ background: 'transparent', border: 'none', color: 'var(--tone-danger-text)', cursor: 'pointer', fontWeight: 700 }}>✕</button>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 12 }}>
          {/* Fila 1: 1. Datos del Paciente | 3. Gestión de la Derivación */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignItems: 'start', position: 'relative', zIndex: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* 1. DATOS DEL PACIENTE */}
              <SectionCard icon={User} title="1. Datos del Paciente" tone="info" zIndex={50}>
                {isViewMode ? (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr', gap: 10, marginBottom: 10 }}>
                      <ReadOnlyField label="Nombre Completo" value={formData.nombre} />
                      <ReadOnlyField label="RUT" value={formData.rut} />
                    </div>
                    {formData.nombreSocial && (
                      <div style={{ marginBottom: 10 }}>
                        <ReadOnlyField label="Nombre Social" value={formData.nombreSocial} />
                      </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.5fr 1fr', gap: 10, marginBottom: 10 }}>
                      <ReadOnlyField label="Fecha de Nacimiento" value={formData.fechaNacimiento ? new Date(formData.fechaNacimiento).toLocaleDateString('es-CL', { timeZone: 'UTC' }) : '—'} />
                      <ReadOnlyField label="Edad" value={calculateAgeDetailed(formData.fechaNacimiento) || (formData.edad ? `${formData.edad} años` : '—')} />
                      <ReadOnlyField label="Sexo" value={formData.sexo} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <ReadOnlyField label="Previsión del Paciente" value={formData.prevision} />
                      <ReadOnlyField label="Comuna de Residencia" value={formData.comuna} />
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr', gap: 10, marginBottom: 10 }}>
                      <div><FieldLabel>Nombre Completo <span style={{ color: '#ef4444' }}>*</span></FieldLabel><GInput name="nombre" value={formData.nombre} onChange={handleChange} placeholder="Ej. Juan Pérez González" required autoComplete={"off"} /></div>
                      <div><FieldLabel>RUT <span style={{ color: '#ef4444' }}>*</span></FieldLabel><GInput name="rut" autoComplete={"off"} value={formData.rut} onChange={handleChange} maxLength={10} placeholder="12345678-9" required /></div>
                    </div>
                    <div style={{ marginBottom: 10 }}>
                      <FieldLabel>Nombre Social</FieldLabel>
                      <GInput name="nombreSocial" value={formData.nombreSocial || ''} onChange={handleChange} placeholder="Nombre social o de uso preferente (opcional)" autoComplete={"off"} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.5fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div>
                        <FieldLabel>Fecha de Nacimiento <span style={{ color: '#ef4444' }}>*</span></FieldLabel>
                        <GInput type="date" name="fechaNacimiento" value={formData.fechaNacimiento} onChange={handleChange} required />
                      </div>
                      <div>
                        <FieldLabel>Edad Calculada</FieldLabel>
                        <GInput name="edadCalculada" value={calculateAgeDetailed(formData.fechaNacimiento) || (formData.edad ? `${formData.edad} años` : '')} readOnly placeholder="Se calcula desde F. Nacimiento" />
                      </div>
                      <div>
                        <FieldLabel>Sexo</FieldLabel>
                        <GSelect required name="sexo" value={formData.sexo} onChange={handleChange} options={SEXOS} />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div><FieldLabel>Previsión del Paciente</FieldLabel><SearchableSelect name="prevision" value={formData.prevision} onChange={handleChange} options={PREVISIONES} placeholder="Buscar previsión..." /></div>
                      <div><FieldLabel>Comuna de Residencia</FieldLabel><SearchableSelect name="comuna" value={formData.comuna} onChange={handleChange} options={COMUNAS_CHILE} placeholder="Buscar comuna..." /></div>
                    </div>
                  </>
                )}
              </SectionCard>

            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* 3. GESTIÓN DE LA DERIVACIÓN */}
              <SectionCard icon={ArrowRightLeft} title="3. Gestión de la Derivación" tone="warning" zIndex={45}>
                {isViewMode ? (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10, marginBottom: 10 }}>
                      <ReadOnlyField label="Servicio Solicitante" value={formData.servicioSol} />
                      <ReadOnlyField label="Destino (Unidad Requerida)" value={formData.destino} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10, marginBottom: 10 }}>
                      <ReadOnlyField label="Médico Solicitante / Tratante" value={formData.medicoSol} />
                      <ReadOnlyField label="Especialidad del Médico" value={formData.especialidadMedico} />
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <ReadOnlyField label="Requisitos de UGP (Texto libre para gestión)" value={formData.requisitosUGP} />
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <ReadOnlyField label="Especialidad Tratante" value={formData.especialidadTratante?.length > 0 ? formData.especialidadTratante.join(', ') : 'No especificada'} />
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div><FieldLabel>Servicio Solicitante</FieldLabel><SearchableSelect required name="servicioSol" value={formData.servicioSol} onChange={handleChange} options={SERVICIOS_SOLICITANTES} placeholder="Buscar servicio..." /></div>
                      <div><FieldLabel>Destino (Unidad Requerida)</FieldLabel><GSelect required name="destino" value={formData.destino} onChange={handleChange} options={DESTINOS} /></div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div><FieldLabel>Médico Solicitante / Tratante</FieldLabel><SearchableSelect name="medicoSol" value={formData.medicoSol} required onChange={handleChange} options={MEDICOS} placeholder="Nombre Dr. / Dra." allowFreeText={true} /></div>
                      <div><FieldLabel>Especialidad del Médico</FieldLabel><SearchableSelect name="especialidadMedico" value={formData.especialidadMedico} required onChange={handleChange} options={ESPECIALIDADES} placeholder="Buscar especialidad..." /></div>
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <FieldLabel>Requisitos de UGP (Texto libre para gestión)</FieldLabel>
                      <GTextarea required name="requisitosUGP" value={formData.requisitosUGP} onChange={handleChange} placeholder="Ingrese requerimientos específicos de la unidad de gestión de camas..." rows={2} />
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <FieldLabel>Especialidad Tratante (Hasta 2)</FieldLabel>
                      <MultiSearchableSelect
                        required
                        options={ESPECIALIDADES_TRATANTES.map(e => ({ value: e, label: e }))}
                        value={formData.especialidadTratante}
                        onChange={(val) => setFormData(prev => ({ ...prev, especialidadTratante: val }))}
                        placeholder="Buscar especialidad tratante..."
                        maxSelections={2}
                      />
                    </div>
                  </>
                )}
              </SectionCard>

            </div>
          </div>

          {/* Fila 2: 2. Diagnóstico Clínico | 4. Requerimientos Clínicos */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignItems: 'start', position: 'relative', zIndex: 5 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* 2. DIAGNÓSTICO CLÍNICO */}
              <SectionCard icon={Stethoscope} title="2. Diagnóstico Clínico" tone="primary" zIndex={40}>
                <div style={{ marginBottom: 10 }}>
                  {isViewMode ? (
                    <ReadOnlyField label="Diagnóstico Principal Descriptivo (Texto Libre Opcional)" value={formData.dxPrincipal} />
                  ) : (
                    <>
                      <FieldLabel>Diagnóstico Principal Descriptivo (Texto Libre Opcional)</FieldLabel>
                      <GTextarea required name="dxPrincipal" value={formData.dxPrincipal} onChange={handleChange} placeholder="Descripción clínica del cuadro principal..." rows={2} />
                    </>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
                  {!isViewMode && (
                    <div ref={autocompleteRef} style={{ position: 'relative' }}>
                      <FieldLabel>Buscador DIAGNÓSTICO CIE-10 (CÓDIGO O GLOSA)</FieldLabel>
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                        <Search size={14} style={{ position: 'absolute', left: 12, color: 'var(--text-muted)', pointerEvents: 'none' }} />
                        <input value={searchTerm} onChange={handleSearchCie10} onFocus={() => setShowSuggestions(true)}
                          placeholder={secondaryCodes.length >= 5 && formData.dxCie10 ? 'Máximo 6 diagnósticos (1 principal + 5 sec) alcanzado' : 'Ej. J18 - Neumonía o \'cólera\''}
                          disabled={secondaryCodes.length >= 5 && !!formData.dxCie10} autoComplete="off"
                          style={{ width: '100%', background: 'var(--surface-input)', border: '1px solid var(--border-light)', borderRadius: 8, padding: '8px 11px 8px 32px', color: 'var(--text-primary)', fontFamily: 'var(--font)', fontSize: '0.84rem', outline: 'none', boxSizing: 'border-box', opacity: (secondaryCodes.length >= 5 && formData.dxCie10) ? 0.5 : 1 }} />
                      </div>
                      {showSuggestions && suggestions.length > 0 && (
                        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 99999, background: 'var(--surface-popover)', border: '1px solid var(--accent-border)', borderRadius: 10, maxHeight: 200, overflowY: 'auto', marginTop: 4, boxShadow: 'var(--shadow-high)' }}>
                          {suggestions.map((item, idx) => (
                            <div key={idx} onMouseDown={(e) => { e.preventDefault(); handleSelectCie10(item); }}
                              style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '0.82rem', color: 'var(--text-primary)', borderBottom: idx < suggestions.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}
                              onMouseOver={e => e.currentTarget.style.background = 'var(--accent-dim)'}
                              onMouseOut={e => e.currentTarget.style.background = 'transparent'}>
                              <strong>{item.code}</strong> — {item.desc}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Renderización Unificada de Diagnósticos Seleccionados */}
                  {(formData.dxCie10 || secondaryCodes.length > 0) && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                      {formData.dxCie10 && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--tone-info-bg)', border: '1px solid var(--tone-info-border)', borderRadius: 8, padding: '8px 12px' }}>
                          <div style={{ color: 'var(--text-primary)', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ background: 'var(--accent-solid)', color: '#ffffff', fontSize: '0.6rem', fontWeight: 800, padding: '2px 6px', borderRadius: 4, letterSpacing: '0.05em' }}>PRINCIPAL</span>
                            <span><strong>{formData.dxCie10}</strong> - {cie10Data.find(c => c.code === formData.dxCie10)?.desc || ''}</span>
                          </div>
                          {!isViewMode && (
                            <button type="button" onClick={() => removeDiagnosis(formData.dxCie10)} aria-label="Quitar diagnóstico principal" style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}><X size={14} /></button>
                          )}
                        </div>
                      )}
                      {secondaryCodes.map((code, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '7px 11px' }}>
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ background: 'var(--tone-neutral-bg)', color: 'var(--tone-neutral-text)', border: '1px solid var(--tone-neutral-border)', fontSize: '0.6rem', fontWeight: 700, padding: '1px 6px', borderRadius: 4, letterSpacing: '0.05em' }}>SECUNDARIO</span>
                            <span><strong>{code}</strong> - {cie10Data.find(c => c.code === code)?.desc || ''}</span>
                          </div>
                          {!isViewMode && (
                            <button type="button" onClick={() => removeDiagnosis(code)} aria-label="Quitar diagnóstico secundario" style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}><X size={12} /></button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {formData.dxGrupo && (
                    <div style={{ marginTop: 4 }}>
                      <ReadOnlyField label="Grupo Diagnóstico Automático (CIE-10 Agrupado)" value={formData.dxGrupo} />
                    </div>
                  )}
                </div>
              </SectionCard>

            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* 4. REQUERIMIENTOS CLÍNICOS */}
              <SectionCard icon={Activity} title="4. Requerimientos Clínicos" tone="success" zIndex={35}>
                {isViewMode ? (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                      <ReadOnlyField label="Requerimientos de Enfermería" value={formData.reqEnfermeria} />
                      <ReadOnlyField label="Procedimientos Médicos Pendientes" value={formData.procedimientosPendientes} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 10, alignItems: 'start' }}>
                      <div>
                        <FieldLabel>Aislamiento / Precauciones</FieldLabel>
                        <div style={{
                          display: 'flex', flexWrap: 'wrap', gap: 6, padding: '6px 0',
                          minHeight: 20,
                        }}>
                          {Array.isArray(aislamiento) && aislamiento.length > 0 ? (
                            aislamiento.map((item, i) => {
                              // Color según tipo de aislamiento
                              const isContact = item === 'Precaución de contacto';
                              const isGotitas = item === 'Precaución de gotitas';
                              const isAereo = item === 'Precaución aérea';
                              const isProtector = item === 'Aislamiento protector';
                              let bg, color, border;
                              if (isContact || isGotitas || isAereo) {
                                bg = 'var(--tone-warning-bg)';
                                color = 'var(--tone-warning-text)';
                                border = 'var(--tone-warning-border)';
                              } else if (isProtector) {
                                bg = 'var(--tone-danger-bg)';
                                color = 'var(--tone-danger-text)';
                                border = 'var(--tone-danger-border)';
                              } else {
                                bg = 'var(--tone-neutral-bg)';
                                color = 'var(--tone-neutral-text)';
                                border = 'var(--tone-neutral-border)';
                              }
                              return (
                                <span key={i} style={{
                                  padding: '4px 10px', borderRadius: 6, fontWeight: 700,
                                  fontSize: '0.78rem', background: bg, color, border: `1px solid ${border}`,
                                  display: 'inline-flex', alignItems: 'center', gap: '3px',
                                }}>
                                  <span>
                                    {(isContact || isGotitas || isAereo) ? '⚠️' : isProtector ? '🛡️' : 'ℹ️'}
                                  </span>
                                  {' '}{item}
                                </span>
                              );
                            })
                          ) : (
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Sin precauciones especiales</span>
                          )}
                        </div>
                      </div>
                      <div>
                        <FieldLabel>Programas / Convenios Especiales</FieldLabel>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '6px 12px', background: 'var(--surface-inset)', borderRadius: 8, border: '1px solid var(--border-subtle)', minHeight: 20 }}>
                          {[{ key: 'hodom', label: 'HODOM' }, { key: 'trr', label: 'TRR' }, { key: 'hfc', label: 'Traslado HFC' }, { key: 'ugcc', label: 'Traslado UGCC' }].map(({ key, label }) => (
                            formData[key] ? (
                              <span key={key} style={{ background: 'var(--tone-success-bg)', border: '1px solid var(--tone-success-border)', borderRadius: 20, padding: '2px 8px', fontSize: '0.74rem', color: 'var(--tone-success-text)', fontWeight: 700 }}>
                                ✓ {label}
                              </span>
                            ) : null
                          ))}
                          {!formData.hodom && !formData.trr && !formData.hfc && !formData.ugcc && (
                            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Ninguno activo</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div><FieldLabel>Requerimientos de Enfermería</FieldLabel><GTextarea name="reqEnfermeria" value={formData.reqEnfermeria} onChange={handleChange} placeholder="Cuidados especiales, curaciones, etc..." rows={2} /></div>
                      <div><FieldLabel>Procedimientos Médicos Pendientes</FieldLabel><GTextarea name="procedimientosPendientes" value={formData.procedimientosPendientes} onChange={handleChange} placeholder="Procedimientos pendientes..." rows={2} /></div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 10, alignItems: 'start' }}>
                      <div>
                        <FieldLabel>Aislamiento / Precauciones</FieldLabel>
                        <div style={{ zIndex: 50, position: 'relative' }}>
                          <MultiSearchableSelect
                            options={[
                              { value: 'Precaución estándar', label: 'Precaución estándar' },
                              { value: 'Precaución de contacto', label: 'Precaución de contacto' },
                              { value: 'Precaución de gotitas', label: 'Precaución de gotitas' },
                              { value: 'Precaución aérea', label: 'Precaución aérea' },
                              { value: 'Aislamiento protector', label: 'Aislamiento protector' },
                            ]}
                            value={Array.isArray(aislamiento) ? aislamiento.filter(a => a && a !== 'Sin Precauciones' && a !== 'Requiere Aislamiento') : []}
                            onChange={(val) => setAislamiento(val)}
                            placeholder="Seleccionar precauciones..."
                          />
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                        <Toggle label="HODOM" checked={formData.hodom} onChange={() => handleToggle('hodom')} />
                        <Toggle label="TRR (Dialisis)" checked={formData.trr} onChange={() => handleToggle('trr')} />
                        <Toggle label="Traslado HFC" checked={formData.hfc} onChange={() => handleToggle('hfc')} />
                        <Toggle label="Traslado UGCC" checked={formData.ugcc} onChange={() => handleToggle('ugcc')} />
                      </div>
                    </div>
                  </>
                )}
              </SectionCard>

            </div>
          </div>

          {/* Fila 3: 5. Evolución Clínica */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, position: 'relative', zIndex: 1 }}>
            {/* 5. REGISTRO DE EVOLUCIONES CLÍNICAS */}
            {patientData && (
              <SectionCard icon={Activity} title="5. Registro de Evolución Clínica" tone="violet" zIndex={25}>
                {!isViewMode && (
                  <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                    <textarea value={evolNote} onChange={e => setEvolNote(e.target.value)}
                      placeholder="Registrar evolución clínica, observaciones..."
                      rows={2} style={{ flex: 1, background: 'var(--surface-input)', border: '1px solid var(--border-light)', borderRadius: 8, padding: 10, color: 'var(--text-primary)', fontFamily: 'var(--font)', fontSize: '0.84rem', outline: 'none', resize: 'vertical' }} />
                    <button type="button" onClick={addEvolution}
                      style={{ background: 'var(--tone-violet-bg)', border: '1px solid var(--tone-violet-border)', borderRadius: 8, padding: '0 14px', color: 'var(--tone-violet-text)', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem', whiteSpace: 'nowrap', flexShrink: 0 }}>
                      + Registrar
                    </button>
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                  {evolutions.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontStyle: 'italic', padding: '4px 0' }}>Sin registros de evolución aún.</div>}
                  {evolutions.map(ev => (
                    <div key={ev.id} style={{ background: 'var(--tone-violet-bg)', border: '1px solid var(--tone-violet-border)', borderRadius: 8, padding: '8px 12px', position: 'relative' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--tone-violet-text)' }} />
                          <span style={{ fontSize: '0.68rem', color: 'var(--tone-violet-text)', fontWeight: 700 }}>{ev.timestamp}</span>
                        </div>
                        <span style={{ fontSize: '0.66rem', color: 'var(--text-secondary)', background: 'var(--surface-card)', border: '1px solid var(--border-subtle)', padding: '1px 7px', borderRadius: 20 }}>{ev.user}{ev.role ? ' · ' + ev.role : ''}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-primary)', lineHeight: 1.4 }}>{ev.note}</p>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}

          </div>
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, paddingTop: 6, paddingBottom: 20 }}>
          {onRequestIC && (isViewMode || isEditMode) && canRequestIC && (
            <button type="button" className="glass-button"
              style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--tone-warning-bg)', color: 'var(--tone-warning-text)', border: '1px solid var(--tone-warning-border)', padding: '8px 16px', fontSize: '0.82rem' }}
              onClick={onRequestIC}>
              <Stethoscope size={14} /> Solicitar Interconsulta
            </button>
          )}
          {isViewMode ? (
            <>
              {onSwitchToEdit && canEditWaiting && (
                <button type="button" className="glass-button primary"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', fontSize: '0.82rem' }}
                  onClick={onSwitchToEdit}>
                  ✏️ Editar Solicitud
                </button>
              )}
              {onClose && <button type="button" className="glass-button" onClick={onClose} style={{ padding: '8px 16px', fontSize: '0.82rem' }}>Cerrar</button>}
            </>
          ) : isEditMode ? (
            <>
              {onClose && <button type="button" className="glass-button" onClick={onClose} disabled={isSaving} style={{ padding: '8px 16px', fontSize: '0.82rem' }}>Cancelar</button>}
              <button type="submit" className="glass-button primary" disabled={isSaving} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 18px', fontSize: '0.82rem', cursor: isSaving ? 'wait' : 'pointer' }}>
                <Send size={14} /> {isSaving ? 'Guardando en Servidor…' : 'Guardar Cambios'}
              </button>
            </>
          ) : (
            <>
              {onClose ? (
                <button type="button" className="glass-button" onClick={onClose} disabled={isSaving} style={{ padding: '8px 16px', fontSize: '0.82rem' }}>Cancelar</button>
              ) : (
                <button type="button" className="glass-button" onClick={() => window.history.back()} disabled={isSaving} style={{ padding: '8px 16px', fontSize: '0.82rem' }}>Cancelar</button>
              )}
              <button type="submit" className="glass-button primary" disabled={isSaving} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 18px', fontSize: '0.82rem', cursor: isSaving ? 'wait' : 'pointer' }}>
                <Send size={14} /> {isSaving ? 'Guardando en Servidor…' : 'Enviar Solicitud Segura'}
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
