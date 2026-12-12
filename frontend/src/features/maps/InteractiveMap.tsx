import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as LibreMap, Popup } from 'maplibre-gl';
import type { Features } from './api';
import type { Coordinates } from './ObservationForm';

const points = (data?: Features) => ({type:'FeatureCollection' as const,features:data?.features.filter(f=>f.geometry.type==='Point') ?? []});
const approximateMarkerMaxZoom = 11;
// Środek granic publicznego obszaru, bez użycia dokładnej lokalizacji znaleziska.
const areaMarkers = (data?: Features) => ({type:'FeatureCollection' as const,features:(data?.features ?? []).flatMap(feature=>{
  if(feature.geometry.type==='Point')return [];
  const rings=feature.geometry.type==='Polygon' ? [feature.geometry.coordinates[0]] : feature.geometry.coordinates.map(polygon=>polygon[0]);
  const coordinates=rings.flat();
  if(!coordinates.length)return [];
  const reference=coordinates[0][0];
  const longitudes=coordinates.map(([longitude])=>reference+((longitude-reference+540)%360)-180);
  const latitudes=coordinates.map(([,latitude])=>latitude);
  const longitude=(Math.min(...longitudes)+Math.max(...longitudes))/2;
  const latitude=(Math.min(...latitudes)+Math.max(...latitudes))/2;
  return [{...feature,geometry:{type:'Point' as const,coordinates:[((longitude+540)%360)-180,latitude] as [number,number]}}];
})});
const empty = { type: 'FeatureCollection' as const, features: [] };
export function InteractiveMap({ data, selectedId, focus, mapId, readOnly=false, heatmap=false, approximate=false, markerHint, onLocate, searchCenter, onPick, onSelect, onBounds }: {
  data?: Features; selectedId?: string; focus?: Coordinates; mapId?: string; readOnly?: boolean;
  approximate?: boolean; heatmap?: boolean; markerHint?: string; onLocate?: (point: Coordinates) => void; searchCenter?: Coordinates;
  onPick: (point: Coordinates) => void; onSelect: (id: string) => void; onBounds: (bbox: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const popup = useRef<Popup | null>(null);
  const callbacks = useRef({onPick,onSelect,onBounds,readOnly,onLocate,heatmap,approximate}); callbacks.current={onPick,onSelect,onBounds,readOnly,onLocate,heatmap,approximate};
  const currentData = useRef(data); currentData.current=data;
  const [ready,setReady] = useState(false);
  const [error,setError] = useState('');
  const styleUrl = import.meta.env.VITE_MAP_STYLE_URL?.trim();

  useEffect(() => {
    if (!styleUrl || !container.current) return;
    let disposed=false;
    void Promise.all([import('maplibre-gl'),import('maplibre-gl/dist/maplibre-gl.css'),import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url')]).then(([libre,,worker])=>{
      if (disposed || !container.current) return;
      libre.setWorkerUrl(worker.default);
      const view = new libre.Map({container:container.current,style:styleUrl,center:[19.1,52.05],zoom:5.5,attributionControl:false,renderWorldCopies:false});
      map.current=view;
      view.addControl(new libre.NavigationControl(),'top-right');
      view.addControl(new libre.AttributionControl({compact:false}));
      const bounds=()=>{
        const b=view.getBounds();
        const west=Math.max(-180,b.getWest()),east=Math.min(180,b.getEast()),south=Math.max(-90,b.getSouth()),north=Math.min(90,b.getNorth());
        callbacks.current.onBounds(east-west<=120 && north-south<=80 ? [west,south,east,north].map(v=>v.toFixed(6)).join(',') : '');
      };
      view.on('load',()=>{
        view.addSource('findings',{type:'geojson',data:points(currentData.current),cluster:true,clusterMaxZoom:13,clusterRadius:45});
        view.addSource('density',{type:'geojson',data:points(currentData.current)});
        view.addLayer({id:'finding-heatmap',type:'heatmap',source:'density',layout:{visibility:callbacks.current.heatmap ? 'visible' : 'none'},paint:{
          'heatmap-weight':1,'heatmap-intensity':1,'heatmap-radius':30,'heatmap-opacity':0.8,
          'heatmap-color':['interpolate',['linear'],['heatmap-density'],0,'rgba(40,90,60,0)',0.2,'#6b9f69',0.4,'#b6ce65',0.65,'#f0ce58',0.85,'#e28b37',1,'#bb4937']
        }});
        view.addSource('approximate-findings',{type:'geojson',data:currentData.current ?? empty});
        view.addLayer({id:'approximate-fill',type:'fill',source:'approximate-findings',filter:['==','$type','Polygon'],layout:{visibility:callbacks.current.approximate ? 'visible' : 'none'},paint:{'fill-color':'#bd883d','fill-opacity':0.22}});
        view.addLayer({id:'approximate-outline',type:'line',source:'approximate-findings',filter:['==','$type','Polygon'],layout:{visibility:callbacks.current.approximate ? 'visible' : 'none'},paint:{'line-color':'#996522','line-width':2}});
        view.addSource('approximate-markers',{type:'geojson',data:areaMarkers(currentData.current)});
        view.addLayer({id:'approximate-markers',type:'circle',source:'approximate-markers',maxzoom:approximateMarkerMaxZoom,layout:{visibility:callbacks.current.approximate ? 'visible' : 'none'},paint:{'circle-color':'#b7803d','circle-radius':9,'circle-stroke-color':'#fff','circle-stroke-width':3}});
        view.addSource('search-center',{type:'geojson',data:empty});
        view.addLayer({id:'search-center',type:'circle',source:'search-center',paint:{'circle-radius':8,'circle-color':'#385a83','circle-stroke-width':3,'circle-stroke-color':'#fff'}});
        view.addLayer({id:'finding-clusters',type:'circle',source:'findings',filter:['has','point_count'],paint:{'circle-color':'#345a3e','circle-radius':22,'circle-stroke-color':'#eef0dd','circle-stroke-width':3}});
        view.addLayer({id:'finding-count',type:'symbol',source:'findings',filter:['has','point_count'],layout:{'text-field':['get','point_count_abbreviated'],'text-size':13},paint:{'text-color':'#ffffff'}});
        view.addLayer({id:'finding-points',type:'circle',source:'findings',filter:['!', ['has','point_count']],paint:{'circle-color':'#64834c','circle-radius':9,'circle-stroke-color':'#fff','circle-stroke-width':3}});
        setReady(true); setError(''); bounds();
      });
      view.on('moveend',bounds);
      view.on('click',event=>{
        if (!view.getLayer('finding-points')) return;
        popup.current?.remove(); popup.current=null;
        if(callbacks.current.onLocate){
          const location=event.lngLat.wrap();
          callbacks.current.onLocate({latitude:Number(location.lat.toFixed(6)),longitude:Number(location.lng.toFixed(6))});return;
        }
        if(callbacks.current.heatmap && !callbacks.current.approximate)return;
        const hit=view.queryRenderedFeatures(event.point,{layers:callbacks.current.approximate ? ['approximate-markers','approximate-fill'] : ['finding-clusters','finding-points']})[0];
        if (hit?.properties?.cluster_id != null && hit.geometry.type==='Point') {
          const center=hit.geometry.coordinates as [number,number];
          void (view.getSource('findings') as GeoJSONSource).getClusterExpansionZoom(Number(hit.properties.cluster_id))
            .then(zoom=>{if(!disposed)view.easeTo({center,zoom});}).catch(()=>setError('Nie udało się rozwinąć klastra. Przybliż mapę ręcznie.'));
        } else if (hit?.properties?.id) {
          if(callbacks.current.approximate && hit.geometry.type==='Point')view.easeTo({center:hit.geometry.coordinates as [number,number],zoom:13});
          callbacks.current.onSelect(String(hit.properties.id));
        }
        else {
          if(callbacks.current.readOnly)return;
          const location=event.lngLat.wrap();
          const point={latitude:Number(location.lat.toFixed(6)),longitude:Number(location.lng.toFixed(6))};
          const content=document.createElement('div');
          const heading=document.createElement('strong'); heading.textContent='Wybrane miejsce';
          const coordinates=document.createElement('p'); coordinates.textContent=`${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`;
          const button=document.createElement('button'); button.type='button'; button.className='map-add-finding'; button.textContent='Dodaj znalezisko';
          button.addEventListener('click',click=>{
            click.stopPropagation();
            popup.current?.remove(); popup.current=null;
            callbacks.current.onPick(point);
          });
          content.append(heading,coordinates,button);
          popup.current=new libre.Popup({closeOnClick:false,offset:12,className:'finding-picker-popup',maxWidth:'260px'})
            .setLngLat([point.longitude,point.latitude]).setDOMContent(content).addTo(view);
          const close=popup.current.getElement().querySelector('button.maplibregl-popup-close-button');
          close?.setAttribute('aria-label','Zamknij wybór miejsca'); close?.setAttribute('title','Zamknij');
        }
      });
      view.on('error',()=>setError('Nie udało się wczytać części mapy. Sprawdź połączenie lub użyj lokalizacji GPS w formularzu.'));
    }).catch(()=>{if(!disposed)setError('Mapa jest niedostępna. Przeglądarka musi obsługiwać WebGL. Możesz użyć lokalizacji GPS w formularzu.');});
    return ()=>{disposed=true;popup.current?.remove();popup.current=null;map.current?.remove();map.current=null;};
  },[styleUrl]);
  useEffect(()=>{popup.current?.remove();popup.current=null;},[mapId,selectedId,readOnly]);
  useEffect(()=>{
    if(!ready || !map.current)return;
    for(const source of ['findings','density'])(map.current.getSource(source) as GeoJSONSource).setData(points(data));
    (map.current.getSource('approximate-findings') as GeoJSONSource).setData(data ?? empty);
    (map.current.getSource('approximate-markers') as GeoJSONSource).setData(areaMarkers(data));
  },[data,ready]);
  useEffect(()=>{
    if(!ready || !map.current)return;
    for(const layer of ['finding-clusters','finding-count','finding-points'])map.current.setLayoutProperty(layer,'visibility',heatmap || approximate ? 'none' : 'visible');
    map.current.setLayoutProperty('finding-heatmap','visibility',heatmap && !approximate ? 'visible' : 'none');
    for(const layer of ['approximate-fill','approximate-outline','approximate-markers'])map.current.setLayoutProperty(layer,'visibility',approximate ? 'visible' : 'none');
    popup.current?.remove();popup.current=null;
  },[heatmap,approximate,ready]);
  useEffect(()=>{
    if(ready && map.current?.getSource('search-center'))(map.current.getSource('search-center') as GeoJSONSource).setData(searchCenter ? {type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Point',coordinates:[searchCenter.longitude,searchCenter.latitude]},properties:{}}]} : empty);
  },[searchCenter,ready]);
  useEffect(()=>{if(!ready || !map.current)return;map.current.setPaintProperty('finding-points','circle-color',['case',['==',['get','id'],selectedId ?? ''],'#b7803d','#64834c']);map.current.setPaintProperty('approximate-outline','line-width',['case',['==',['get','id'],selectedId ?? ''],4,2]);},[selectedId,ready]);
  useEffect(()=>{if(ready && focus)map.current?.easeTo({center:[focus.longitude,focus.latitude],zoom:Math.max(map.current.getZoom(),approximate ? 13 : 10)});},[focus?.latitude,focus?.longitude,ready,approximate]);
  return <section className="map-card interactive-map" aria-label="Mapa Twoich znalezisk"><div className="map-canvas" ref={container} />
    {!styleUrl && <div className="map-empty"><h3>Mapa jest niedostępna</h3><p>Możesz nadal dodać znalezisko, korzystając z lokalizacji GPS w formularzu.</p></div>}
    {styleUrl && !ready && !error && <span className="map-label" role="status">Wczytywanie mapy…</span>}
    {error && <p className="map-error" role="alert">{error}</p>}
    {ready && <span className="map-label">{onLocate ? 'Kliknij mapę, aby wskazać środek wyszukiwania' : approximate ? 'Obszary przybliżone · średnica 1 km' : heatmap ? 'Gęstość zarejestrowanych obserwacji' : markerHint ?? (readOnly ? 'Wybierz znacznik, aby zobaczyć znalezisko' : 'Kliknij mapę, a następnie „Dodaj znalezisko”')}</span>}
  </section>;
}
