package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import java.io.IOException;  // Use IOException from java.io.
import java.io.Reader;  // Use Reader from java.io.
import java.net.URI;  // Use URI from java.net.
import java.nio.file.Files;  // Use Files from java.nio.file.
import java.nio.file.Path;  // Use Path from java.nio.file.
import java.util.Properties;  // Use Properties from java.util.
import java.util.UUID;  // Use UUID from java.util.

/** Private settings downloaded when the owner links a server in the dashboard. */
final class LinkSettings {  // Declare the LinkSettings class.
    final URI endpoint;  // Declare endpoint with the declared Java type.
    final UUID serverId;  // Declare serverId with the declared Java type.
    final String agentKey;  // Declare agentKey with the declared Java type.
    final int seconds;  // Declare seconds with the declared Java type.
    // Earlier versions allowed a dedicated operator to pair, so those keys cannot receive OP positions.
    final boolean hostPaired;  // Declare hostPaired with the declared Java type.
    final boolean operatorOnly;  // Declare operatorOnly with the declared Java type.

    // [Sync] Load the private settings for the linked server.
    LinkSettings(Path file) throws IOException {
        Properties values = new Properties();  // Declare values and initialize it with new Properties(). Construct a new Properties instance.
        // Start the protected operation and close the declared resources on exit. Declare input and initialize it with Files.newBufferedReader(file).
        try (Reader input = Files.newBufferedReader(file)) {
            values.load(input);  // Invoke values.load.
        }  // End this block in LinkSettings().
        // Only a completed host pairing enables operator locations.
        // Update hostPaired = "host-v1".equals(values.getProperty("pairing-access")) && !values.containsKey("pairing-secret"). Invoke "host-v1".equals.
        hostPaired = "host-v1".equals(values.getProperty("pairing-access")) && !values.containsKey("pairing-secret");
        // Update operatorOnly = "op-v1".equals(values.getProperty("pairing-access")). Invoke "op-v1".equals.
        operatorOnly = "op-v1".equals(values.getProperty("pairing-access"));
        endpoint = endpoint(values.getProperty("endpoint", ""));  // Update endpoint = endpoint(values.getProperty("endpoint", "")). Invoke endpoint.
        // Update serverId = UUID.fromString(values.getProperty("server-id", "").trim()). Invoke UUID.fromString.
        serverId = UUID.fromString(values.getProperty("server-id", "").trim());
        // Update agentKey = values.getProperty("agent-key", "").trim(). Invoke values.getProperty("agent-key", "").trim.
        agentKey = values.getProperty("agent-key", "").trim();
        // Update seconds = Integer.parseInt(values.getProperty("interval-seconds", "1").trim()). Invoke Integer.parseInt.
        seconds = Integer.parseInt(values.getProperty("interval-seconds", "1").trim());
        // Handle the case where (!agentKey.matches("[a-f0-9]{64}") || seconds < 1 || seconds > 5). Invoke agentKey.matches.
        if (!agentKey.matches("[a-f0-9]{64}") || seconds < 1 || seconds > 5) {
            // Abort this branch by raising new IllegalArgumentException("Invalid connector settings."). Construct a new IllegalArgumentException instance.
            throw new IllegalArgumentException("Invalid connector settings.");
        }  // End this block in LinkSettings().
    }  // End this block in LinkSettings().

    // [Sync] Parse the telemetry address and reject unsupported endpoints.
    static URI endpoint(String raw) {
        URI endpoint = URI.create(raw.trim());  // Declare endpoint and initialize it with URI.create(raw.trim()). Invoke URI.create.
        String host = endpoint.getHost();  // Declare host and initialize it with endpoint.getHost(). Invoke endpoint.getHost.
        // Declare local and initialize it with "localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host) || "[::1]".equals(host). Invoke "localhost".equalsIgnoreCase.
        boolean local = "localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host) || "[::1]".equals(host);
        // Declare https and initialize it with "https".equalsIgnoreCase(endpoint.getScheme()). Invoke "https".equalsIgnoreCase.
        boolean https = "https".equalsIgnoreCase(endpoint.getScheme());
        // Declare localHttp and initialize it with local && "http".equalsIgnoreCase(endpoint.getScheme()). Invoke "http".equalsIgnoreCase.
        boolean localHttp = local && "http".equalsIgnoreCase(endpoint.getScheme());
        // Handle the case where (host == null || endpoint.getUserInfo() != null || endpoint.getFragment() != null || !(https || localHttp)). Invoke endpoint.getUserInfo.
        if (host == null || endpoint.getUserInfo() != null || endpoint.getFragment() != null || !(https || localHttp)) {
            // Abort this branch by raising new IllegalArgumentException("Expected an HTTPS endpoint or a local collector."). Construct a new IllegalArgumentException instance.
            throw new IllegalArgumentException("Expected an HTTPS endpoint or a local collector.");
        }  // End this block in endpoint().
        return endpoint;  // Return endpoint to the caller.
    }  // End this block in endpoint().
}  // End this block in endpoint().
// ◆ Feature | Read and store the connector settings used by WorldLink.
