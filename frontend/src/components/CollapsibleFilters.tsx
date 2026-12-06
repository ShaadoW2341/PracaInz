import { useId, useState, type ReactNode } from 'react';

export function CollapsibleFilters({ children, activeCount=0, label='Filtry' }: {
  children:ReactNode; activeCount?:number; label?:string;
}) {
  const [open,setOpen]=useState(false);
  const id=useId();
  return <div className="collapsible-filters">
    <button className="filters-toggle" type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>
      <span>{label}{activeCount>0 ? ` (${activeCount})` : ''}</span><span aria-hidden="true">{open ? 'Zwiń ↑' : 'Rozwiń ↓'}</span>
    </button>
    <div id={id} className="filters-content" data-open={open}>{children}</div>
  </div>;
}
