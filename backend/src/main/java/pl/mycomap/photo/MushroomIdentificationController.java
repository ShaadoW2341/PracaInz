package pl.mycomap.photo;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import pl.mycomap.common.ApiException;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

@RestController
public class MushroomIdentificationController {
    private static final URI ENDPOINT = URI.create("https://mushroom.kindwise.com/api/v1/identification");
    private final PhotoProcessor photos;
    private final ObjectMapper json;
    private final String key;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final AtomicLong lastRequest = new AtomicLong(System.nanoTime() - TimeUnit.SECONDS.toNanos(20));

    public MushroomIdentificationController(PhotoProcessor photos, ObjectMapper json,
            @Value("${MUSHROOM_ID_API_KEY:}") String key) {
        this.photos = photos;
        this.json = json;
        this.key = key.strip();
    }

    public record Suggestion(String scientificName, double score) {}

    @PostMapping("/api/photos/identify")
    public List<Suggestion> identify(@RequestPart MultipartFile photo) {
        if (key.isEmpty()) {
            throw new ApiException(HttpStatus.CONFLICT, "IDENTIFICATION_DISABLED",
                    "Rozpoznawanie zdjęć jest jeszcze niedostępne.");
        }
        byte[] image = photos.process(photo).image();
        long now = System.nanoTime();
        long previous = lastRequest.get();
        if (now - previous < TimeUnit.SECONDS.toNanos(20) || !lastRequest.compareAndSet(previous, now)) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "IDENTIFICATION_BUSY",
                    "Poczekaj chwilę przed kolejnym rozpoznaniem.");
        }
        try {
            var body = json.writeValueAsString(Map.of("images", List.of(Base64.getEncoder().encodeToString(image))));
            var request = HttpRequest.newBuilder(ENDPOINT)
                    .timeout(Duration.ofSeconds(15))
                    .header("Api-Key", key)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            var response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) throw unavailable();

            var suggestions = json.readTree(response.body()).path("result").path("classification").path("suggestions");
            if (!suggestions.isArray()) throw unavailable();
            var result = new ArrayList<Suggestion>();
            for (var entry : suggestions) {
                String name = entry.path("name").asText("").strip();
                double score = entry.path("probability").asDouble(-1);
                if (!name.isEmpty() && score >= 0 && score <= 1) result.add(new Suggestion(name, score));
                if (result.size() == 3) break;
            }
            return result;
        } catch (IOException e) {
            throw unavailable();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw unavailable();
        }
    }

    private ApiException unavailable() {
        return new ApiException(HttpStatus.BAD_GATEWAY, "IDENTIFICATION_UNAVAILABLE",
                "Usługa rozpoznawania zdjęć jest chwilowo niedostępna.");
    }
}
