package pl.mycomap;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@Testcontainers
class AuthIntegrationTest {
    @Container @ServiceConnection
    static PostgreSQLContainer<?> database = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.5").asCompatibleSubstituteFor("postgres"));
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired pl.mycomap.auth.PasswordResetService passwordReset;
    @Autowired @org.springframework.beans.factory.annotation.Qualifier("passwordResetExecutor") org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor resetExecutor;
    @MockitoBean JavaMailSender mail;
    @Value("${local.server.port}") int port;
    static final String PASSWORD = "Lesna-wyprawa-2026";

    String username() { return "les_" + UUID.randomUUID().toString().substring(0, 12); }
    String body(String username, String email, String password) throws Exception {
        return json.writeValueAsString(Map.of("username", username, "email", email, "password", password));
    }
    void register(String name) throws Exception { register(name, true); }
    void register(String name, boolean activate) throws Exception {
        mvc.perform(post("/api/auth/register").with(csrf()).contentType("application/json")
                        .content(body(name, name + "@example.com", PASSWORD)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.username").value(name)).andExpect(jsonPath("$.role").value("USER"))
                .andExpect(jsonPath("$.password").doesNotExist()).andExpect(jsonPath("$.passwordHash").doesNotExist());
        if (activate) verifyToken(emailToken());
    }
    String emailToken() {
        var messages = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, atLeastOnce()).send(messages.capture());
        return messages.getValue().getText().split("#token=")[1].split("\\s")[0];
    }
    void verifyToken(String token) throws Exception {
        mvc.perform(post("/api/auth/verify-email").with(csrf()).contentType("application/json")
                .content(json.writeValueAsString(Map.of("token", token)))).andExpect(status().isOk());
    }

    @Test void unverifiedAccountCannotLogInAndTokenIsSingleUse() throws Exception {
        String name = username(); register(name, false);
        String token = emailToken();
        assertThat(jdbc.queryForObject("SELECT verification_hash FROM app_users WHERE username = ?", String.class, name)).hasSize(64).isNotEqualTo(token);
        mvc.perform(post("/api/auth/login").with(csrf()).contentType("application/json").content(body(name, "unused@example.com", PASSWORD)))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("EMAIL_NOT_VERIFIED"));
        verifyToken(token);
        mvc.perform(post("/api/auth/verify-email").with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("token", token))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VERIFICATION_INVALID"));
    }

