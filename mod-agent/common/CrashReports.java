package edu.petra.igso.mods;  // Place this class in the shared edu.petra.igso.mods namespace.

import com.google.gson.JsonArray;  // Use JsonArray from com.google.gson.
import com.google.gson.JsonObject;  // Use JsonObject from com.google.gson.
import java.io.*;  // Use * from java.io.
import java.nio.charset.StandardCharsets;  // Use StandardCharsets from java.nio.charset.
import java.nio.file.*;  // Use * from java.nio.file.
import java.time.*;  // Use * from java.time.
import java.time.format.DateTimeFormatter;  // Use DateTimeFormatter from java.time.format.
import java.util.concurrent.*;  // Use * from java.util.concurrent.
import java.util.regex.*;  // Use * from java.util.regex.

/** Keeps raw logs on the host. Only exception types and stack locations reach the owner. */
final class CrashReports implements AutoCloseable {  // Declare the CrashReports class.
    // Declare FILE and initialize it with Pattern.compile("crash-(\\d{4}-\\d{2}-\\d{2}_\\d{2}\\.\\d{2}\\.\\d{2})-server\\.txt"). Invoke Pattern.compile.
    private static final Pattern FILE = Pattern.compile("crash-(\\d{4}-\\d{2}-\\d{2}_\\d{2}\\.\\d{2}\\.\\d{2})-server\\.txt");
    // Declare ERROR and initialize it with Pattern.compile("^(?:Caused by: )?(?:[\\w.]+/)?([\\w.$]+(?:Exception|Error))(?::|$)"). Invoke Pattern.compile.
    private static final Pattern ERROR = Pattern.compile("^(?:Caused by: )?(?:[\\w.]+/)?([\\w.$]+(?:Exception|Error))(?::|$)");
    // Declare FRAME and initialize it with Pattern.compile("^\\s*at (?:[\\w.@+-]+/+)*([\\w.$]+)\\("). Invoke Pattern.compile.
    private static final Pattern FRAME = Pattern.compile("^\\s*at (?:[\\w.@+-]+/+)*([\\w.$]+)\\(");
    // Declare ATTRIBUTE and initialize it with Pattern.compile("Can\'t find attribute ([a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80})"). Invoke Pattern.compile.
    private static final Pattern ATTRIBUTE = Pattern.compile("Can't find attribute ([a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80})");
    // Declare ENTITY and initialize it with Pattern.compile("(?m)^\\s*Entity Type: ([a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80})\\b"). Invoke Pattern.compile.
    private static final Pattern ENTITY = Pattern.compile("(?m)^\\s*Entity Type: ([a-z0-9_.-]{1,60}:[a-z0-9_./-]{1,80})\\b");
    // Declare CLOCK and initialize it with DateTimeFormatter.ofPattern("yyyy-MM-dd_HH.mm.ss"). Invoke DateTimeFormatter.ofPattern.
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("yyyy-MM-dd_HH.mm.ss");
    private final LinkSettings settings;  // Keep settings as a field of type LinkSettings.
    private final Path state;  // Keep state as a field of type Path.
    private final Instant began = Instant.now();  // Declare began and initialize it with Instant.now(). Invoke Instant.now.
    private final Path run;  // Keep run as a field of type Path.
    // Declare worker and initialize it with Executors.newSingleThreadScheduledExecutor((task)->{ Thread thread = new Thread(task, "igso-crash-reports"); thread.setDaemon(true); r….
    private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor(task -> {
        // Declare thread and initialize it with new Thread(task, "igso-crash-reports"). Construct a new Thread instance.
        Thread thread = new Thread(task, "igso-crash-reports");
        thread.setDaemon(true);  // Invoke thread.setDaemon.
        return thread;  // Return thread to the caller.
    });  // End the callback in Executors.newSingleThreadScheduledExecutor().
    // Declare shutdown and initialize it with new Thread(()->check(true), "igso-final-crash-check"). Construct a new Thread instance.
    private final Thread shutdown = new Thread(() -> check(true), "igso-final-crash-check");

