import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { DashboardSidebar } from '../../components/DashboardSidebar';
import { useAuth } from '../auth/AuthProvider';
import { PhotoPicker } from '../photos/PhotoPicker';
import { identifyMushroom } from '../photos/api';
import { species } from './api';
import { fieldGuide } from './fieldGuide';

export function MushroomIdentificationPage() {
  const {user} = useAuth();
  const [files, setFiles] = useState<File[]>([]);
  const analysis = useMutation({mutationFn: identifyMushroom});
  const catalog = useQuery({queryKey:['species'], queryFn:species});
  const normalize = (name?:string | null) => name?.trim().toLowerCase();

  return <div className="dashboard-shell">
    <DashboardSidebar active="identify" admin={user?.role==='ADMIN'} />
    <main className="dashboard-main mushroom-page">
      <section className="page-heading"><div><h1>Rozpoznawanie grzybów</h1></div></section>
      <section className="card mushroom-section" aria-label="Rozpoznawanie ze zdjęć">
        <p className="sharing-warning"><strong>Wynik to propozycja gatunku.</strong> Nie używaj go do oceny jadalności. Jeśli nie masz pewności co do gatunku, nie jedz grzyba. Możesz skonsultować cały okaz w stacji sanitarno-epidemiologicznej.</p>
        <p>Zrób od jednego do trzech zdjęć tego samego okazu. Pokaż kapelusz z góry, jego spód oraz cały trzon z podstawą.</p>
        <PhotoPicker identification files={files} remaining={3} disabled={analysis.isPending}
          onChange={next=>{setFiles(next);analysis.reset();}} />
        <p className="photo-help">Po kliknięciu przycisku wybrane zdjęcia trafią do usługi mushroom.id.</p>
        <button className="secondary-button" type="button" disabled={!files.length || analysis.isPending}
          onClick={()=>analysis.mutate(files)}>{analysis.isPending ? 'Rozpoznawanie…' : 'Zaproponuj gatunek ze zdjęć'}</button>
        {analysis.isError && <p className="form-alert" role="alert">{analysis.error.message}</p>}
        {analysis.data && <div aria-live="polite">
          {analysis.data.length===0 ? <p>Nie znaleziono sugestii.</p> : <ol className="mushroom-suggestions">{analysis.data.map(({scientificName, polishName, score})=>{
            const local = catalog.data?.find(item=>normalize(item.latinName)===normalize(scientificName));
            const guide = fieldGuide.find(item=>normalize(item.scientificName)===normalize(scientificName));
            return <li key={scientificName}>
              <strong>{local?.polishName ?? guide?.polishName ?? (polishName || 'Brak polskiej nazwy w źródłach')}</strong>
              <span><i>{scientificName}</i> · wynik modelu {Math.round(score*100)}%</span>
            </li>;
          })}</ol>}
        </div>}
      </section>
      <section className="card mushroom-section" aria-labelledby="field-guide-title">
        <h2 id="field-guide-title">Atlas wybranych grzybów</h2>
        <p>Opisy dotyczą znanych gatunków. Żadna z kart nie potwierdza jadalności okazu ze zdjęcia.</p>
        <div className="mushroom-guide">{fieldGuide.map(entry=><article key={entry.scientificName}>
          <h3>{entry.polishName}</h3>
          <i>{entry.scientificName}</i>
          <p><strong>{entry.category}</strong></p>
          <p>{entry.description}</p>
        </article>)}</div>
        <p className="photo-help">Źródła atlasu: <a href="https://www.lasy.gov.pl/pl/informacje/publikacje/do-poczytania/plakat-o-grzybach">Lasy Państwowe</a> · <a href="https://www.gov.pl/web/psse-kamien-pomorski/trujace-grzyby---nie-tylko-muchomor-sromotnikowy">Państwowa Inspekcja Sanitarna</a></p>
      </section>
    </main>
  </div>;
}
