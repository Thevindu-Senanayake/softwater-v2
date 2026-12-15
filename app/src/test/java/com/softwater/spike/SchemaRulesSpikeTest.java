package com.softwater.spike;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

class SchemaRulesSpikeTest {
    private static final String TABLE_NAME = "([a-z][a-z0-9_]*)\\.([a-z][a-z0-9_]*)";
    private static final Pattern FILENAME = Pattern.compile("V([1-9][0-9]*)__[a-z0-9_]+\\.sql");
    private static final Pattern SQL_COMMENT_OR_LITERAL = Pattern.compile("'(?:[^']|'')*'|--[^\\r\\n]*|/\\*[\\s\\S]*?\\*/");
    private static final Pattern CREATE_TABLE =
            Pattern.compile("\\bcreate\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?" + TABLE_NAME + "[^;]*");
    private static final Pattern TABLE_DDL =
            Pattern.compile("\\b(?:create|alter)\\s+table\\s+(?:if\\s+(?:not\\s+)?exists\\s+)?" + TABLE_NAME + "[^;]*");
    private static final Pattern ORG_COLUMN = Pattern.compile("\\borg_id\\s+uuid\\s+(?:not\\s+null|primary\\s+key)\\b");
    private static final Pattern ENABLE_RLS =
            Pattern.compile("\\bcall\\s+platform\\.enable_tenant_rls\\s*\\(\\s*'" + TABLE_NAME + "'\\s*\\)");
    private static final Pattern GRANT_APP =
            Pattern.compile("(?m)^\\h*call\\s+platform\\.grant_app\\s*\\(\\s*'([a-z][a-z0-9_]*)'\\s*\\)");
    private static final Pattern QUALIFIED_NAME = Pattern.compile("\\b" + TABLE_NAME + "\\b");
    private static final Pattern REFERENCES = Pattern.compile("\\breferences\\s+" + TABLE_NAME + "\\b");
    private static final Pattern CREATE_ROLE = Pattern.compile("\\bcreate\\s+role\\b");
    private static final Pattern CREATE_POLICY =
            Pattern.compile("\\bcreate\\s+policy\\s+\\w+\\s+on\\s+([a-z][a-z0-9_]*(?:\\.[a-z][a-z0-9_]*)?)\\b");
    private static final Set<String> PLATFORM_SCHEMAS = Set.of("platform", "outbox", "migration", "ops");
    private static final Set<String> GRANT_EXEMPT_SCHEMAS = Set.of("migration", "ops");

    @Test
    void enforcesAllSixRulesOnRepositoryMigrations() throws IOException {
        var schema = Path.of(System.getProperty("softwater.rootDir")).resolve("schema");

        assertThat(violationsIn(schema)).as("migration violations under schema/").isEmpty();
    }

    @Test
    void rejectsDuplicateVersionsWithinOneModule(@TempDir Path schema) throws IOException {
        Files.writeString(schema.resolve("modules.txt"), "platform\n");
        Files.writeString(schema.resolve("rls-exceptions.txt"), "");
        var platform = Files.createDirectory(schema.resolve("platform"));
        Files.writeString(platform.resolve("V1__first.sql"), "select 1;");
        Files.writeString(platform.resolve("V1__second.sql"), "select 2;");

        assertThat(violationsIn(schema)).anyMatch(violation -> violation.contains("duplicate version 1"));
    }

