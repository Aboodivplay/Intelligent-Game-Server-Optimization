package edu.petra.igso.mods;

import java.io.IOException;
import java.io.Reader;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import java.util.UUID;

/** Private settings downloaded when the owner links a server in the dashboard. */
final class LinkSettings {
    final URI endpoint;
    final UUID serverId;
    final String agentKey;
    final int seconds;
    // Earlier versions allowed a dedicated operator to pair, so those keys cannot receive OP positions.
    final boolean hostPaired;
    final boolean operatorOnly;

    // [Sync] Load the private settings for the linked server.
    LinkSettings(Path file) throws IOException {
        Properties values = new Properties();
        try (Reader input = Files.newBufferedReader(file)) {
            values.load(input);
        }
        // Only a completed host pairing enables operator locations.
        hostPaired = "host-v1".equals(values.getProperty("pairing-access")) && !values.containsKey("pairing-secret");
        operatorOnly = "op-v1".equals(values.getProperty("pairing-access"));
        endpoint = endpoint(values.getProperty("endpoint", ""));
        serverId = UUID.fromString(values.getProperty("server-id", "").trim());
        agentKey = values.getProperty("agent-key", "").trim();
        seconds = Integer.parseInt(values.getProperty("interval-seconds", "1").trim());
        if (!agentKey.matches("[a-f0-9]{64}") || seconds < 1 || seconds > 5) {
            throw new IllegalArgumentException("Invalid connector settings.");
        }
    }

    // [Sync] Parse the telemetry address and reject unsupported endpoints.
    static URI endpoint(String raw) {
        URI endpoint = URI.create(raw.trim());
        String host = endpoint.getHost();
        boolean local = "localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host) || "[::1]".equals(host);
        boolean https = "https".equalsIgnoreCase(endpoint.getScheme());
        boolean localHttp = local && "http".equalsIgnoreCase(endpoint.getScheme());
        if (host == null || endpoint.getUserInfo() != null || endpoint.getFragment() != null || !(https || localHttp)) {
            throw new IllegalArgumentException("Expected an HTTPS endpoint or a local collector.");
        }
        return endpoint;
    }
}
// ◆ Feature | Read and store the connector settings used by WorldLink.
