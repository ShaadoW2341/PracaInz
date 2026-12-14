import { useMutation } from '@tanstack/react-query';
import { identifyMushroom } from '../photos/api';
import type { Species } from './api';

export function MushroomIdentification({file, species, onSelect, disabled}: {
  file: File;
  species: Species[];
  onSelect: (id: number) => void;
  disabled: boolean;
}) {
  const analysis = useMutation({mutationFn: () => identifyMushroom(file)});
  return <section className="photo-picker">
    <button className="secondary-button" type="button" disabled={disabled || analysis.isPending}
      onClick={() => analysis.mutate()}>
      {analysis.isPending ? 'Rozpoznawanie…' : 'Zaproponuj gatunek ze zdjęcia'}
    </button>
    <p className="photo-help">Przycisk wysyła pierwsze zdjęcie ({file.name}) do mushroom.id. Sugestii nie używaj do oceny jadalności.</p>
    {analysis.isError && <p className="form-alert" role="alert">{analysis.error.message}</p>}
    {analysis.data && <div aria-live="polite">
      {analysis.data.length === 0 ? <p>Nie znaleziono sugestii. Możesz wybrać gatunek ręcznie.</p> :
        <ul>{analysis.data.map(({scientificName, score}) => {
          const match = species.find(item => item.latinName?.trim().toLowerCase() === scientificName.toLowerCase());
          return <li key={scientificName}>
            {match ? `${match.polishName} (${scientificName})` : scientificName} · wynik {Math.round(score * 100)}%
            {match && <button className="text-button" type="button" disabled={disabled}
              onClick={() => onSelect(match.id)}>Wybierz {match.polishName}</button>}
          </li>;
        })}</ul>}
    </div>}
  </section>;
}
