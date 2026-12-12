package pl.mycomap.analytics;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.mycomap.common.ApiException;
import pl.mycomap.mushroommap.*;
import pl.mycomap.sharing.MapAccessService;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;

@Service @Transactional(readOnly=true)
public class ExportService {
    public record File(byte[] bytes,String extension,String contentType) {}
    private final NamedParameterJdbcTemplate jdbc;
    private final MapAccessService access;
    private final ObjectMapper json;
    public ExportService(NamedParameterJdbcTemplate jdbc,MapAccessService access,ObjectMapper json){this.jdbc=jdbc;this.access=access;this.json=json;}
    public File export(UUID actor,UUID map,String format,Long species,LocalDate from,LocalDate to,String bbox) {
        var permission=access.read(actor,map);
        if(!Set.of("csv","geojson").contains(format))throw new ApiException(HttpStatus.BAD_REQUEST,"VALIDATION_ERROR","Wybierz format CSV lub GeoJSON.");
        var params=new MapSqlParameterSource("map",map);
        var rows=jdbc.query(MapService.observationSelect(permission)+ObservationQuery.filter(params,species,from,to,bbox,permission)+" ORDER BY o.observed_on,o.id LIMIT 10001",params,MapService.OBS_ROW);
        if(rows.size()>10000)throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE,"EXPORT_TOO_LARGE","Eksport obejmuje maksymalnie 10 000 obserwacji. Zawęź zakres dat, gatunek lub obszar.");
        if(format.equals("csv")) {
            var csv=new StringBuilder("\uFEFFid;gatunek;nazwa_lacinska;data;liczba_sztuk;szerokosc;dlugosc;precyzja;promien_przyblizenia_m;notatka\r\n");
            for(var row:rows)csv.append(String.join(";",cell(row.id().toString()),cell(row.speciesName()),cell(row.latinName()),cell(row.observedOn().toString()),String.valueOf(row.quantity()),String.valueOf(row.latitude()),String.valueOf(row.longitude()),cell(permission.precision().name()),permission.coarse() ? "500" : "0",cell(row.description()))).append("\r\n");
            return new File(csv.toString().getBytes(StandardCharsets.UTF_8),"csv","text/csv;charset=UTF-8");
        }
        var features=rows.stream().map(row->Map.of("type","Feature","id",row.id(),"geometry",row.approximationArea()!=null ? row.approximationArea() : new MapDtos.Geometry("Point",List.of(row.longitude(),row.latitude())),"properties",Map.of("speciesName",row.speciesName(),"speciesId",row.speciesId(),"observedOn",row.observedOn(),"quantity",row.quantity(),"description",row.description(),"precision",permission.precision(),"approximationRadiusMeters",permission.coarse() ? 500 : 0))).toList();
        try{return new File(json.writeValueAsBytes(Map.of("type","FeatureCollection","features",features)),"geojson","application/geo+json;charset=UTF-8");}
        catch(JsonProcessingException e){throw new IllegalStateException("Cannot serialize export",e);}
    }
    private String cell(String value) {
        if(value==null)value="";
        if(value.matches("(?s)^[\\s\\p{Cc}\\p{Cf}]*[=+@-].*"))value="'"+value;
        return "\""+value.replace("\"","\"\"")+"\"";
    }
}
