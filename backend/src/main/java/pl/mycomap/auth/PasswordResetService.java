package pl.mycomap.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.mycomap.common.ApiException;
import pl.mycomap.user.UserRepository;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.Instant;
import java.util.*;

@Service
public class PasswordResetService {
    private final UserRepository users;
    private final JavaMailSender mail;
    private final PasswordEncoder passwords;
    private final String publicUrl,sender;
    private final SecureRandom random=new SecureRandom();
    public PasswordResetService(UserRepository users,JavaMailSender mail,PasswordEncoder passwords,@Value("${app.public-url}") String publicUrl,@Value("${app.mail-from}") String sender) {
        this.users=users;this.mail=mail;this.passwords=passwords;this.publicUrl=publicUrl.replaceAll("/+$","");this.sender=sender;
    }
    @Transactional
    public void request(String email) {
        var user=users.findByEmailIgnoreCase(email.trim()).filter(u->u.isAccountEnabled()).orElse(null);
        Instant now=Instant.now();
        if(user==null || (user.getPasswordResetSentAt()!=null && user.getPasswordResetSentAt().isAfter(now.minusSeconds(60))))return;
        byte[] bytes=new byte[32];random.nextBytes(bytes);
        String token=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        user.issuePasswordReset(hash(token),now);
        var message=new SimpleMailMessage();message.setFrom(sender);message.setTo(user.getEmail());message.setSubject("MycoMap — ustaw nowe hasło");
        message.setText("Otrzymaliśmy prośbę o zmianę hasła do MycoMap.\n\n"+publicUrl+"/reset-password#token="+token+"\n\nLink działa raz i jest ważny przez 30 minut. Po zmianie hasła dotychczasowe sesje zostaną wylogowane.\nJeśli nie wysyłałeś tej prośby, zignoruj wiadomość. Twoje hasło pozostaje bez zmian.");
        try {mail.send(message);}catch(MailException failure){user.clearPasswordReset();org.slf4j.LoggerFactory.getLogger(getClass()).warn("Nie udało się wysłać wiadomości resetowania hasła.");}
    }
    @Transactional
    public void reset(String token,String password) {
        if(password.getBytes(StandardCharsets.UTF_8).length>72)throw ApiException.invalidPassword();
        var user=users.findByPasswordResetHash(hash(token)).orElseThrow(this::invalid);
        if(!user.isAccountEnabled() || user.getPasswordResetExpiresAt()==null || !user.getPasswordResetExpiresAt().isAfter(Instant.now()))throw invalid();
        user.resetPassword(passwords.encode(password));
    }
    private String hash(String token) {
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));}
        catch(NoSuchAlgorithmException e){throw new IllegalStateException("SHA-256 unavailable");}
    }
    private ApiException invalid(){return new ApiException(HttpStatus.BAD_REQUEST,"RESET_INVALID","Link jest nieprawidłowy, wygasł lub został już wykorzystany. Poproś o nowy.");}
}
