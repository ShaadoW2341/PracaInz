package pl.mycomap.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.web.bind.annotation.*;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;

@RestController @RequestMapping("/api/auth")
public class PasswordResetController {
    private final PasswordResetService service;
    private final Executor executor;
    public PasswordResetController(PasswordResetService service,@Qualifier("passwordResetExecutor") Executor executor){this.service=service;this.executor=executor;}
    public record Request(@NotBlank @Email @Size(max=254) String email) {}
    public record Reset(@NotBlank @Pattern(regexp="[A-Za-z0-9_-]{43}") String token,@NotBlank @Size(min=12,max=72) String password) {
        @Override public String toString(){return "PasswordReset[REDACTED]";}
    }
    @PostMapping("/forgot-password")
    public AuthDtos.MessageResponse request(@Valid @RequestBody Request input) {
        // Wyszukiwanie konta i SMTP odbywają się poza żądaniem HTTP, również dla nieznanych adresów.
        try {executor.execute(()->{try{service.request(input.email());}catch(Exception failure){org.slf4j.LoggerFactory.getLogger(getClass()).warn("Nie udało się obsłużyć resetowania hasła.");}});}
        catch(RejectedExecutionException full){org.slf4j.LoggerFactory.getLogger(getClass()).warn("Kolejka resetowania hasła jest pełna.");}
        return new AuthDtos.MessageResponse("Jeśli konto istnieje i jest aktywne, wyślemy link do ustawienia nowego hasła. Sprawdź pocztę i spam. Kolejną wiadomość można wysłać po 60 sekundach.");
    }
    @PostMapping("/reset-password")
    public AuthDtos.MessageResponse reset(@Valid @RequestBody Reset input){service.reset(input.token(),input.password());return new AuthDtos.MessageResponse("Hasło zostało zmienione. Zaloguj się nowym hasłem.");}
    @Configuration
    static class MailExecutor {
        @Bean("passwordResetExecutor")
        ThreadPoolTaskExecutor executor(){var executor=new ThreadPoolTaskExecutor();executor.setCorePoolSize(1);executor.setMaxPoolSize(2);executor.setQueueCapacity(50);executor.setThreadNamePrefix("password-reset-");return executor;}
    }
}