    @Test void expiredLinkCanBeReplacedWithCooldownAndNoAccountDisclosure() throws Exception {
        String name = username(); register(name, false);
        String oldToken = emailToken();
        jdbc.update("UPDATE app_users SET verification_expires_at = now() - interval '1 hour' WHERE username = ?", name);
        mvc.perform(post("/api/auth/verify-email").with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("token", oldToken))))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/auth/resend-verification").with(csrf()).contentType("application/json").content("{\"email\":\"" + name + "@example.com\"}"))
                .andExpect(status().isOk());
        verify(mail, times(1)).send(any(SimpleMailMessage.class));
        jdbc.update("UPDATE app_users SET verification_sent_at = now() - interval '2 minutes' WHERE username = ?", name);
        var known = mvc.perform(post("/api/auth/resend-verification").with(csrf()).contentType("application/json").content("{\"email\":\"" + name + "@example.com\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var unknown = mvc.perform(post("/api/auth/resend-verification").with(csrf()).contentType("application/json").content("{\"email\":\"unknown@example.com\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(known).isEqualTo(unknown);
        String newToken = emailToken();
        assertThat(newToken).isNotEqualTo(oldToken);
        verifyToken(newToken);
    }

    @Test void mailFailureRollsBackRegistration() throws Exception {
        String name = username();
        doThrow(new MailSendException("test SMTP unavailable")).when(mail).send(any(SimpleMailMessage.class));
        mvc.perform(post("/api/auth/register").with(csrf()).contentType("application/json").content(body(name, name + "@example.com", PASSWORD)))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("MAIL_UNAVAILABLE"));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM app_users WHERE username = ?", Integer.class, name)).isZero();
    }

    @Test void registrationHashesPasswordAndDoesNotLogIn() throws Exception {
        String name = username();
        String forged = body(name,name+"@example.com",PASSWORD).replace("}",",\"role\":\"ADMIN\"}");
        mvc.perform(post("/api/auth/register").with(csrf()).contentType("application/json").content(forged))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.role").value("USER"));
        verifyToken(emailToken());
        assertThat(jdbc.queryForObject("SELECT role FROM app_users WHERE username=?",String.class,name)).isEqualTo("USER");
        String hash = jdbc.queryForObject("SELECT password_hash FROM app_users WHERE username = ?", String.class, name);
        assertThat(hash).startsWith("$2").isNotEqualTo(PASSWORD);
        assertThat(new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().matches(PASSWORD, hash)).isTrue();
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test void passwordResetIsSingleUseAndRevokesOldSessionsWithoutChangingRoleOrVerification() throws Exception {
        String name=username();register(name);var session=loginSession(name);
        mvc.perform(post("/api/auth/forgot-password").with(csrf()).contentType("application/json").content("{\"email\":\""+name+"@example.com\"}")).andExpect(status().isOk());
        resetExecutor.submit(()->{}).get(5,java.util.concurrent.TimeUnit.SECONDS);String token=emailToken();
        assertThat(jdbc.queryForObject("SELECT password_reset_hash FROM app_users WHERE username=?",String.class,name)).hasSize(64).isNotEqualTo(token);
        mvc.perform(post("/api/auth/reset-password").with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("token",token,"password","Nowe-haslo-2026!")))).andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").session(session)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/login").with(csrf()).contentType("application/json").content(body(name,"unused@example.com",PASSWORD))).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/login").with(csrf()).contentType("application/json").content(body(name,"unused@example.com","Nowe-haslo-2026!"))).andExpect(status().isOk()).andExpect(jsonPath("$.role").value("USER"));
        mvc.perform(post("/api/auth/reset-password").with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("token",token,"password","Jeszcze-inne-haslo!")))).andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT email_verified FROM app_users WHERE username=?",Boolean.class,name)).isTrue();
    }
    @Test void passwordResetExpiresReplacesOldTokensAndValidatesPasswordsAndCsrf() throws Exception {
        String name=username();register(name);passwordReset.request(name+"@example.com");String old=emailToken();
        passwordReset.request(name+"@example.com");verify(mail,times(2)).send(any(SimpleMailMessage.class));
        jdbc.update("UPDATE app_users SET password_reset_expires_at=now()-interval '1 minute',password_reset_sent_at=now()-interval '2 minutes' WHERE username=?",name);
        mvc.perform(post("/api/auth/reset-password").with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("token",old,"password",PASSWORD)))).andExpect(status().isBadRequest());
        passwordReset.request(name+"@example.com");String token=emailToken();assertThat(token).isNotEqualTo(old);
        for(String password:new String[]{"short","ą".repeat(40)})
            mvc.perform(post("/api/auth/reset-password").with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("token",token,"password",password)))).andExpect(status().isBadRequest());
        for(String path:new String[]{"forgot-password","reset-password"})mvc.perform(post("/api/auth/"+path).contentType("application/json").content("{}")).andExpect(status().isForbidden());
        jdbc.update("UPDATE app_users SET account_enabled=false WHERE username=?",name);
        mvc.perform(post("/api/auth/reset-password").with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("token",token,"password",PASSWORD)))).andExpect(status().isBadRequest());
    }
    @Test void resetRequestDoesNotDiscloseAccountsAndMailFailureInvalidatesToken() throws Exception {
        String name=username();register(name);passwordReset.request(name+"@example.com");
        String known=mvc.perform(post("/api/auth/forgot-password").with(csrf()).contentType("application/json").content("{\"email\":\""+name+"@example.com\"}")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String unknown=mvc.perform(post("/api/auth/forgot-password").with(csrf()).contentType("application/json").content("{\"email\":\"unknown@example.com\"}")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(known).isEqualTo(unknown);
        resetExecutor.submit(()->{}).get(5,java.util.concurrent.TimeUnit.SECONDS);
        jdbc.update("UPDATE app_users SET password_reset_sent_at=now()-interval '2 minutes' WHERE username=?",name);
        doThrow(new MailSendException("test unavailable")).when(mail).send(any(SimpleMailMessage.class));
        passwordReset.request(name+"@example.com");
        assertThat(jdbc.queryForObject("SELECT password_reset_hash FROM app_users WHERE username=?",String.class,name)).isNull();
        assertThat(new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().matches(PASSWORD,jdbc.queryForObject("SELECT password_hash FROM app_users WHERE username=?",String.class,name))).isTrue();
    }

    @Test void registrationRejectsCaseInsensitiveDuplicates() throws Exception {
        String name = username(); register(name);
        mvc.perform(post("/api/auth/register").with(csrf()).contentType("application/json")
                .content(body(name.toUpperCase(), "other_" + name + "@example.com", PASSWORD)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ACCOUNT_EXISTS"));
        mvc.perform(post("/api/auth/register").with(csrf()).contentType("application/json")
                .content(body(username(), (name + "@example.com").toUpperCase(), PASSWORD)))
                .andExpect(status().isConflict());
    }

    @Test void validationRejectsInvalidNamesEmailsAndBcryptOverflow() throws Exception {
        for (String input : new String[]{body("a", "bad", "short"), body(username(), "ok@example.com", "ą".repeat(40))}) {
            mvc.perform(post("/api/auth/register").with(csrf()).contentType("application/json").content(input))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        }
        mvc.perform(post("/api/auth/register").with(csrf()).contentType("application/json").content("{"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_JSON"));
    }

    @Test void loginUsesSessionAndLogoutInvalidatesIt() throws Exception {
        String name = username(); register(name);
        var login = mvc.perform(post("/api/auth/login").with(csrf()).contentType("application/json")
                .content(body(name.toUpperCase(), "ignored@example.com", PASSWORD)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.username").value(name)).andReturn();
        MockHttpSession session = (MockHttpSession) login.getRequest().getSession(false);
        assertThat(session).isNotNull();
        mvc.perform(get("/api/auth/me").session(session)).andExpect(status().isOk()).andExpect(jsonPath("$.email").value(name + "@example.com"));
        mvc.perform(get("/api/admin").session(session)).andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/logout").session(session).with(csrf())).andExpect(status().isNoContent());
        assertThat(session.isInvalid()).isTrue();
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
    }

    @Test void failedLoginIsGenericAndDoesNotAuthenticate() throws Exception {
        String name = username(); register(name);
        for (String candidate : new String[]{name, username()}) {
            mvc.perform(post("/api/auth/login").with(csrf()).contentType("application/json")
                    .content(body(candidate, "ignored@example.com", "incorrect-password")))
                    .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"))
                    .andExpect(jsonPath("$.message").value("Nieprawidłowa nazwa użytkownika lub hasło."));
        }
    }

    @Test void allPublicMutationsAndLogoutRequireCsrf() throws Exception {
        for (String path : new String[]{"register", "login", "logout", "verify-email", "resend-verification"}) {
            mvc.perform(post("/api/auth/" + path).contentType("application/json").content("{}"))
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("CSRF_INVALID"));
        }
    }

    @Test void completeUserJourneyFromEmailVerificationToSharingAnalyticsAndRevocation() throws Exception {
        String ownerName=username(),readerName=username();
        register(ownerName,false);
        mvc.perform(post("/api/auth/login").with(csrf()).contentType("application/json").content(body(ownerName,"unused@example.com",PASSWORD)))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("EMAIL_NOT_VERIFIED"));
        verifyToken(emailToken());
        register(readerName);
        MockHttpSession owner=loginSession(ownerName),reader=loginSession(readerName);
        var defaults=json.readTree(mvc.perform(get("/api/maps").session(owner)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(defaults.get("items").get(0).get("isDefault").asBoolean()).isTrue();
        var map=json.readTree(mvc.perform(post("/api/maps").session(owner).with(csrf()).contentType("application/json").content("{\"name\":\"Wyprawa testowa\",\"description\":\"Prywatna mapa\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String root="/api/maps/"+map.get("id").asText();
        String entry=json.writeValueAsString(Map.of("speciesId",2,"quantity",3,"observedOn",java.time.LocalDate.now().minusDays(1).toString(),"description","Notatka właściciela","latitude",52.704321,"longitude",23.865123));
        var observation=json.readTree(mvc.perform(post(root+"/observations").session(owner).with(csrf()).contentType("application/json").content(entry))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String observationPath="/api/observations/"+observation.get("id").asText();
        mvc.perform(patch(observationPath).session(owner).with(csrf()).contentType("application/json").content(entry.replace("\"quantity\":3","\"quantity\":5")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.quantity").value(5));
        var photos=json.readTree(mvc.perform(multipart(observationPath+"/photos").file(PhotoProcessorTest.file("image/png",PhotoProcessorTest.image("png",400,200))).session(owner).with(csrf()))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String photoPath="/api/photos/"+photos.get(0).get("id").asText();
        mvc.perform(get(photoPath).session(owner)).andExpect(status().isOk()).andExpect(content().contentType("image/jpeg"));
        mvc.perform(get(root).session(reader)).andExpect(status().isNotFound());
        var share=json.readTree(mvc.perform(post(root+"/shares").session(owner).with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("username",readerName))))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.precision").value("COARSE")).andReturn().getResponse().getContentAsString());
        String sharePath=root+"/shares/"+share.get("id").asText();
        mvc.perform(get("/api/maps/shared-with-me").session(reader)).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1));
        mvc.perform(get(root).session(reader)).andExpect(status().isOk()).andExpect(jsonPath("$.canEdit").value(false));
        String masked=mvc.perform(get(observationPath).session(reader)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(masked).doesNotContain("52.704321","23.865123","Notatka właściciela");
        mvc.perform(get(root+"/analytics/summary").session(reader)).andExpect(status().isOk())
                .andExpect(jsonPath("$.observationCount").value(1)).andExpect(jsonPath("$.totalQuantity").value(5));
        mvc.perform(get(root+"/analytics/by-month").session(reader)).andExpect(status().isOk()).andExpect(jsonPath("$[0].observationCount").value(1));
        mvc.perform(get(root+"/analytics/by-species").session(reader)).andExpect(status().isOk()).andExpect(jsonPath("$[0].speciesId").value(2));
        mvc.perform(get(photoPath).session(reader)).andExpect(status().isNotFound());
        mvc.perform(patch(observationPath).session(reader).with(csrf()).contentType("application/json").content(entry)).andExpect(status().isNotFound());
        mvc.perform(patch(sharePath).session(owner).with(csrf()).contentType("application/json").content("{\"precision\":\"EXACT\"}")).andExpect(status().isBadRequest());
        mvc.perform(patch(sharePath).session(owner).with(csrf()).contentType("application/json").content("{\"precision\":\"EXACT\",\"exactConfirmed\":true}")).andExpect(status().isOk());
        mvc.perform(get(observationPath).session(reader)).andExpect(status().isOk()).andExpect(jsonPath("$.latitude").value(52.704321));
        mvc.perform(delete(sharePath).session(owner).with(csrf())).andExpect(status().isNoContent());
        for(String path:new String[]{root,observationPath,photoPath,root+"/analytics/summary",root+"/analytics/by-month",root+"/analytics/by-species"})
            mvc.perform(get(path).session(reader)).andExpect(status().isNotFound());
        mvc.perform(delete(observationPath).session(owner).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get(photoPath).session(owner)).andExpect(status().isNotFound());
        mvc.perform(delete(root).session(owner).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(post("/api/auth/logout").session(owner).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(post("/api/auth/logout").session(reader).with(csrf())).andExpect(status().isNoContent());
        assertThat(owner.isInvalid()).isTrue();assertThat(reader.isInvalid()).isTrue();
    }
    MockHttpSession loginSession(String name) throws Exception {
        var result=mvc.perform(post("/api/auth/login").with(csrf()).contentType("application/json").content(body(name,"unused@example.com",PASSWORD)))
                .andExpect(status().isOk()).andReturn();
        return (MockHttpSession)result.getRequest().getSession(false);
    }

    @Test void realBrowserSessionRotatesIdAndCsrfAndExpiresOnLogout() throws Exception {
        var client = HttpClient.newBuilder().cookieHandler(new CookieManager()).build();
        String name = username();
        var csrfResponse = send(client, "GET", "/api/auth/csrf", null, null);
        String initialCookie = csrfResponse.headers().firstValue("set-cookie").orElseThrow().split(";")[0];
        assertThat(csrfResponse.headers().firstValue("set-cookie").orElseThrow()).contains("HttpOnly", "SameSite=Lax");
        String token = json.readTree(csrfResponse.body()).get("token").asText();
        assertThat(send(client, "POST", "/api/auth/register", token, body(name, name + "@example.com", PASSWORD)).statusCode()).isEqualTo(201);
        verifyToken(emailToken());
        var login = send(client, "POST", "/api/auth/login", token, body(name, "unused@example.com", PASSWORD));
        assertThat(login.statusCode()).isEqualTo(200);
        String newCookie = login.headers().firstValue("set-cookie").orElseThrow().split(";")[0];
        assertThat(newCookie).isNotEqualTo(initialCookie);
        assertThat(send(client, "GET", "/api/auth/me", null, null).statusCode()).isEqualTo(200);
        var replay = HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(base() + "/api/auth/me"))
                .header("Cookie", initialCookie).GET().build(), HttpResponse.BodyHandlers.ofString());
        assertThat(replay.statusCode()).isEqualTo(401);
        assertThat(send(client, "POST", "/api/auth/logout", token, "{}").statusCode()).isEqualTo(403);
        JsonNode fresh = json.readTree(send(client, "GET", "/api/auth/csrf", null, null).body());
        assertThat(send(client, "POST", "/api/auth/logout", fresh.get("token").asText(), "{}").statusCode()).isEqualTo(204);
        assertThat(send(client, "GET", "/api/auth/me", null, null).statusCode()).isEqualTo(401);
    }

    String base() { return "http://localhost:" + port; }
    HttpResponse<String> send(HttpClient client, String method, String path, String token, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(base() + path)).header("Content-Type", "application/json");
        if (token != null) request.header("X-CSRF-TOKEN", token);
        request.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }
}
