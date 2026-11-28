package pl.mycomap.analytics;

import java.time.LocalDate;
import pl.mycomap.mushroommap.MapDtos.Observation;

public final class AnalyticsDtos {
    private AnalyticsDtos() {}
    public record Summary(long observationCount,long totalQuantity,long speciesCount,long unknownCount,LocalDate firstObservedOn,LocalDate lastObservedOn) {}
    public record SpeciesCount(long speciesId,String speciesName,long observationCount,long totalQuantity) {}
    public record MonthCount(String month,long observationCount) {}
    public record NearbyObservation(Observation observation,double distanceMeters) {}
}
