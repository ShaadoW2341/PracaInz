package pl.mycomap;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;
import pl.mycomap.security.SessionUser;
import pl.mycomap.user.UserRole;
import java.util.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest @AutoConfigureMockMvc @Testcontainers
class AnalyticsIntegrationTest {
    @Container @ServiceConnection
    static PostgreSQLContainer<?> database=new PostgreSQLContainer<>(DockerImageName.parse("postgis/postgis:16-3.5").asCompatibleSubstituteFor("postgres"));
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;
    SessionUser account() {
        UUID id=UUID.randomUUID(); String name="analysis_"+id.toString().substring(0,8);
        jdbc.update("INSERT INTO app_users(id,username,email,password_hash,email_verified) VALUES (?,?,?,'test-only',true)",id,name,name+"@example.com");
        return new SessionUser(id,name,name+"@example.com","test-only",true,UserRole.USER,true,0);
    }
    UUID map(SessionUser owner) {
        UUID id=UUID.randomUUID();jdbc.update("INSERT INTO mushroom_maps(id,owner_id,name) VALUES (?,?,'Analiza')",id,owner.id());return id;
    }
    UUID point(UUID map,long species,int quantity,String date,double lat,double lon) {
        UUID id=UUID.randomUUID();jdbc.update("INSERT INTO observations(id,map_id,species_id,quantity,observed_on,location) VALUES (?,?,?,?,?::date,ST_SetSRID(ST_MakePoint(?,?),4326))",id,map,species,quantity,date,lon,lat);return id;
    }
    JsonNode read(SessionUser actor,String path) throws Exception {
        return json.readTree(mvc.perform(get(path).with(user(actor))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }
    @Test void aggregatesObservationsRatherThanQuantitiesAndFillsMissingMonths() throws Exception {
        var owner=account();var map=map(owner);var other=map(owner);
        point(map,2,100,"2026-01-05",52,23);point(map,3,2,"2026-01-31",52,23);
        point(map,3,3,"2026-03-01",52,23);point(map,1,4,"2026-03-02",52,23);
        point(other,2,999,"2026-02-01",52,23);
        String root="/api/maps/"+map+"/analytics/";
        var summary=read(owner,root+"summary");
        assertThat(summary.get("observationCount").asInt()).isEqualTo(4);
        assertThat(summary.get("totalQuantity").asInt()).isEqualTo(109);
        assertThat(summary.get("speciesCount").asInt()).isEqualTo(2);
        assertThat(summary.get("unknownCount").asInt()).isEqualTo(1);
        var ranking=read(owner,root+"by-species");
        assertThat(ranking.get(0).get("speciesId").asInt()).isEqualTo(3);
        assertThat(ranking.get(0).get("observationCount").asInt()).isEqualTo(2);
        var months=read(owner,root+"by-month?from=2026-01-01&to=2026-03-31");
        assertThat(months.size()).isEqualTo(3);
        assertThat(months.get(1).get("month").asText()).isEqualTo("2026-02");
        assertThat(months.get(1).get("observationCount").asInt()).isZero();
        assertThat(read(owner,root+"summary?speciesId=3&from=2026-03-01&to=2026-03-01").get("totalQuantity").asInt()).isEqualTo(3);
        assertThat(read(owner,root+"summary?bbox=10,10,11,11").get("observationCount").asInt()).isZero();
        assertThat(read(owner,root+"summary?from=2025-01-01&to=2025-12-31").get("speciesCount").asInt()).isZero();
        assertThat(read(owner,root+"by-month?from=2025-01-01&to=2025-12-31").size()).isEqualTo(12);
    }
    @Test void nearbyUsesMetersPaginationFiltersAndHandlesDateLine() throws Exception {
        var owner=account();var map=map(owner);
        var center=point(map,2,1,"2026-01-01",52,23);
        var close=point(map,3,1,"2026-02-01",52.004,23);
        point(map,2,1,"2026-03-01",52.02,23);
        String root="/api/maps/"+map+"/observations/nearby?lat=52&lon=23&radiusMeters=500";
        var result=read(owner,root+"&size=1");
        assertThat(result.get("total").asInt()).isEqualTo(2);
        assertThat(result.get("items").get(0).get("observation").get("id").asText()).isEqualTo(center.toString());
        var next=read(owner,root+"&size=1&page=1").get("items").get(0);
        assertThat(next.get("observation").get("id").asText()).isEqualTo(close.toString());
        assertThat(next.get("distanceMeters").asDouble()).isBetween(440.0,450.0);
        assertThat(read(owner,root+"&speciesId=3&from=2026-02-01&to=2026-02-01").get("total").asInt()).isEqualTo(1);
        point(map,2,1,"2026-01-01",0,-179.999);
        assertThat(read(owner,"/api/maps/"+map+"/observations/nearby?lat=0&lon=179.999&radiusMeters=500").get("total").asInt()).isEqualTo(1);
    }
    @Test void coarseSpatialQueriesUseOnlyMaskedPointsAndRevocationBlocksAnalytics() throws Exception {
        var owner=account();var reader=account();var map=map(owner);
        point(map,2,2,"2026-01-01",52.704321,23.865123);
        UUID share=UUID.randomUUID();jdbc.update("INSERT INTO map_shares(id,map_id,shared_with_user_id) VALUES (?,?,?)",share,map,reader.id());
        String root="/api/maps/"+map;
        var masked=read(reader,root+"/observations").get("items").get(0);
        String original="lat=52.704321&lon=23.865123&radiusMeters=1";
        assertThat(read(owner,root+"/observations/nearby?"+original).get("total").asInt()).isEqualTo(1);
        assertThat(read(reader,root+"/observations/nearby?"+original).get("total").asInt()).isZero();
        var nearby=read(reader,root+"/observations/nearby?radiusMeters=1&lat="+masked.get("latitude")+"&lon="+masked.get("longitude"));
        assertThat(nearby.get("total").asInt()).isEqualTo(1);
        assertThat(nearby.toString()).doesNotContain("52.704321","23.865123");
        String bbox="?bbox=23.865122,52.704320,23.865124,52.704322";
        for(String endpoint:List.of("summary","by-month","by-species")) {
            var data=read(reader,root+"/analytics/"+endpoint+bbox);
            if(endpoint.equals("summary"))assertThat(data.get("observationCount").asInt()).isEqualTo(1);else assertThat(data.size()).isEqualTo(1);
        }
        jdbc.update("UPDATE map_shares SET precision='EXACT' WHERE id=?",share);
        assertThat(read(reader,root+"/observations/nearby?"+original).get("total").asInt()).isEqualTo(1);
        jdbc.update("DELETE FROM map_shares WHERE id=?",share);
        for(String endpoint:List.of("/analytics/summary","/analytics/by-month","/analytics/by-species","/observations/nearby?"+original))
            mvc.perform(get(root+endpoint).with(user(reader))).andExpect(status().isNotFound());
    }
    @Test void validatesInputsAndProtectsPrivateMapsEvenFromAdmins() throws Exception {
        var owner=account();var stranger=account();var map=map(owner);String root="/api/maps/"+map;
        jdbc.update("UPDATE app_users SET role='ADMIN' WHERE id=?",stranger.id());
        var admin=new SessionUser(stranger.id(),stranger.username(),stranger.email(),"test-only",true,UserRole.ADMIN,true,0);
        for(String endpoint:List.of("/analytics/summary","/analytics/by-month","/analytics/by-species","/observations/nearby?lat=52&lon=23&radiusMeters=100")) {
            mvc.perform(get(root+endpoint)).andExpect(status().isUnauthorized());
            mvc.perform(get(root+endpoint).with(user(admin))).andExpect(status().isNotFound());
        }
        for(String query:List.of("lat=NaN&lon=23&radiusMeters=100","lat=91&lon=23&radiusMeters=100","lat=52&lon=181&radiusMeters=100","lat=52&lon=23&radiusMeters=0","lat=52&lon=23&radiusMeters=100001","lat=52&lon=23&radiusMeters=100&page=-1","lat=52&lon=23&radiusMeters=100&size=101"))
            mvc.perform(get(root+"/observations/nearby?"+query).with(user(owner))).andExpect(status().isBadRequest());
        for(String endpoint:List.of("summary","by-month","by-species"))
            for(String query:List.of("from=2026-03-01&to=2026-01-01","bbox=NaN,52,24,53","bbox=-180,-90,180,90"))
                mvc.perform(get(root+"/analytics/"+endpoint+"?"+query).with(user(owner))).andExpect(status().isBadRequest());
        mvc.perform(get(root+"/analytics/by-month?from=1000-01-01&to=2026-01-01").with(user(owner))).andExpect(status().isBadRequest());
    }
    @Test void exportsRespectPrecisionFiltersCsvEscapingAndRevocation() throws Exception {
        var owner=account();var reader=account();var stranger=account();var map=map(owner);
        var id=point(map,2,7,"2026-01-03",52.704321,23.865123);
        jdbc.update("UPDATE observations SET description=? WHERE id=?","=1+1",id);
        String root="/api/maps/"+map+"/export";
        var csv=mvc.perform(get(root).sessionAttr("unused",true).with(user(owner))).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
                .andExpect(header().string("Content-Disposition","attachment; filename=\"mycomap-observations.csv\"")).andReturn().getResponse().getContentAsString();
        assertThat(csv).startsWith("\uFEFFid;").contains("\"'=1+1\"","52.704321","23.865123");
        jdbc.update("INSERT INTO map_shares(id,map_id,shared_with_user_id) VALUES (?,?,?)",UUID.randomUUID(),map,reader.id());
        var coarse=mvc.perform(get(root).with(user(reader))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(coarse).doesNotContain("52.704321","23.865123","=1+1").contains("COARSE");
        var data=read(reader,root+"?format=geojson");
        var masked=read(reader,"/api/observations/"+id);
        assertThat(data.get("features").get(0).get("geometry")).isEqualTo(masked.get("approximationArea"));
        assertThat(data.get("features").get(0).get("properties").get("approximationRadiusMeters").asInt()).isEqualTo(500);
        assertThat(coarse).contains("promien_przyblizenia_m", "500");
        assertThat(data.toString()).doesNotContain("52.704321","23.865123","=1+1","photos","email");
        assertThat(read(reader,root+"?format=geojson&bbox=23.865122,52.704320,23.865124,52.704322").get("features").size()).isEqualTo(1);
        assertThat(read(owner,root+"?format=geojson&speciesId=3").get("features").size()).isZero();
        jdbc.update("UPDATE map_shares SET precision='EXACT' WHERE map_id=?",map);
        assertThat(read(reader,root+"?format=geojson").get("features").get(0).get("geometry").get("coordinates").get(1).asDouble()).isEqualTo(52.704321);
        mvc.perform(get(root).with(user(stranger))).andExpect(status().isNotFound());mvc.perform(get(root)).andExpect(status().isUnauthorized());
        jdbc.update("DELETE FROM map_shares WHERE map_id=?",map);
        for(String format:List.of("csv","geojson"))mvc.perform(get(root).param("format",format).with(user(reader))).andExpect(status().isNotFound());
    }
    @Test void exportRejectsOversizedRequestsAndInvalidFiltersRatherThanTruncating() throws Exception {
        var owner=account();var map=map(owner);
        jdbc.update("INSERT INTO observations(id,map_id,species_id,quantity,observed_on,location) SELECT gen_random_uuid(),?,2,1,'2026-01-01',ST_SetSRID(ST_MakePoint(23,52),4326) FROM generate_series(1,10001)",map);
        String path="/api/maps/"+map+"/export";
        for(String format:List.of("csv","geojson"))mvc.perform(get(path).with(user(owner)).param("format",format)).andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.code").value("EXPORT_TOO_LARGE"));
        assertThat(read(owner,path+"?format=geojson&from=2026-02-01").get("features").size()).isZero();
        for(String query:List.of("format=xml","from=2026-02-01&to=2026-01-01","bbox=bad"))mvc.perform(get(path+"?"+query).with(user(owner))).andExpect(status().isBadRequest());
    }
}
