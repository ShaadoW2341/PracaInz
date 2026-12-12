import { useState } from 'react';
import { requestBlob } from '../../api/http';
import type { Filters } from './api';

export function ExportButtons({mapId,filters,bbox='',disabled=false}:{mapId:string;filters:Filters;bbox?:string;disabled?:boolean}) {
  const [pending,setPending]=useState(''),[error,setError]=useState('');
  async function download(format:'csv'|'geojson') {
    if(pending)return;setPending(format);setError('');
    try {
      const params=new URLSearchParams({format});
      for(const [key,value] of Object.entries({...filters,bbox}))if(value)params.set(key,value);
      const blob=await requestBlob(`/api/maps/${mapId}/export?${params}`);
      const url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download=`mycomap-observations.${format}`;document.body.append(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(cause){setError(cause instanceof Error ? cause.message : 'Nie udało się pobrać pliku.');}
    finally{setPending('');}
  }
  return <div className="export-panel"><div className="export-actions" role="group" aria-label="Eksport znalezisk"><span>Eksport znalezisk:</span><button className="secondary-button" disabled={disabled || !!pending} onClick={()=>void download('csv')}>{pending==='csv' ? 'Pobieranie…' : 'Pobierz CSV'}</button><button className="secondary-button" disabled={disabled || !!pending} onClick={()=>void download('geojson')}>{pending==='geojson' ? 'Pobieranie…' : 'Pobierz GeoJSON'}</button></div><p className="photo-help">Wybrane gatunki i daty, maksymalnie 10 000 obserwacji. Precyzja i prywatność jak w widoku mapy; pliki nie zawierają zdjęć. Dla przybliżenia GeoJSON zawiera obszary, a CSV ich umowne środki i promień.</p>{error && <p className="form-alert" role="alert">{error}</p>}</div>;
}
