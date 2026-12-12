package pl.mycomap.mushroommap;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import pl.mycomap.common.ApiException;
import pl.mycomap.sharing.MapAccessService.Access;
import java.time.LocalDate;
import java.util.Arrays;

public final class ObservationQuery {
    private ObservationQuery() {}
    public static String filter(MapSqlParameterSource params, Long species, LocalDate from, LocalDate to, String bbox,Access permission) {
        if (from != null && to != null && from.isAfter(to)) throw invalid("Początek zakresu dat musi poprzedzać koniec.");
        String sql = "WHERE o.map_id=:map";
        if (species != null) { sql+=" AND o.species_id=:species"; params.addValue("species",species); }
        if (from != null) { sql+=" AND o.observed_on>=:from"; params.addValue("from",from); }
        if (to != null) { sql+=" AND o.observed_on<=:to"; params.addValue("to",to); }
        if (bbox != null && !bbox.isBlank()) {
            double[] b;
            try { b = Arrays.stream(bbox.split(",",-1)).mapToDouble(Double::parseDouble).toArray(); }
            catch (NumberFormatException e) { throw invalid("Nieprawidłowy obszar mapy."); }
            if (b.length != 4 || Arrays.stream(b).anyMatch(v -> !Double.isFinite(v)) || b[0]<-180 || b[2]>180 || b[1]<-90 || b[3]>90 || b[0]>=b[2] || b[1]>=b[3] || b[2]-b[0]>120 || b[3]-b[1]>80) throw invalid("Nieprawidłowy lub zbyt duży obszar. Przybliż mapę.");
            params.addValue("west",b[0]).addValue("south",b[1]).addValue("east",b[2]).addValue("north",b[3]);
            sql+=permission.coarse()
                    ? " AND ST_DWithin(("+permission.locationSql()+")::geography,ST_MakeEnvelope(:west,:south,:east,:north,4326)::geography,500)"
                    : " AND o.location && ST_MakeEnvelope(:west,:south,:east,:north,4326)";
        }
        return sql;
    }
    private static ApiException invalid(String message) { return new ApiException(HttpStatus.BAD_REQUEST,"VALIDATION_ERROR",message); }
}
