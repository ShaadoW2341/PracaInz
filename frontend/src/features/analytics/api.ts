import { request } from '../../api/http';
import type { Filters, Observation, Page } from '../maps/api';
import type { Coordinates } from '../maps/ObservationForm';

export type Summary = { observationCount:number; totalQuantity:number; speciesCount:number; unknownCount:number; firstObservedOn:string|null; lastObservedOn:string|null };
export type SpeciesCount = { speciesId:number; speciesName:string; observationCount:number; totalQuantity:number };
export type MonthCount = { month:string; observationCount:number };
export type Stats = { summary:Summary; species:SpeciesCount[]; months:MonthCount[] };
export type Nearby = { observation:Observation; distanceMeters:number };
function query(filters:Filters, extra:Record<string,string>={}) {
  return new URLSearchParams(Object.fromEntries(Object.entries({...filters,...extra}).filter(([,value])=>value!==''))).toString();
}
export async function statistics(id:string, filters:Filters, bbox:string):Promise<Stats> {
  const suffix=query(filters,{bbox});
  const [summary,species,months]=await Promise.all([
    request<Summary>(`/api/maps/${id}/analytics/summary?${suffix}`),
    request<SpeciesCount[]>(`/api/maps/${id}/analytics/by-species?${suffix}`),
    request<MonthCount[]>(`/api/maps/${id}/analytics/by-month?${suffix}`),
  ]);
  return {summary,species,months};
}
export const nearby=(id:string,filters:Filters,center:Coordinates,radius:number,page:number)=>request<Page<Nearby>>(`/api/maps/${id}/observations/nearby?${query(filters,{lat:String(center.latitude),lon:String(center.longitude),radiusMeters:String(radius),page:String(page),size:'20'})}`);
