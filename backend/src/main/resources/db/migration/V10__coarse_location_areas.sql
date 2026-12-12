-- Komórka ma ok. 668 m na bok. Nawet jej narożnik leży mniej niż 500 m od środka.
-- Przybliżenie zależy wyłącznie od komórki, nigdy od odbiorcy ani odświeżenia strony.
CREATE OR REPLACE FUNCTION mycomap_coarse_location(point geometry) RETURNS geometry
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
    WITH latitude AS (
        SELECT -90.0 + (least(29999, greatest(0, floor((ST_Y(point)+90)/0.006)))+0.5)*0.006 AS lat
    ), grid AS (
        SELECT lat, ceil(60000 * greatest(cos(radians(lat)),0.01)) AS columns FROM latitude
    )
    SELECT ST_SetSRID(ST_MakePoint(
        -180.0 + (least(columns-1,greatest(0,floor((ST_X(point)+180)/(360.0/columns))))+0.5)*(360.0/columns),
        lat),4326) FROM grid;
$$;

CREATE FUNCTION mycomap_coarse_area(point geometry) RETURNS geometry
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
    WITH area AS (
        SELECT ST_Buffer(mycomap_coarse_location(point)::geography,500,24)::geometry AS shape
    )
    SELECT CASE WHEN ST_XMax(shape)-ST_XMin(shape)>180
        THEN ST_WrapX(ST_ShiftLongitude(shape),180,-360)
        ELSE shape END FROM area;
$$;
