import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getNote, saveNote, type Share } from './api';

export function MapShareNote({map,share}:{map:string; share?:Share}) {
  const client=useQueryClient();
  const key=['maps',map,'recipient-note',share?.id ?? 'received'];
  const note=useQuery({queryKey:key,queryFn:()=>getNote(map,share?.id),retry:false,refetchInterval:share ? false : 15000});
  const [draft,setDraft]=useState<string>();
  const save=useMutation({
    mutationFn:(text:string)=>saveNote(map,share!.id,text),
    onSuccess:value=>{client.setQueryData(key,value);setDraft(undefined);}
  });
  if(note.isError)return <p role="alert">Nie udało się pobrać notatki. <button className="text-button" onClick={()=>void note.refetch()}>Spróbuj ponownie</button></p>;
  if(!note.data)return share ? <p role="status">Wczytywanie notatki…</p> : null;
  if(!share)return note.data.text ? <section className="shared-access-note"><div style={{minWidth:0}}><strong>Notatka do mapy od właściciela</strong><p className="observation-note" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{note.data.text}</p></div></section> : null;
  return <form className="map-form" onSubmit={event=>{event.preventDefault();save.mutate(draft ?? '');}}>
    <label>Notatka do mapy dla {share.username}<textarea maxLength={2000} disabled={save.isPending} value={draft ?? note.data.text}
      onChange={event=>{setDraft(event.target.value);save.reset();}} /></label>
    {(draft ?? note.data.text).length > 2000 && <p className="photo-help">Skróć notatkę do 2000 znaków przed zapisaniem zmian.</p>}
    <button className="secondary-button" disabled={save.isPending || draft===undefined || draft===note.data.text || draft.length>2000}>Zapisz notatkę</button>
    {note.data.text && <button className="text-button danger" type="button" disabled={save.isPending} onClick={()=>save.mutate('')}>Usuń notatkę</button>}
    {save.isSuccess && <p role="status">Zapisano zmiany.</p>}
    {save.isError && <p role="alert">{save.error.message}</p>}
  </form>;
}
