package pl.mycomap.analytics;

import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import pl.mycomap.security.SessionUser;
import java.time.LocalDate;
import java.util.UUID;

@RestController
public class ExportController {
    private final ExportService service;
    public ExportController(ExportService service){this.service=service;}
    @GetMapping("/api/maps/{id}/export")
    public ResponseEntity<byte[]> export(@AuthenticationPrincipal SessionUser user,@PathVariable UUID id,@RequestParam(defaultValue="csv") String format,@RequestParam(required=false) Long speciesId,@RequestParam(required=false) LocalDate from,@RequestParam(required=false) LocalDate to,@RequestParam(required=false) String bbox) {
        var result=service.export(user.id(),id,format,speciesId,from,to,bbox);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"mycomap-observations."+result.extension()+"\"").contentType(MediaType.parseMediaType(result.contentType())).body(result.bytes());
    }
}