    private static List<String> violationsIn(Path schema) throws IOException {
        var modules = Files.readAllLines(schema.resolve("modules.txt")).stream()
                .map(SchemaRulesSpikeTest::stripHashComment).filter(line -> !line.isEmpty()).toList();
        var exceptions = Files.readAllLines(schema.resolve("rls-exceptions.txt")).stream()
                .map(SchemaRulesSpikeTest::stripHashComment).filter(line -> !line.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
        var knownSchemas = new HashSet<>(modules);
        knownSchemas.addAll(PLATFORM_SCHEMAS);

        var violations = new ArrayList<String>();
        for (var module : modules) {
            checkModule(schema.resolve(module), module, knownSchemas, exceptions, violations);
        }
        return violations;
    }

    private static void checkModule(Path directory, String module, Set<String> knownSchemas,
            Set<String> exceptions, List<String> violations) throws IOException {
        var versions = new TreeMap<BigInteger, Path>();
        try (var files = Files.list(directory)) {
            for (var file : files.filter(Files::isRegularFile).sorted().toList()) {
                var name = file.getFileName().toString();
                if (!name.toLowerCase(Locale.ROOT).endsWith(".sql")) {
                    continue;
                }
                var filename = FILENAME.matcher(name);
                if (!filename.matches()) {
                    violations.add(file + ": invalid migration filename");
                    continue;
                }
                var version = new BigInteger(filename.group(1));
                if (versions.putIfAbsent(version, file) != null) {
                    violations.add(file + ": duplicate version " + version);
                }
            }
        }

        var bodies = new LinkedHashMap<Path, String>();
        var expectedVersion = BigInteger.ONE;
        for (var entry : versions.entrySet()) {
            if (!entry.getKey().equals(expectedVersion)) {
                violations.add(entry.getValue() + ": expected version " + expectedVersion);
            }
            expectedVersion = entry.getKey().add(BigInteger.ONE);
            var sql = Files.readString(entry.getValue()).toLowerCase(Locale.ROOT);
            bodies.put(entry.getValue(), SQL_COMMENT_OR_LITERAL.matcher(sql)
                    .replaceAll(match -> match.group().startsWith("'") ? Matcher.quoteReplacement(match.group()) : " "));
        }

        var tablesWithRls = new HashSet<String>();
        for (var sql : bodies.values()) {
            var rls = ENABLE_RLS.matcher(sql);
            while (rls.find()) {
                tablesWithRls.add(qualified(rls.group(1), rls.group(2)));
            }
        }

        for (var migration : bodies.entrySet()) {
            checkTablesAndGrants(migration.getKey(), migration.getValue(), exceptions, tablesWithRls, violations);
            checkReferencesAndPolicies(migration.getKey(), migration.getValue(), module, knownSchemas,
                    exceptions, violations);
        }
    }

    private static void checkTablesAndGrants(Path file, String sql, Set<String> exceptions,
            Set<String> tablesWithRls, List<String> violations) {
        var lastCreate = new LinkedHashMap<String, Integer>();
        var tables = CREATE_TABLE.matcher(sql);
        while (tables.find()) {
            var schema = tables.group(1);
            var table = qualified(schema, tables.group(2));
            lastCreate.put(schema, tables.start());
            if (!exceptions.contains(table)) {
                var definition = SQL_COMMENT_OR_LITERAL.matcher(tables.group()).replaceAll(" ");
                if (!ORG_COLUMN.matcher(definition).find()) {
                    violations.add(file + ": " + table + " needs org_id uuid not null");
                }
                if (!tablesWithRls.contains(table)) {
                    violations.add(file + ": " + table + " needs platform.enable_tenant_rls");
                }
            }
        }

        var lastGrant = new LinkedHashMap<String, Integer>();
        var grants = GRANT_APP.matcher(sql);
        while (grants.find()) {
            lastGrant.put(grants.group(1), grants.start());
        }
        lastCreate.forEach((schema, position) -> {
            if (!GRANT_EXEMPT_SCHEMAS.contains(schema)
                    && lastGrant.getOrDefault(schema, -1) <= position) {
                violations.add(file + ": needs grant_app for " + schema + " after its last table");
            }
        });
    }

    private static void checkReferencesAndPolicies(Path file, String sql, String module,
            Set<String> knownSchemas, Set<String> exceptions, List<String> violations) {
        var withoutLiterals = SQL_COMMENT_OR_LITERAL.matcher(sql).replaceAll(" ");
        var localSchemas = module.equals("platform") ? PLATFORM_SCHEMAS : Set.of(module);
        var names = QUALIFIED_NAME.matcher(withoutLiterals);
        while (names.find()) {
            var schema = names.group(1);
            if (knownSchemas.contains(schema) && !localSchemas.contains(schema) && !schema.equals("platform")) {
                violations.add(file + ": references another module's schema " + names.group());
            }
        }

        var tables = TABLE_DDL.matcher(withoutLiterals);
        while (tables.find()) {
            var source = qualified(tables.group(1), tables.group(2));
            var references = REFERENCES.matcher(tables.group());
            while (references.find()) {
                var target = qualified(references.group(1), references.group(2));
                if (!tables.group(1).equals(references.group(1))
                        && !(source.equals("identity.role_permission") && target.equals("platform.permission"))) {
                    violations.add(file + ": cross-schema foreign key " + source + " -> " + target);
                }
            }
        }

        if (CREATE_ROLE.matcher(withoutLiterals).find()) {
            violations.add(file + ": CREATE ROLE belongs in Docker bootstrap, outside migrations");
        }
        var policies = CREATE_POLICY.matcher(withoutLiterals);
        while (policies.find()) {
            var table = policies.group(1);
            if (!exceptions.contains(table)) {
                violations.add(file + ": hand-written policy for non-exempt table " + table);
            }
        }
    }

    private static String qualified(String schema, String table) {
        return schema + "." + table;
    }

    private static String stripHashComment(String line) {
        var comment = line.indexOf('#');
        return (comment < 0 ? line : line.substring(0, comment)).trim();
    }
}
