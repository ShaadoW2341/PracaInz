package pl.mycomap.analytics;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.mycomap.common.ApiException;
import pl.mycomap.mushroommap.MapDtos.Page;
import pl.mycomap.mushroommap.MapService;
import pl.mycomap.mushroommap.ObservationQuery;
import pl.mycomap.sharing.MapAccessService;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.*;
import static pl.mycomap.analytics.AnalyticsDtos.*;

@Service @Transactional(readOnly=true)
public class AnalyticsService {
    private final NamedParameterJdbcTemplate jdbc;
    private final MapAccessService access;
    public AnalyticsService(NamedParameterJdbcTemplate jdbc,MapAccessService access) { this.jdbc=jdbc;this.access=access; }
    private record Query(MapSqlParameterSource params,String where) {}
    private Query query(UUID actor,UUID map,Long species,LocalDate from,LocalDate to,String bbox) {
        var permission=access.read(actor,map);
        var params=new MapSqlParameterSource("map",map);
        return new Query(params,ObservationQuery.filter(params,species,from,to,bbox,permission));
    }
    public Summary summary(UUID actor,UUID map,Long species,LocalDate from,LocalDate to,String bbox) {
        var q=query(actor,map,species,from,to,bbox);
        return jdbc.queryForObject("""
                SELECT count(*) observation_count,coalesce(sum(o.quantity),0) total_quantity,
                count(DISTINCT o.species_id) FILTER (WHERE o.species_id<>1) species_count,
                count(*) FILTER (WHERE o.species_id=1) unknown_count,
                min(o.observed_on) first_date,max(o.observed_on) last_date FROM observations o
                """+q.where(),q.params(),(rs,n)->new Summary(rs.getLong("observation_count"),rs.getLong("total_quantity"),rs.getLong("species_count"),rs.getLong("unknown_count"),rs.getObject("first_date",LocalDate.class),rs.getObject("last_date",LocalDate.class)));
    }
    public List<SpeciesCount> bySpecies(UUID actor,UUID map,Long species,LocalDate from,LocalDate to,String bbox) {
        var q=query(actor,map,species,from,to,bbox);
        return jdbc.query("SELECT o.species_id,s.polish_name,count(*) observation_count,sum(o.quantity) total_quantity FROM observations o JOIN mushroom_species s ON s.id=o.species_id "+q.where()+" GROUP BY o.species_id,s.polish_name ORDER BY observation_count DESC,s.polish_name,o.species_id",q.params(),(rs,n)->new SpeciesCount(rs.getLong("species_id"),rs.getString("polish_name"),rs.getLong("observation_count"),rs.getLong("total_quantity")));
    }
    public List<MonthCount> byMonth(UUID actor,UUID map,Long species,LocalDate from,LocalDate to,String bbox) {
        var q=query(actor,map,species,from,to,bbox);
        // Validate explicit bounds before querying or allocating a potentially enormous series.
        if(from!=null && to!=null)validateMonths(YearMonth.from(from),YearMonth.from(to));
        var rows=jdbc.query("SELECT date_trunc('month',o.observed_on)::date AS month_start,count(*) observation_count FROM observations o "+q.where()+" GROUP BY month_start ORDER BY month_start",q.params(),(rs,n)->new MonthCount(YearMonth.from(rs.getObject("month_start",LocalDate.class)).toString(),rs.getLong("observation_count")));
        if(rows.isEmpty() && (from==null || to==null))return List.of();
        YearMonth start=from!=null ? YearMonth.from(from) : YearMonth.parse(rows.getFirst().month());
        YearMonth end=to!=null ? YearMonth.from(to) : YearMonth.parse(rows.getLast().month());
        validateMonths(start,end);
        Map<String,Long> counts=new HashMap<>();for(var row:rows)counts.put(row.month(),row.observationCount());
        List<MonthCount> result=new ArrayList<>();
        for(var month=start;!month.isAfter(end);month=month.plusMonths(1))result.add(new MonthCount(month.toString(),counts.getOrDefault(month.toString(),0L)));
        return result;
    }
    private void validateMonths(YearMonth from,YearMonth to) {
        if(ChronoUnit.MONTHS.between(from,to)>=1200)throw invalid("Wykres miesięczny obejmuje maksymalnie 100 lat. Zawęź zakres dat.");
    }
    public Page<NearbyObservation> nearby(UUID actor,UUID map,double lat,double lon,double radius,Long species,LocalDate from,LocalDate to,int page,int size) {
        var permission=access.read(actor,map);
        if(!Double.isFinite(lat)||!Double.isFinite(lon)||!Double.isFinite(radius)||lat< -90||lat>90||lon< -180||lon>180||radius<1||radius>100000)
            throw invalid("Wskaż prawidłowy punkt i promień od 1 do 100 000 metrów.");
        if(page<0||page>100000||size<1||size>100)throw invalid("Nieprawidłowy numer lub rozmiar strony.");
        var params=new MapSqlParameterSource("map",map).addValue("lat",lat).addValue("lon",lon).addValue("radius",radius).addValue("limit",size).addValue("offset",page*size);
        String location="("+permission.locationSql()+")::geography";
        String center="ST_SetSRID(ST_MakePoint(:lon,:lat),4326)::geography";
        String where=ObservationQuery.filter(params,species,from,to,null,permission)+" AND ST_DWithin("+location+","+center+",:radius)";
        long total=jdbc.queryForObject("SELECT count(*) FROM observations o "+where,params,Long.class);
        String select=MapService.observationSelect(permission).replace("SELECT o.id,","SELECT ST_Distance("+location+","+center+") distance_meters,o.id,");
        var items=jdbc.query(select+where+" ORDER BY distance_meters,o.id LIMIT :limit OFFSET :offset",params,(rs,n)->new NearbyObservation(MapService.OBS_ROW.mapRow(rs,n),rs.getDouble("distance_meters")));
        return new Page<>(items,total,page,size);
    }
    private ApiException invalid(String message) {return new ApiException(HttpStatus.BAD_REQUEST,"VALIDATION_ERROR",message);}
}
