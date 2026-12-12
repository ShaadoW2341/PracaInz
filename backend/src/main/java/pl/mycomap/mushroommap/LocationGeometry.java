package pl.mycomap.mushroommap;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

public final class LocationGeometry {
    private static final ObjectMapper JSON=new ObjectMapper();
    private LocationGeometry() {}
    public static MapDtos.Geometry read(String value) {
        if(value==null)return null;
        try{return JSON.readValue(value,MapDtos.Geometry.class);}
        catch(JsonProcessingException error){throw new IllegalStateException("Invalid location geometry",error);}
    }
}
