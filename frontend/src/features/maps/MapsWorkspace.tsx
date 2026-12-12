import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/Icon';
import { Forest } from '../../components/Forest';
import { MushroomIllustration } from '../../components/MushroomIllustration';
import { useAuth } from '../auth/AuthProvider';
import { ApiError } from '../../api/http';
import { InteractiveMap } from './InteractiveMap';
import { MapForm } from './MapForm';
import { ObservationForm, type Coordinates } from './ObservationForm';
import { PhotoGallery } from '../photos/PhotoGallery';
import { EditorDialog } from '../../components/EditorDialog';
import { CollapsibleFilters } from '../../components/CollapsibleFilters';
import { FindingNote } from '../sharing/FindingNote';
import { SharingDialog } from '../sharing/SharingDialog';
import * as api from './api';

const emptyFilters:api.Filters={speciesId:'',from:'',to:''};
export function MapsWorkspace() {
  const auth=useAuth(), client=useQueryClient(), navigate=useNavigate();
  const {id:routeId}=useParams();
  const [mapPage,setMapPage]=useState(0);
  const maps=useQuery({queryKey:['maps','list',mapPage],queryFn:()=>api.maps(mapPage)});
  const id=routeId ?? maps.data?.items[0]?.id;
  const selectedMap=useQuery({queryKey:['maps','detail',id],queryFn:()=>api.getMap(id!),enabled:!!id,retry:false,refetchInterval:query=>query.state.data?.canEdit===false ? 15000 : false});
  const canEdit=selectedMap.data?.canEdit===true;
  const readOnly=selectedMap.data?.canEdit===false;
  const precision=selectedMap.data?.precision ?? 'EXACT';
  const [sharingOpen,setSharingOpen]=useState(false);
  const species=useQuery({queryKey:['species'],queryFn:api.species});
  const [filters,setFilters]=useState<api.Filters>(emptyFilters);
  const [page,setPage]=useState(0);
  const [bbox,setBbox]=useState('');
  const [heatmap,setHeatmap]=useState(false);
  const invalidDates=!!filters.from && !!filters.to && filters.from>filters.to;
  const hasFilters=!!(filters.speciesId || filters.from || filters.to);
  const list=useQuery({queryKey:['maps',id,'observations',precision,filters,page],queryFn:()=>api.observations(id!,filters,page),enabled:!!id && selectedMap.isSuccess && !invalidDates,refetchInterval:readOnly ? 15000 : false,retry:false});
  const features=useQuery({queryKey:['maps',id,'geojson',precision,filters,bbox],queryFn:()=>api.geoJson(id!,filters,bbox),enabled:!!id && !!bbox && selectedMap.isSuccess && !invalidDates,refetchInterval:readOnly ? 15000 : false,retry:false});
  const detailPanel=useRef<HTMLElement>(null);
  const [selectedId,setSelectedId]=useState<string>();
  const selected=useQuery({queryKey:['maps',id,'observation',selectedId,precision],queryFn:()=>api.getObservation(selectedId!),enabled:!!selectedId && selectedMap.isSuccess,refetchInterval:readOnly ? 15000 : false,retry:false});
  const [editor,setEditor]=useState<'observation'|'map'|null>(null);
  const [editorPending,setEditorPending]=useState(false);
  const [editingObservation,setEditingObservation]=useState<api.Observation>();
  const [editingMap,setEditingMap]=useState<api.MushroomMap>();
  const [coordinates,setCoordinates]=useState<Coordinates>();
  const [draftKey,setDraftKey]=useState(0);
  const [confirmation,setConfirmation]=useState<'map'|'observation'|null>(null);
  const [logoutError,setLogoutError]=useState('');
  useEffect(() => {
    setSelectedId(undefined);
    setEditor(null);
    setEditorPending(false);
    setConfirmation(null);
    setSharingOpen(false);
    setPage(0);
    setFilters(emptyFilters);
  }, [id]);
  const logout=useMutation({mutationFn:auth.logout,onError:error=>setLogoutError(error.message)});
  const deletion=useMutation({mutationFn:async()=>{
    if(confirmation==='map' && id && canEdit){await api.deleteMap(id);navigate('/app/maps',{replace:true});}
    else if(confirmation==='observation' && selectedId && canEdit)await api.deleteObservation(selectedId);
  },onSuccess:()=>{setSelectedId(undefined);setConfirmation(null);setEditor(null);setPage(0);setMapPage(0);void client.invalidateQueries({queryKey:['maps']});}});

  function closeEditor(){setEditor(null);setEditorPending(false);}
  function switchMap(value:string){navigate('/app/maps/'+value);setSelectedId(undefined);closeEditor();setConfirmation(null);setPage(0);setFilters(emptyFilters);}
  function pick(point?:Coordinates){if(!canEdit)return;setCoordinates(point);setEditingObservation(undefined);setEditor('observation');setDraftKey(v=>v+1);}
  function select(value:string){setSelectedId(value);setHeatmap(false);setEditor(null);setConfirmation(null);}
  function filter(value:Partial<api.Filters>){setFilters({...filters,...value});setPage(0);}
  const failed=[maps.error,selectedMap.error,species.error,list.error,features.error,selected.error].find(Boolean);
  const detail=!selected.isError && selected.data?.mapId===id ? selected.data : undefined;
  useEffect(()=>{
    if(!detail || !window.matchMedia?.('(max-width: 960px)').matches)return;
    detailPanel.current?.scrollIntoView?.({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  },[detail?.id]);
  const accessLost=selectedMap.error instanceof ApiError && selectedMap.error.status===404;
  useEffect(()=>{
    if(!accessLost)return;
    setSelectedId(undefined);setEditor(null);setConfirmation(null);setSharingOpen(false);
    client.removeQueries({predicate:query=>query.queryKey[0]==='maps' && query.queryKey[1]===id});
  },[accessLost,id,client]);
  if(accessLost)return <main className="session-screen"><h1>Mapa jest niedostępna</h1><p>Właściciel mógł usunąć mapę lub cofnąć Ci dostęp.</p><Link className="secondary-button" to="/app/shared">Udostępnione mi</Link><Link className="text-button" to="/app">Moje mapy</Link></main>;

  return <div className="dashboard-shell"><aside className="sidebar">
    <Link className="brand" to="/app"><span className="brand-icon"><Icon name="mushroom" size={35} /></span><span>MycoMap<span className="brand-period">.</span><small>Odkrywaj. Mapuj. Pamiętaj.</small></span></Link>
    <p className="nav-caption">TWÓJ LEŚNY DZIENNIK</p><nav className="side-nav" aria-label="Nawigacja główna"><Link className={readOnly ? undefined : 'nav-active'} to="/app/maps"><Icon name="map" />Moje mapy<span className="nav-indicator" /></Link><Link className={readOnly ? 'nav-active' : undefined} to="/app/shared"><Icon name="share" />Udostępnione mi</Link><a href="#findings"><Icon name="pin" />Znaleziska</a>{auth.user?.role==='ADMIN' && <Link to="/app/admin"><Icon name="grid" />Administracja</Link>}</nav>
    <div className="sidebar-bottom"><Forest /><blockquote>„Każde znalezisko<br />ma swoją historię.<br /><em>Zachowaj ją na mapie.</em>”</blockquote><div className="sidebar-foot"><Icon name="leaf" size={15} />Twoje miejsca zostają Twoje</div></div>
  </aside><div className="workspace"><header className="topbar"><div className="breadcrumb">Mój dziennik <span>/</span><strong>{readOnly ? 'Udostępnione mi' : 'Moje mapy'}</strong></div><div className="topbar-right"><span className="profile-avatar"><Icon name="leaf" size={18} /></span><span className="profile-name">{auth.user?.username}<small>Twoja przestrzeń</small></span><button className="logout-button" onClick={()=>logout.mutate()} disabled={logout.isPending}>Wyloguj się</button></div></header>
  <main className="dashboard-main">
    <section className="page-heading"><div><p className="eyebrow">TWÓJ LEŚNY DZIENNIK</p><h1>{readOnly ? 'Mapa udostępniona' : 'Twoje leśne ścieżki'}<span>.</span></h1><p>{readOnly ? 'Przeglądaj znaleziska udostępnione przez właściciela.' : 'Zaznacz miejsce. Zapisz znalezisko. Wróć do wspomnień.'}</p></div>{!readOnly && <button className="auth-submit compact-button" onClick={()=>{setEditingMap(undefined);setEditor('map');setConfirmation(null);}}>Nowa mapa</button>}</section>
    {readOnly && <section className="shared-access-note"><div><strong>Mapa od: {selectedMap.data?.ownerUsername} · tylko odczyt</strong><p>{precision==='COARSE' ? 'Każde koło ma średnicę 1 km i obejmuje dokładne miejsce znaleziska. Notatki i zdjęcia pozostają prywatne.' : 'Właściciel udostępnił Ci dokładne współrzędne i notatki. Zdjęcia pozostają prywatne.'}</p></div><Link className="secondary-button" to="/app/shared">Wszystkie udostępnione</Link></section>}
    {(failed || logoutError) && <p className="auth-error" role="alert">{logoutError || failed?.message}{failed instanceof ApiError && failed.status===401 ? <Link to="/login"> Zaloguj się ponownie.</Link> : failed && <button className="text-button" onClick={()=>void client.invalidateQueries({predicate:query=>query.queryKey[0]==='maps' || query.queryKey[0]==='species'})}>Spróbuj ponownie</button>}</p>}
    {maps.isPending && <p role="status">Wczytywanie map…</p>}
    <div className="map-picker"><label>Wybierz mapę<select aria-label="Wybierz mapę" value={id ?? ''} onChange={e=>switchMap(e.target.value)}>{routeId && !maps.data?.items.some(m=>m.id===routeId) && selectedMap.data && <option value={routeId}>{selectedMap.data.name}</option>}{maps.data?.items.map(m=><option key={m.id} value={m.id}>{m.name}{m.isDefault?' · domyślna':''}</option>)}</select></label>
      {selectedMap.isSuccess && <Link className="secondary-button" to={`/app/maps/${id}/analytics`}><Icon name="chart" size={16} /> Statystyki i analiza</Link>}
      {canEdit && selectedMap.data && <><button className="secondary-button" onClick={()=>{setEditingMap(selectedMap.data);setEditor('map');setConfirmation(null);}}>Ustawienia mapy</button><button className="secondary-button" onClick={()=>setSharingOpen(true)}>Udostępnij</button>{!selectedMap.data.isDefault && <button className="text-button danger" onClick={()=>{setConfirmation('map');deletion.reset();}}>Usuń mapę</button>}</>}
      {maps.data && maps.data.total>50 && <div className="pagination"><button disabled={mapPage===0} onClick={()=>setMapPage(v=>v-1)}>Poprzednie mapy</button><button disabled={(mapPage+1)*50>=maps.data.total} onClick={()=>setMapPage(v=>v+1)}>Kolejne mapy</button></div>}
    </div>
    <div className="dashboard-columns maps-columns"><div className="main-column">
      <section className="map-section"><div className="map-toolbar"><div className="map-title"><Icon name="map" /><h2>{selectedMap.data?.name ?? 'Twoja mapa'}</h2></div>{canEdit && <button className="auth-submit compact-button" disabled={species.isPending} onClick={()=>pick()}>Dodaj znalezisko</button>}</div>
        {selectedMap.data?.description && <p className="map-description">{selectedMap.data.description}</p>}
        <CollapsibleFilters activeCount={Object.values(filters).filter(Boolean).length}>
          <div className="filter-bar live-filters"><label>Gatunek<select value={filters.speciesId} onChange={e=>filter({speciesId:e.target.value})}><option value="">Wszystkie gatunki</option>{species.data?.map(s=><option key={s.id} value={s.id}>{s.polishName}</option>)}</select></label><label>Od<input type="date" value={filters.from} onChange={e=>filter({from:e.target.value})} /></label><label>Do<input type="date" value={filters.to} onChange={e=>filter({to:e.target.value})} /></label><button className="text-button" onClick={()=>{setFilters(emptyFilters);setPage(0);}}>Wyczyść</button></div>
        </CollapsibleFilters>
        {invalidDates && <p className="form-alert" role="alert">Data „Od” nie może być późniejsza niż data „Do”.</p>}
        {readOnly && precision==='COARSE' ? <p className="photo-help">Obszary przybliżone · średnica 1 km</p> : <div className="map-mode workspace-map-mode" role="group" aria-label="Sposób prezentacji mapy"><button aria-pressed={!heatmap} onClick={()=>setHeatmap(false)}>Znaczniki</button><button aria-pressed={heatmap} onClick={()=>setHeatmap(true)}>Heatmapa</button>{heatmap && <span>Gęstość obserwacji, niezależnie od liczby sztuk</span>}</div>}
        <InteractiveMap readOnly={!canEdit} approximate={readOnly && precision==='COARSE'} heatmap={heatmap && !(readOnly && precision==='COARSE')} mapId={id} data={!invalidDates && !features.isError ? features.data : undefined} selectedId={selectedId} focus={detail} onPick={point=>{if(canEdit)pick(point);}} onSelect={select} onBounds={setBbox} />
        <div className="map-footer"><span>{invalidDates ? 'Popraw zakres dat' : features.isError ? 'Nie udało się wczytać punktów' : features.isFetching ? 'Wczytywanie punktów…' : `Obserwacje w widocznym obszarze: ${features.data?.features.length ?? 0}`}</span><span><Icon name="lock" size={12} /> {readOnly ? 'Tylko odczyt' : 'Twoja mapa'}</span></div>
        {(!bbox || features.data?.truncated) && <p className="stage-note">Przybliż mapę, aby zobaczyć wszystkie obserwacje. Jednorazowo wyświetlamy maksymalnie 1000 obserwacji.</p>}
      </section>
      <section className="card findings-card" id="findings"><div className="section-title"><h2>Znaleziska {!invalidDates && !list.isError && list.data ? `(${list.data.total})` : ''}</h2><span>Według daty znalezienia</span></div>
        {list.isFetching && <p role="status">Wczytywanie znalezisk…</p>}
        {!invalidDates && !list.isError && list.data?.items.length===0 && <div className="list-empty"><Icon name="mushroom" size={31} /><h3>{hasFilters ? 'Brak znalezisk dla tych filtrów' : 'Jeszcze pusto na tej ścieżce'}</h3><p>{hasFilters ? 'Zmień gatunek lub zakres dat, aby zobaczyć inne wpisy.' : readOnly ? 'Na tej mapie nie ma jeszcze znalezisk.' : 'Wskaż miejsce na mapie i dodaj pierwsze znalezisko.'}</p></div>}
        <div className="findings-list">{!invalidDates && !list.isError && list.data?.items.map(o=><button key={o.id} className={`finding-row ${selectedId===o.id?'selected':''}`} onClick={()=>select(o.id)}><span className="finding-icon"><Icon name="mushroom" /></span><span><strong>{o.speciesName}</strong><small>{o.observedOn} · {o.quantity} szt.</small></span><Icon name="arrow" size={17} /></button>)}</div>
        {!invalidDates && !list.isError && list.data && list.data.total>20 && <div className="pagination"><button disabled={page===0} onClick={()=>setPage(v=>v-1)}>Poprzednia</button><span>Strona {page+1} z {Math.ceil(list.data.total/20)}</span><button disabled={(page+1)*20>=list.data.total} onClick={()=>setPage(v=>v+1)}>Następna</button></div>}
      </section>
    </div><aside className="detail-column" ref={detailPanel} aria-label="Panel szczegółów znaleziska">
      {selectedId && selected.isPending && <section className="card observation-card" role="status">Wczytywanie szczegółów znaleziska…</section>}
      {detail && <section className="card observation-card"><div className="card-heading"><h2>Szczegóły znaleziska</h2><button className="text-button" onClick={()=>setSelectedId(undefined)}>Zamknij</button></div><span className="detail-mushroom"><Icon name="mushroom" size={36} /></span><h3 className="observation-name">{detail.speciesName}</h3>{detail.latinName && <p className="latin-name">{detail.latinName}</p>}<dl className="observation-data"><dt>Data znalezienia</dt><dd>{detail.observedOn}</dd><dt>Liczba sztuk</dt><dd>{detail.quantity}</dd><dt>{readOnly && precision==='COARSE' ? 'Lokalizacja przybliżona' : 'Współrzędne GPS'}</dt><dd>{readOnly && precision==='COARSE' ? 'Obszar o średnicy 1 km; dokładne miejsce znajduje się wewnątrz.' : `${detail.latitude.toFixed(6)}, ${detail.longitude.toFixed(6)}`}</dd><dt>Notatka</dt><dd className="observation-note">{readOnly && precision==='COARSE' ? 'Notatki są prywatne w trybie przybliżonym.' : detail.description || 'Brak notatki'}</dd></dl>{canEdit && <div className="action-row"><button className="secondary-button" onClick={()=>{setEditingObservation(detail);setEditor('observation');setDraftKey(v=>v+1);}}>Edytuj</button><button className="text-button danger" onClick={()=>{setConfirmation('observation');deletion.reset();}}>Usuń</button></div>}</section>}
      {!selectedId && <section className="card observation-card"><div className="card-heading"><h2>Szczegóły znaleziska</h2><Icon name="pin" size={18} /></div><MushroomIllustration /><div className="observation-empty"><h3>Każde odkrycie ma historię</h3><p>Wybierz znalezisko na mapie lub wpis na liście, aby zobaczyć szczegóły. {canEdit ? 'Wskaż miejsce na mapie i wybierz „Dodaj znalezisko”, aby zapisać nowy wpis.' : readOnly ? 'Ta mapa jest dostępna tylko do odczytu.' : 'Wczytywanie uprawnień mapy…'}</p></div></section>}
      {selectedId && selected.isError && <section className="card observation-card"><h2>Nie udało się wczytać znaleziska</h2><p className="photo-help">Wpis mógł zostać usunięty lub wystąpił problem z połączeniem.</p><button className="secondary-button" onClick={()=>void selected.refetch()}>Wczytaj szczegóły ponownie</button><button className="text-button" onClick={()=>setSelectedId(undefined)}>Zamknij szczegóły</button></section>}
      {detail && readOnly && <FindingNote key={detail.id} map={detail.mapId} observation={detail.id} />}
      {detail && canEdit && <button className="secondary-button" onClick={()=>setSharingOpen(true)}>Notatka dla odbiorcy</button>}
      {detail && canEdit && <section className="card observation-card"><PhotoGallery key={detail.id} observationId={detail.id} /></section>}
      {detail && readOnly && <section className="card observation-card"><h3>Prywatne zdjęcia</h3><p className="photo-help">Udostępnienie mapy nie obejmuje zdjęć właściciela.</p></section>}

    </aside></div>
    <section className="privacy-card" id="privacy"><Icon name="lock" /><div><h3>Twoje miejsca. Twoje zasady.</h3><p>Właściciel wybiera, komu udostępnia mapę i z jaką dokładnością. Zdjęcia pozostają prywatne. Słownik gatunków nie służy ocenie jadalności.</p></div></section>
    <footer className="dashboard-footer"><span>MycoMap · Twój leśny dziennik</span><span>Zachowaj swoje odkrycia na mapie.</span></footer>
  </main></div>
    {sharingOpen && canEdit && selectedMap.data && <SharingDialog observation={detail} map={selectedMap.data} onClose={()=>setSharingOpen(false)} />}
    {editor==='map' && canEdit && <EditorDialog label={editingMap ? 'Ustawienia mapy' : 'Nowa mapa'} busy={editorPending} onClose={closeEditor}>
      <MapForm key={editingMap?.id ?? 'new-map'} initial={editingMap} onClose={closeEditor} onPendingChange={setEditorPending}
        onSaved={result=>{switchMap(result.id);setMapPage(0);}} />
    </EditorDialog>}
    {editor==='observation' && id && canEdit && <EditorDialog label={editingObservation ? 'Edytuj znalezisko' : 'Nowe znalezisko'} busy={editorPending} onClose={closeEditor}>
      <ObservationForm key={draftKey} mapId={id} species={species.data ?? []} initial={editingObservation} coordinates={coordinates}
        onClose={closeEditor} onPendingChange={setEditorPending}
        onSaved={result=>{closeEditor();setSelectedId(result.id);void client.invalidateQueries({queryKey:['maps']});}} />
    </EditorDialog>}
    {confirmation && canEdit && <EditorDialog label="Potwierdź usunięcie" busy={deletion.isPending} onClose={()=>setConfirmation(null)}>
      <section className="card editor-card"><h2>{confirmation==='map'?'Usunąć mapę i wszystkie jej znaleziska?':'Usunąć to znalezisko?'}</h2>
        <p className="map-description">Tej operacji nie można cofnąć.</p>
        {deletion.error && <p className="form-alert" role="alert">{deletion.error.message}</p>}
        <div className="editor-actions"><button className="secondary-button" disabled={deletion.isPending} onClick={()=>setConfirmation(null)}>Anuluj</button>
          <button className="danger-button" disabled={deletion.isPending} onClick={()=>deletion.mutate()}>{deletion.isPending?'Usuwanie…':'Potwierdź usunięcie'}</button>
        </div>
      </section>
    </EditorDialog>}
  </div>;
}
