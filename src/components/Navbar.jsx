import {
  LayoutDashboard, BarChart2, Clock, Stethoscope, Sparkles, HeartPulse,
  FileText, ShieldCheck, ShieldAlert, Users, Settings, ChevronDown, Database, Lock, BookOpen
} from 'lucide-react';
import './Navbar.css';

/**
 * Navbar — Horizontal Top Navigation Bar with Dropdown Menus.
 *
 * Props:
 *   currentView    – active view id
 *   onNavigate     – fn(viewId) to switch views
 *   navPermissions – { canDashboard, canInsights, canIC, canAseo, canHodom, canSolicitud, canUsuarios, canInfra }
 *   badges         – { interconsultas, hodom, aseo }
 *   onSolicitudNew – special handler for "Solicitar Cama"
 */
export default function Navbar({ currentView, onNavigate, navPermissions, badges, onSolicitudNew }) {
  
  const handleNav = (viewId, customHandler, e) => {
    e?.currentTarget?.blur?.();
    if (customHandler) customHandler();
    else onNavigate(viewId);
  };

  // ── Menu structure ────────────────────────────────────────
  const menuItems = [
    {
      type: 'item',
      id: 'dashboard',
      label: 'Gestión de Camas',
      icon: <LayoutDashboard size={16} />,
      show: navPermissions.canDashboard,
    },
    {
      type: 'group',
      id: 'estadisticas_group',
      label: 'Estadísticas',
      icon: <BarChart2 size={16} />,
      show: Boolean(
        navPermissions.canInsights ||
        navPermissions.canGeneralStatus ||
        navPermissions.canDbTurnos ||
        navPermissions.canDbTraslados ||
        navPermissions.canDbAltas ||
        navPermissions.canDbMqi ||
        navPermissions.canDbGeneral ||
        navPermissions.canBlockedReport ||
        navPermissions.canPostDischargeReport
      ),
      children: [
        {
          id: 'insights',
          label: 'Dashboard Insights',
          icon: <BarChart2 size={16} />,
          show: navPermissions.canInsights,
        },
        {
          id: 'general_status',
          label: 'Estado General de Camas',
          icon: <LayoutDashboard size={16} />,
          show: navPermissions.canGeneralStatus,
        },
        {
          id: 'database',
          label: 'Base de Datos Entrega Turnos',
          icon: <Database size={16} />,
          show: navPermissions.canDbTurnos,
        },
        {
          id: 'traslados_database',
          label: 'Base de Datos de Traslados',
          icon: <Database size={16} />,
          show: navPermissions.canDbTraslados,
        },
        {
          id: 'altas_database',
          label: 'Base de Datos de Altas',
          icon: <Database size={16} />,
          show: navPermissions.canDbAltas,
        },
        {
          id: 'mqi_database',
          label: 'Base de Datos MQI',
          icon: <Database size={16} />,
          show: navPermissions.canDbMqi,
        },
        {
          id: 'general_database',
          label: 'Base de Datos General',
          icon: <Database size={16} />,
          show: navPermissions.canDbGeneral,
        },
        {
          id: 'blocked_beds',
          label: 'Informe de Camas Bloqueadas',
          icon: <Lock size={16} />,
          show: navPermissions.canBlockedReport,
        },
        {
          id: 'post_discharge_report',
          label: 'Resumen SAIP / Pabellón-Rec. (No DEIS)',
          icon: <ShieldAlert size={16} />,
          show: navPermissions.canPostDischargeReport,
        }
      ]
    },
    {
      type: 'group',
      id: 'procesos',
      label: 'Procesos Pendientes',
      icon: <Clock size={16} />,
      show: navPermissions.canIC || navPermissions.canAseo || navPermissions.canHodom || navPermissions.canPostDischarge,
      children: [
        {
          id: 'interconsultas',
          label: 'Visor de IC',
          icon: <Stethoscope size={16} />,
          badge: badges.interconsultas,
          badgeColor: '#ea580c',
          show: navPermissions.canIC,
        },
        {
          id: 'aseo',
          label: 'Aseo',
          icon: <Sparkles size={16} />,
          badge: badges.aseo,
          badgeColor: '#d97706',
          show: navPermissions.canAseo,
        },
        {
          id: 'hodom',
          label: 'HODOM',
          icon: <HeartPulse size={16} />,
          badge: badges.hodom,
          badgeColor: '#15803d',
          show: navPermissions.canHodom,
        },
        {
          id: 'post_discharge',
          label: 'SAIP / Pabellón-Rec. (No DEIS)',
          icon: <ShieldAlert size={16} />,
          badge: badges.postDischarge,
          badgeColor: '#7c3aed',
          show: navPermissions.canPostDischarge,
        },
      ],
    },
    {
      type: 'item',
      id: 'solicitud',
      label: 'Solicitud de Cama',
      icon: <FileText size={16} />,
      show: navPermissions.canSolicitud,
      customHandler: onSolicitudNew,
    },
    {
      type: 'group',
      id: 'admin',
      label: 'Administrador',
      icon: <ShieldCheck size={16} />,
      show: navPermissions.canUsuarios || navPermissions.canInfra,
      children: [
        {
          id: 'usuarios',
          label: 'Usuarios',
          icon: <Users size={16} />,
          show: navPermissions.canUsuarios,
        },
        {
          id: 'infraestructura',
          label: 'Infraestructura',
          icon: <Settings size={16} />,
          show: navPermissions.canInfra,
        },
      ],
    },
    {
      type: 'item',
      id: 'manual_flujo',
      label: 'Manual y Flujos',
      icon: <BookOpen size={16} />,
      show: navPermissions.canManual !== false,
    },
  ].filter(item => item.show);

  return (
    <div className="navbar-wrapper">
      <nav className="navbar-menu" id="navbar-menu" aria-label="Navegación principal">
        {menuItems.map((item) => {
          if (item.type === 'item') {
            const isActive = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`navbar-item ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={(e) => handleNav(item.id, item.customHandler, e)}
              >
                <span className="navbar-item-icon" aria-hidden="true">{item.icon}</span>
                <span className="navbar-item-label">{item.label}</span>
                {item.badge > 0 && (
                  <span className="navbar-item-badge" style={{ background: item.badgeColor || '#ea580c' }}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          }

          // Group Dropdown
          const visibleChildren = item.children.filter(c => c.show);
          if (visibleChildren.length === 0) return null;

          const groupBadgeTotal = visibleChildren.reduce((sum, c) => sum + (c.badge || 0), 0);
          const hasActiveChild = visibleChildren.some(c => currentView === c.id);

          return (
            <div key={item.id} className="navbar-group">
              <button
                type="button"
                className={`navbar-group-header ${hasActiveChild ? 'has-active' : ''}`}
                aria-haspopup="true"
              >
                <span className="navbar-item-icon" aria-hidden="true">{item.icon}</span>
                <span className="navbar-item-label">{item.label}</span>
                {groupBadgeTotal > 0 && (
                  <span className="navbar-item-badge" style={{ background: '#ea580c' }}>
                    {groupBadgeTotal}
                  </span>
                )}
                <span className="navbar-chevron" aria-hidden="true">
                  <ChevronDown size={14} />
                </span>
              </button>

              <div className="navbar-group-children">
                {visibleChildren.map(child => {
                  const isActive = currentView === child.id;
                  return (
                    <button
                      key={child.id}
                      type="button"
                      className={`navbar-item ${isActive ? 'active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={(e) => handleNav(child.id, null, e)}
                    >
                      <span className="navbar-item-icon" aria-hidden="true">{child.icon}</span>
                      <span className="navbar-item-label">{child.label}</span>
                      {child.badge > 0 && (
                        <span className="navbar-item-badge" style={{ background: child.badgeColor || '#ea580c' }}>
                          {child.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    </div>
  );
}
