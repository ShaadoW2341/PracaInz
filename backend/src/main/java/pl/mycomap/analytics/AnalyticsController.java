package pl.mycomap.analytics;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import pl.mycomap.security.SessionUser;
import pl.mycomap.mushroommap.MapDtos.Page;
import java.time.LocalDate;
import java.util.*;
import static pl.mycomap.analytics.AnalyticsDtos.*;

@RestController @RequestMapping("/api/maps/{id}")
public class AnalyticsController {
    private final AnalyticsService service;
    public AnalyticsController(AnalyticsService service) {this.service=service;}
    @GetMapping("/analytics/summary")
    public Summary summary(@AuthenticationPrincipal SessionUser user,@PathVariable UUID id,@RequestParam(required=false) Long speciesId,@RequestParam(required=false) LocalDate from,@RequestParam(required=false) LocalDate to,@RequestParam(required=false) String bbox) {
        return service.summary(user.id(),id,speciesId,from,to,bbox);
    }
    @GetMapping("/analytics/by-species")
    public List<SpeciesCount> species(@AuthenticationPrincipal SessionUser user,@PathVariable UUID id,@RequestParam(required=false) Long speciesId,@RequestParam(required=false) LocalDate from,@RequestParam(required=false) LocalDate to,@RequestParam(required=false) String bbox) {
        return service.bySpecies(user.id(),id,speciesId,from,to,bbox);
    }
    @GetMapping("/analytics/by-month")
    public List<MonthCount> months(@AuthenticationPrincipal SessionUser user,@PathVariable UUID id,@RequestParam(required=false) Long speciesId,@RequestParam(required=false) LocalDate from,@RequestParam(required=false) LocalDate to,@RequestParam(required=false) String bbox) {
        return service.byMonth(user.id(),id,speciesId,from,to,bbox);
    }
    @GetMapping("/observations/nearby")
    public Page<NearbyObservation> nearby(@AuthenticationPrincipal SessionUser user,@PathVariable UUID id,@RequestParam double lat,@RequestParam double lon,@RequestParam double radiusMeters,@RequestParam(required=false) Long speciesId,@RequestParam(required=false) LocalDate from,@RequestParam(required=false) LocalDate to,@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size) {
        return service.nearby(user.id(),id,lat,lon,radiusMeters,speciesId,from,to,page,size);
    }
}