    // [Sync] Set up background checks for crash reports from this server run.
    CrashReports(LinkSettings settings) {
        this.settings = settings;  // Update this.settings = settings.
        // Update state = Path.of("config", "igso-crash-reports", settings.serverId.toString()). Invoke Path.of.
        state = Path.of("config","igso-crash-reports",settings.serverId.toString());
        // Update run = state.resolve(began.toEpochMilli() + ".run"). Resolve a child filesystem path (state.resolve).
        run = state.resolve(began.toEpochMilli()+".run");
        worker.scheduleWithFixedDelay(() -> check(false), 0, 30, TimeUnit.SECONDS);  // Invoke worker.scheduleWithFixedDelay. Invoke check.
        Runtime.getRuntime().addShutdownHook(shutdown);  // Invoke Runtime.getRuntime().addShutdownHook. Invoke Runtime.getRuntime.
    }  // End this block in CrashReports().

    // [Sync on background thread] Check for new crash files and send the permitted diagnostic fields.
    private synchronized void check(boolean stopping) {
        try {  // Start the operation whose errors are handled below.
            Files.createDirectories(state);  // Invoke Files.createDirectories.
            // Bounds tie delayed uploads to actual runs of this world, even in a shared profile.
            // Declare end and initialize it with Instant.now().plusSeconds(stopping ? 0 : 60). Invoke Instant.now().plusSeconds.
            Instant end = Instant.now().plusSeconds(stopping ? 0 : 60);
            Files.writeString(run,Long.toString(end.toEpochMilli()));  // Invoke Files.writeString. Invoke Long.toString.
            // Declare runs and initialize it with new java.util.ArrayList<>(). Construct a new java.util.ArrayList<> instance.
            java.util.List<long[]> runs = new java.util.ArrayList<>();
            // Start the protected operation and close the declared resources on exit. Declare records and initialize it with Files.newDirectoryStream(state, "*.run").
            try (DirectoryStream<Path> records = Files.newDirectoryStream(state,"*.run")) {
                // Iterate with record in records; handle one element at a time. Declare record with the declared Java type.
                for (Path record : records) {
                    // Declare from and initialize it with Long.parseLong(record.getFileName().toString().replace(".run", "")). Invoke Long.parseLong.
                    long from = Long.parseLong(record.getFileName().toString().replace(".run",""));
                    // Declare until and initialize it with Long.parseLong(Files.readString(record)). Invoke Long.parseLong.
                    long until = Long.parseLong(Files.readString(record));
                    runs.add(new long[]{from/1000,until/1000});  // Append the value to the target collection or JSON structure (runs.add).
                }  // End this block in check().
            }  // End this block in check().
            Path folder = Path.of("crash-reports");  // Declare folder and initialize it with Path.of("crash-reports"). Invoke Path.of.
            // Handle the case where (!Files.isDirectory(folder)). Invoke Files.isDirectory. Exit this method immediately.
            if (!Files.isDirectory(folder)) return;
            // Start the protected operation and close the declared resources on exit. Declare files and initialize it with Files.newDirectoryStream(folder, "*-server.txt").
            try (DirectoryStream<Path> files = Files.newDirectoryStream(folder,"*-server.txt")) {
                for (Path file : files) {  // Iterate with file in files; handle one element at a time. Declare file with the declared Java type.
                    // Declare name and initialize it with file.getFileName().toString(). Invoke file.getFileName().toString.
                    String name = file.getFileName().toString();
                    Matcher match = FILE.matcher(name);  // Declare match and initialize it with FILE.matcher(name). Invoke FILE.matcher.
                    // Handle the case where (!match.matches() || !Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.exists(state.resolve(name + ".sent"))).
                    if (!match.matches() || !Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.exists(state.resolve(name+".sent"))) continue;
                    // Declare time and initialize it with LocalDateTime.parse(match.group(1), CLOCK).atZone(ZoneId.systemDefault()).toInstant().
                    Instant time = LocalDateTime.parse(match.group(1),CLOCK).atZone(ZoneId.systemDefault()).toInstant();
                    // Handle the case where (time.isBefore(Instant.now().minus(Duration.ofDays(30))) || runs.stream().noneMatch((r)->time.getEpochSecond() >= r[0] && time.getEpochSecond() <= r[1])).
                    if (time.isBefore(Instant.now().minus(Duration.ofDays(30))) || runs.stream().noneMatch(r ->
                            // Invoke time.getEpochSecond. Advance to the next iteration.
                            time.getEpochSecond()>=r[0] && time.getEpochSecond()<=r[1])) continue;
                    JsonObject report = excerpt(file);  // Declare report and initialize it with excerpt(file). Invoke excerpt.
                    if (report == null) continue;  // Handle the case where (report == null). Advance to the next iteration.
                    report.addProperty("event","server-crash");  // Write the named scalar field into the JSON object (report.addProperty).
                    // Write the named scalar field into the JSON object (report.addProperty). Invoke settings.serverId.toString.
                    report.addProperty("serverId",settings.serverId.toString());
                    // Write the named scalar field into the JSON object (report.addProperty). Invoke time.toString.
                    report.addProperty("timestamp",time.toString());
                    // Write the named scalar field into the JSON object (report.addProperty). Invoke WorldPairing.digest.
                    report.addProperty("reportId",WorldPairing.digest(settings.serverId+"/"+name));
                    // Declare status and initialize it with TelemetrySender.post(settings, report.toString().getBytes(StandardCharsets.UTF_8)). Invoke TelemetrySender.post.
                    int status = TelemetrySender.post(settings,report.toString().getBytes(StandardCharsets.UTF_8));
                    // Handle the case where (status < 200 || status >= 300). Exit this method immediately.
                    if (status < 200 || status >= 300) return;
                    Files.writeString(state.resolve(name+".sent"),"");  // Invoke Files.writeString. Resolve a child filesystem path (state.resolve).
                }  // End this block in check().
            }  // End this block in check().
        // Handle IOException | RuntimeException unavailable from the protected operation. Declare unavailable with the declared Java type.
        } catch (IOException | RuntimeException unavailable) {
            // A partial report or an interrupted upload can be retried from the file on the next scan.
        }  // End this block in check().
    }  // End this block in check().

