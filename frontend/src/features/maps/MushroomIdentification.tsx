import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { DashboardSidebar } from '../../components/DashboardSidebar';
import { useAuth } from '../auth/AuthProvider';
import { PhotoPicker } from '../photos/PhotoPicker';
import { identifyMushroom } from '../photos/api';
import { species } from './api';
import { fieldGuide, findLookAlikes, lookAlikesSource } from './fieldGuide';

const edibilityLabels = new Map([
  ['choice', 'Jadalny'],
  ['edible', 'Jadalny'],
  ['edible when cooked', 'Jadalny po obróbce termicznej'],
  ['caution', 'Wymaga ostrożności'],
  ['medicinal', 'Opisywany jako leczniczy (brak oceny jadalności)'],
  ['inedible', 'Niejadalny'],
  ['poisonous', 'Trujący'],
  ['deadly', 'Śmiertelnie trujący'],
]);

export function MushroomIdentificationPage() {
  const {user} = useAuth();
  const [files, setFiles] = useState<File[]>([]);
  const analysis = useMutation({mutationFn: identifyMushroom});
  const catalog = useQuery({queryKey:['species'], queryFn:species});
  const normalize = (name?:string | null) => name?.trim().toLowerCase();
  const suggestedSpecies = new Set(analysis.data?.map(item=>normalize(item.scientificName)));

  return <div className="dashboard-shell">
    <DashboardSidebar active="identify" admin={user?.role==='ADMIN'} />
    <main className="dashboard-main mushroom-page">
      <section className="page-heading"><div><h1>Rozpoznawanie grzybów</h1></div></section>
      <section className="card mushroom-section" aria-label="Rozpoznawanie ze zdjęć">
        <p className="sharing-warning"><strong>Wynik to propozycja gatunku.</strong> Nie używaj go do oceny jadalności. Jeśli nie masz pewności co do gatunku, nie jedz grzyba. Możesz skonsultować cały okaz w stacji sanitarno-epidemiologicznej.</p>
        <aside className="mushroom-photo-instructions" aria-labelledby="mushroom-photo-instructions-title">
          <h2 id="mushroom-photo-instructions-title">Jak zrobić zdjęcia?</h2>
          <p>Dodaj <strong>od 1 do 3 zdjęć tego samego okazu</strong>.</p>
          <p>Pokaż <strong>kapelusz z góry</strong>, <strong>jego spód</strong> oraz <strong>cały trzon z podstawą</strong>.</p>
        </aside>
        <PhotoPicker identification files={files} remaining={3} disabled={analysis.isPending}
          onChange={next=>{setFiles(next);analysis.reset();}} />
        <p className="photo-help">Po kliknięciu przycisku MycoMap wyśle wybrane zdjęcia do zewnętrznej usługi firmy Kindwise (Mushroom.id), która zaproponuje gatunek grzyba.</p>
        <button className="secondary-button" type="button" disabled={!files.length || analysis.isPending}
          onClick={()=>analysis.mutate(files)}>{analysis.isPending ? 'Rozpoznawanie…' : 'Zaproponuj gatunek ze zdjęć'}</button>
        {analysis.isError && <p className="form-alert" role="alert">{analysis.error.message}</p>}
        {analysis.data && <div aria-live="polite">
          {analysis.data.length > 0 && <p className="sharing-warning mushroom-result-warning">Dane Kindwise opisują sugerowany gatunek. <strong>Nie potwierdzają jadalności okazu ze zdjęcia.</strong></p>}
          {analysis.data.length===0 ? <p>Nie znaleziono sugestii.</p> : <ol className="mushroom-suggestions">{analysis.data.map(({scientificName, polishName, score, edibility}, index)=>{
            const local = catalog.data?.find(item=>normalize(item.latinName)===normalize(scientificName));
            const guide = fieldGuide.find(item=>normalize(item.scientificName)===normalize(scientificName));
            const lookAlikes = index === 0 ? findLookAlikes(scientificName) : [];
            return <li key={scientificName}>
              <strong>{local?.polishName ?? guide?.polishName ?? (polishName || 'Brak polskiej nazwy w źródłach')}</strong>
              <span><i>{scientificName}</i> · wynik modelu {Math.round(score*100)}%</span>
              <span className="photo-help">
                Jadalność sugerowanego gatunku (Kindwise): {edibilityLabels.get(edibility?.trim().toLowerCase() ?? '') ?? 'Brak informacji o jadalności'}
              </span>
              {index === 0 && <details className="mushroom-lookalikes">
                <summary>Z czym można pomylić ten gatunek?</summary>
                {lookAlikes.length > 0 ? <>
                  <ul>{lookAlikes.map(other=><li key={other.scientificName}>
                    {other.polishName} (<i>{other.scientificName}</i>)
                  </li>)}</ul>
                  <a className="photo-help" href={lookAlikesSource}>Porównania gatunków w atlasie Lasów Państwowych</a>
                </> : <p className="photo-help">Atlas MycoMap nie zawiera porównań dla tej sugestii.</p>}
              </details>}
            </li>;
          })}</ol>}
        </div>}
      </section>
      <section className="card mushroom-section" aria-labelledby="field-guide-title">
        <h2 id="field-guide-title">Atlas wybranych grzybów</h2>
        <p>Opisy dotyczą znanych gatunków. Żadna z kart nie potwierdza jadalności okazu ze zdjęcia.</p>
        <div className="mushroom-guide">{fieldGuide.map(entry=>{
          const suggested = suggestedSpecies.has(normalize(entry.scientificName));
          return <article key={entry.scientificName} className={suggested ? 'mushroom-guide-suggested' : undefined}>
          {suggested && <span className="mushroom-guide-label">Sugestia modelu</span>}
          <h3>{entry.polishName}</h3>
          <i>{entry.scientificName}</i>
          <p><strong>{entry.category}</strong></p>
          <p>{entry.description}</p>
          </article>;
        })}</div>
        <p className="photo-help">Źródła atlasu: <a href="https://www.lasy.gov.pl/pl/informacje/publikacje/do-poczytania/plakat-o-grzybach">Plakat Lasów Państwowych</a> · <a href="https://www.lasy.gov.pl/pl/informacje/publikacje/do-poczytania/grzyby-polskich-lasow/grzyby-polskich-lasow_internet-1.pdf">Grzyby polskich lasów</a> · <a href="https://www.gov.pl/web/psse-kamien-pomorski/trujace-grzyby---nie-tylko-muchomor-sromotnikowy">Państwowa Inspekcja Sanitarna</a></p>
      </section>
    </main>
  </div>;
}
