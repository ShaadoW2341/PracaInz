import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import { Forest } from './Forest';

export function DashboardSidebar({active, admin}: {active:'maps'|'shared'|'identify'; admin:boolean}) {
  return <aside className="sidebar">
    <Link className="brand" to="/app"><span className="brand-icon"><Icon name="mushroom" size={35} /></span><span>MycoMap<span className="brand-period">.</span><small>Odkrywaj. Mapuj. Pamiętaj.</small></span></Link>
    <p className="nav-caption">TWÓJ LEŚNY DZIENNIK</p><nav className="side-nav" aria-label="Nawigacja główna"><Link className={active==='maps' ? 'nav-active' : undefined} to="/app/maps"><Icon name="map" />Moje mapy<span className="nav-indicator" /></Link><Link className={active==='shared' ? 'nav-active' : undefined} to="/app/shared"><Icon name="share" />Udostępnione mi</Link><Link className={active==='identify' ? 'nav-active' : undefined} to="/app/identify"><Icon name="mushroom" />Rozpoznawanie</Link><Link to={active==='identify' ? '/app#findings' : '#findings'}><Icon name="pin" />Znaleziska</Link>{admin && <Link to="/app/admin"><Icon name="grid" />Administracja</Link>}</nav>
    <div className="sidebar-bottom"><Forest /><blockquote>„Każde znalezisko<br />ma swoją historię.<br /><em>Zachowaj ją na mapie.</em>”</blockquote><div className="sidebar-foot"><Icon name="leaf" size={15} />Twoje miejsca zostają Twoje</div></div>
  </aside>;
}