    // [Sync] Extract a limited diagnostic summary from a crash file.
    static JsonObject excerpt(Path file) throws IOException {
        String text;  // Declare text with the declared Java type.
        // Start the protected operation and close the declared resources on exit. Declare in and initialize it with Files.newInputStream(file).
        try (InputStream in = Files.newInputStream(file)) {
            // Update text = new String(in.readNBytes(131072), StandardCharsets.UTF_8). Construct a new String instance.
            text = new String(in.readNBytes(131072),StandardCharsets.UTF_8);
        }  // End this block in excerpt().
        // Handle the case where (!text.startsWith("---- Minecraft Crash Report ----")). Invoke text.startsWith. Return null to the caller.
        if (!text.startsWith("---- Minecraft Crash Report ----")) return null;
        // Declare errors and initialize it with new JsonArray(). Construct a new JsonArray instance. Declare frames and initialize it with new JsonArray().
        JsonArray errors = new JsonArray(), frames = new JsonArray();
        String category = "server_error";  // Declare category and initialize it with "server_error".
        // Iterate with line in text.split("\\R"); handle one element at a time. Declare line with the declared Java type.
        for (String line : text.split("\\R")) {
            // Handle the case where (line.startsWith("A detailed walkthrough") || line.startsWith("-- System Details --")). Invoke line.startsWith. Exit the loop or switch.
            if (line.startsWith("A detailed walkthrough") || line.startsWith("-- System Details --")) break;
            if (line.startsWith("Description: ")) {  // Handle the case where (line.startsWith("Description: ")). Invoke line.startsWith.
                // Declare d and initialize it with line.toLowerCase(java.util.Locale.ROOT). Invoke line.toLowerCase.
                String d = line.toLowerCase(java.util.Locale.ROOT);
                // Handle the case where (d.contains("ticking entity")). Invoke d.contains. Update category = "ticking_entity".
                if (d.contains("ticking entity")) category = "ticking_entity";
                // Handle the case where (d.contains("watchdog") || d.contains("watching server")). Invoke d.contains. Update category = "watchdog".
                else if (d.contains("watchdog") || d.contains("watching server")) category = "watchdog";
                // Handle the case where (d.contains("ticking block")). Invoke d.contains. Update category = "ticking_block".
                else if (d.contains("ticking block")) category = "ticking_block";
                // Handle the case where (d.contains("server tick")). Invoke d.contains. Update category = "server_tick".
                else if (d.contains("server tick")) category = "server_tick";
            }  // End this block in excerpt().
            Matcher error = ERROR.matcher(line.trim());  // Declare error and initialize it with ERROR.matcher(line.trim()). Invoke ERROR.matcher.
            // Handle the case where (error.find() && errors.size() < 6). Invoke error.find.
            if (error.find() && errors.size()<6) errors.add(error.group(1));
            Matcher frame = FRAME.matcher(line);  // Declare frame and initialize it with FRAME.matcher(line). Invoke FRAME.matcher.
            // Handle the case where (frame.find() && frames.size() < 8). Invoke frame.find.
            if (frame.find() && frames.size()<8) frames.add(frame.group(1));
        }  // End this block in excerpt().
        // Handle the case where (errors.size() == 0 && frames.size() == 0). Invoke errors.size. Return null to the caller.
        if (errors.size()==0 && frames.size()==0) return null;
        JsonObject report = new JsonObject();  // Declare report and initialize it with new JsonObject(). Construct a new JsonObject instance.
        Matcher attribute = ATTRIBUTE.matcher(text);  // Declare attribute and initialize it with ATTRIBUTE.matcher(text). Invoke ATTRIBUTE.matcher.
        // Handle the case where (attribute.find()). Invoke attribute.find.
        if (attribute.find()) report.addProperty("missingAttribute",attribute.group(1));
        Matcher entity = ENTITY.matcher(text);  // Declare entity and initialize it with ENTITY.matcher(text). Invoke ENTITY.matcher.
        // Handle the case where (category.equals("ticking_entity") && entity.find()). Invoke category.equals.
        if (category.equals("ticking_entity") && entity.find()) report.addProperty("entityType",entity.group(1));
        report.addProperty("category",category);  // Write the named scalar field into the JSON object (report.addProperty).
        report.add("exceptions",errors);  // Append the value to the target collection or JSON structure (report.add).
        report.add("frames",frames);  // Append the value to the target collection or JSON structure (report.add).
        return report;  // Return report to the caller.
    }  // End this block in excerpt().

    // [Sync] Stop scheduled checks and start a final background scan for late reports.
    @Override public void close() {
        worker.shutdownNow();  // Invoke worker.shutdownNow.
        // Start the protected operation.
        try { Runtime.getRuntime().removeShutdownHook(shutdown); } catch (IllegalStateException stopping) { return; }
        // Minecraft may finish writing the file after the stop event. The next world open retries it.
        // Declare last and initialize it with new Thread(()->check(true), "igso-world-close-check"). Construct a new Thread instance.
        Thread last = new Thread(() -> check(true),"igso-world-close-check");
        last.setDaemon(true);  // Invoke last.setDaemon.
        last.start();  // Start the worker thread (last.start).
    }  // End this block in close().
}  // End this block in close().
// ◆ Feature | Find crash reports and prepare a limited excerpt for the owner.
