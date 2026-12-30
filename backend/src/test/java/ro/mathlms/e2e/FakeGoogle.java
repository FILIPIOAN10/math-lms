package ro.mathlms.e2e;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Google, as far as a sign-in goes, on this machine: the page a visitor picks their account on (here the choice is
 * already made, by the test), the token the app's server fetches after it, and the keys that prove who signed it. The
 * backend is pointed here by docker-compose.e2e.yml; everything the app does with the answer is its own code.
 */
class FakeGoogle implements AutoCloseable {

    /** The same port as in docker-compose.e2e.yml. */
    private static final int PORT = 54330;

    /** The Google account somebody signs in with. */
    record Visitor(String email, String name, boolean emailVerified) {

        String sub() {
            return "google-" + email.toLowerCase();
        }
    }

    private final HttpServer server;
    private final RSAKey key;
    /** code or access token -> what it stands for */
    private final Map<String, SignIn> given = new ConcurrentHashMap<>();
    /** Who presses the button next; null = they press "Cancel". */
    private volatile Visitor visitor;

    private record SignIn(Visitor visitor, String clientId, String nonce, String redirectUri) {
    }

    FakeGoogle() throws IOException, JOSEException {
        key = new RSAKeyGenerator(2048).keyID("e2e").generate();
        // On Linux a container reaches this machine through Docker's bridge, not through localhost
        boolean linux = System.getProperty("os.name").toLowerCase().contains("linux");
        server = HttpServer.create(linux ? new InetSocketAddress(PORT)
                : new InetSocketAddress(InetAddress.getLoopbackAddress(), PORT), 0);
        server.createContext("/authorize", this::authorize);
        server.createContext("/token", this::token);
        server.createContext("/jwks", exchange -> json(exchange, new JWKSet(key.toPublicJWK()).toJSONObject()));
        server.createContext("/userinfo", this::userInfo);
        server.start();
    }

    void nextVisitor(Visitor next) {
        visitor = next;
    }

    void nextVisitorCancels() {
        visitor = null;
    }

    @Override
    public void close() {
        server.stop(0);
    }

    private void authorize(HttpExchange exchange) throws IOException {
        Map<String, String> asked = parameters(exchange.getRequestURI().getRawQuery());
        String answer;
        if (visitor == null) {
            answer = "error=access_denied";
        } else {
            String code = UUID.randomUUID().toString();
            given.put(code, new SignIn(visitor, asked.get("client_id"), asked.get("nonce"), asked.get("redirect_uri")));
            answer = "code=" + code;
        }
        // Behind nginx the app writes its address without the test stack's port: only the path counts here
        String back = E2eBase.BASE_URL + URI.create(asked.get("redirect_uri")).getRawPath() + "?" + answer
                + "&state=" + URLEncoder.encode(asked.get("state"), StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Location", back);
        exchange.sendResponseHeaders(302, -1);
        exchange.close();
    }

    private void token(HttpExchange exchange) throws IOException {
        Map<String, String> sent = parameters(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
        SignIn signIn = given.remove(String.valueOf(sent.get("code"))); // a code is good once
        String authorization = String.valueOf(exchange.getRequestHeaders().getFirst("Authorization"));
        if (signIn == null || !authorization.startsWith("Basic ") || !signIn.redirectUri().equals(sent.get("redirect_uri"))) {
            exchange.sendResponseHeaders(400, -1);
            exchange.close();
            return;
        }
        String accessToken = UUID.randomUUID().toString();
        given.put(accessToken, signIn);
        json(exchange, Map.of("access_token", accessToken, "token_type", "Bearer", "expires_in", 300,
                "scope", "openid profile email", "id_token", idToken(signIn)));
    }

    private String idToken(SignIn signIn) throws IOException {
        Instant now = Instant.now();
        JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder()
                .issuer("https://accounts.google.com")
                .audience(signIn.clientId())
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(300)))
                .claim("nonce", signIn.nonce());
        person(signIn.visitor()).forEach(claims::claim);
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build(), claims.build());
        try {
            jwt.sign(new RSASSASigner(key));
        } catch (JOSEException e) {
            throw new IOException(e);
        }
        return jwt.serialize();
    }

    private void userInfo(HttpExchange exchange) throws IOException {
        String authorization = String.valueOf(exchange.getRequestHeaders().getFirst("Authorization"));
        SignIn signIn = given.get(authorization.replace("Bearer ", ""));
        if (signIn == null) {
            exchange.sendResponseHeaders(401, -1);
            exchange.close();
            return;
        }
        json(exchange, person(signIn.visitor()));
    }

    private static Map<String, Object> person(Visitor visitor) {
        Map<String, Object> person = new LinkedHashMap<>();
        person.put("sub", visitor.sub());
        person.put("name", visitor.name());
        person.put("email", visitor.email());
        person.put("email_verified", visitor.emailVerified());
        return person;
    }

    private static void json(HttpExchange exchange, Map<String, Object> body) throws IOException {
        byte[] bytes = JsonMapper.shared().writeValueAsBytes(body);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    private static Map<String, String> parameters(String encoded) {
        Map<String, String> parameters = new LinkedHashMap<>();
        Arrays.stream(encoded.split("&")).map(pair -> pair.split("=", 2)).forEach(pair -> parameters.put(
                URLDecoder.decode(pair[0], StandardCharsets.UTF_8),
                pair.length > 1 ? URLDecoder.decode(pair[1], StandardCharsets.UTF_8) : ""));
        return parameters;
    }
}
