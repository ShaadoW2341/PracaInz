import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getNote, saveNote, type Share } from './api';

export function FindingNote({map,observation,share}:{map:string; observation:string; share?:Share}) {
  const client=useQueryClient();
  const key=['maps',map,'recipient-note',observation,share?.id ?? 'received'];
  const note=useQuery({queryKey:key,queryFn:()=>getNote(map,observation,share?.id),retry:false,refetchInterval:share ? false : 15000});
  const [draft,setDraft]=useState<string>();
  const save=useMutation({
    mutationFn:(text:string)=>saveNote(map,observation,share!.id,text),
    onSuccess:value=>{client.setQueryData(key,value);setDraft(undefined);}
  });
  if(note.isError)return <p role="alert">Nie udało się pobrać notatki. <button className="text-button" onClick={()=>void note.refetch()}>Spróbuj ponownie</button></p>;
  if(!note.data)return share ? <p role="status">Wczytywanie notatki…</p> : null;
  if(!share)return note.data.text ? <section className="card observation-card"><h3>Notatka od właściciela dla Ciebie</h3><p className="observation-note" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{note.data.text}</p></section> : null;
  return <form className="map-form" onSubmit={event=>{event.preventDefault();save.mutate(draft ?? '');}}>
    <label>Notatka dla {share.username}<textarea maxLength={2000} disabled={save.isPending} value={draft ?? note.data.text}
      onChange={event=>{setDraft(event.target.value);save.reset();}} /></label>
    <button className="secondary-button" disabled={save.isPending || draft===undefined || draft===note.data.text}>Zapisz notatkę</button>
    {note.data.text && <button className="text-button danger" type="button" disabled={save.isPending} onClick={()=>save.mutate('')}>Usuń notatkę</button>}
    {save.isSuccess && <p role="status">Zapisano zmiany.</p>}
    {save.isError && <p role="alert">{save.error.message}</p>}
  </form>;
}
