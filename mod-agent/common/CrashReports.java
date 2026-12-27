package edu.petra.igso.mods;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.*;
import java.util.regex.*;

/** Keeps raw logs on the host. Only exception types and stack locations reach the owner. */
final class CrashReports implements AutoCloseable {
    private static final Pattern FILE = Pattern.compile("crash-(\\d{4}-\\d{2}-\\d{2}_\\d{2}\\.\\d{2}\\.\\d{2})-server\\.txt");
    private static final Pattern ERROR = Pattern.compile("^(?:Caused by: )?(?:[\\w.]+/)?([\\w.$]+(?:Exception|Error))(?::|$)");
    private static final Pattern FRAME = Pattern.compile("^\\s*at (?:[\\w.@+-]+/+)*([\\w.$]+)\\(");
    private static final Pattern ATTRIBUTE = Pattern.compile("Can't find attribute ([a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80})");
    private static final Pattern ENTITY = Pattern.compile("(?m)^\\s*Entity Type: ([a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80})\\b");
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("yyyy-MM-dd_HH.mm.ss");
    private final LinkSettings settings;
    private final Path state;
    private final Instant began = Instant.now();
    private final Path run;
    private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor(task -> {
        Thread thread = new Thread(task, "igso-crash-reports");
        thread.setDaemon(true);
        return thread;
    });
    private final Thread shutdown = new Thread(() -> check(true), "igso-final-crash-check");

    // [Sync] Set up background checks for crash reports from this server run.
    CrashReports(LinkSettings settings) {
        this.settings = settings;
        state = Path.of("config","igso-crash-reports",settings.serverId.toString());
        run = state.resolve(began.toEpochMilli()+".run");
        worker.scheduleWithFixedDelay(() -> check(false), 0, 30, TimeUnit.SECONDS);
        Runtime.getRuntime().addShutdownHook(shutdown);
    }

    // [Sync on background thread] Check for new crash files and send the permitted diagnostic fields.
    private synchronized void check(boolean stopping) {
        try {
            Files.createDirectories(state);
            // Bounds tie delayed uploads to actual runs of this world, even in a shared profile.
            Instant end = Instant.now().plusSeconds(stopping ? 0 : 60);
            Files.writeString(run,Long.toString(end.toEpochMilli()));
            java.util.List<long[]> runs = new java.util.ArrayList<>();
            try (DirectoryStream<Path> records = Files.newDirectoryStream(state,"*.run")) {
                for (Path record : records) {
                    long from = Long.parseLong(record.getFileName().toString().replace(".run",""));
                    long until = Long.parseLong(Files.readString(record));
                    runs.add(new long[]{from/1000,until/1000});
                }
            }
            Path folder = Path.of("crash-reports");
            if (!Files.isDirectory(folder)) return;
            try (DirectoryStream<Path> files = Files.newDirectoryStream(folder,"*-server.txt")) {
                for (Path file : files) {
                    String name = file.getFileName().toString();
                    Matcher match = FILE.matcher(name);
                    if (!match.matches() || !Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.exists(state.resolve(name+".sent"))) continue;
                    Instant time = LocalDateTime.parse(match.group(1),CLOCK).atZone(ZoneId.systemDefault()).toInstant();
                    if (time.isBefore(Instant.now().minus(Duration.ofDays(30))) || runs.stream().noneMatch(r ->
                            time.getEpochSecond()>=r[0] && time.getEpochSecond()<=r[1])) continue;
                    JsonObject report = excerpt(file);
                    if (report == null) continue;
                    report.addProperty("event","server-crash");
                    report.addProperty("serverId",settings.serverId.toString());
                    report.addProperty("timestamp",time.toString());
                    report.addProperty("reportId",WorldPairing.digest(settings.serverId+"/"+name));
                    int status = TelemetrySender.post(settings,report.toString().getBytes(StandardCharsets.UTF_8));
                    if (status < 200 || status >= 300) return;
                    Files.writeString(state.resolve(name+".sent"),"");
                }
            }
        } catch (IOException | RuntimeException unavailable) {
            // A partial report or an interrupted upload can be retried from the file on the next scan.
        }
    }

    // [Sync] Extract a limited diagnostic summary from a crash file.
    static JsonObject excerpt(Path file) throws IOException {
        String text;
        try (InputStream in = Files.newInputStream(file)) {
            text = new String(in.readNBytes(131072),StandardCharsets.UTF_8);
        }
        if (!text.startsWith("---- Minecraft Crash Report ----")) return null;
        JsonArray errors = new JsonArray(), frames = new JsonArray();
        String category = "server_error";
        for (String line : text.split("\\R")) {
            if (line.startsWith("A detailed walkthrough") || line.startsWith("-- System Details --")) break;
            if (line.startsWith("Description: ")) {
                String d = line.toLowerCase(java.util.Locale.ROOT);
                if (d.contains("ticking entity")) category = "ticking_entity";
                else if (d.contains("watchdog") || d.contains("watching server")) category = "watchdog";
                else if (d.contains("ticking block")) category = "ticking_block";
                else if (d.contains("server tick")) category = "server_tick";
            }
            Matcher error = ERROR.matcher(line.trim());
            if (error.find() && errors.size()<6) errors.add(error.group(1));
            Matcher frame = FRAME.matcher(line);
            if (frame.find() && frames.size()<8) frames.add(frame.group(1));
        }
        if (errors.size()==0 && frames.size()==0) return null;
        JsonObject report = new JsonObject();
        Matcher attribute = ATTRIBUTE.matcher(text);
        if (attribute.find()) report.addProperty("missingAttribute",attribute.group(1));
        Matcher entity = ENTITY.matcher(text);
        if (category.equals("ticking_entity") && entity.find()) report.addProperty("entityType",entity.group(1));
        report.addProperty("category",category);
        report.add("exceptions",errors);
        report.add("frames",frames);
        return report;
    }

    // [Sync] Stop scheduled checks and start a final background scan for late reports.
    @Override public void close() {
        worker.shutdownNow();
        try { Runtime.getRuntime().removeShutdownHook(shutdown); } catch (IllegalStateException stopping) { return; }
        // Minecraft may finish writing the file after the stop event. The next world open retries it.
        Thread last = new Thread(() -> check(true),"igso-world-close-check");
        last.setDaemon(true);
        last.start();
    }
}
// ◆ Feature | Find crash reports and prepare a limited excerpt for the owner.
